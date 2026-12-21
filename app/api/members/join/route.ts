import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { ApiError, requireActor, requireGymActor, requirePermission, respondError, writeAudit } from '@/lib/server';

export async function POST(request: NextRequest) {
  try {
    const actor = await requireActor();
    if (!actor.gymId || actor.memberId) throw new ApiError(403, 'Gym staff access required.');
    await requireGymActor(actor.gymId);
    await requirePermission(actor, 'members.post');
    await requirePermission(actor, 'memberships.post');
    const body = await request.json();
    const name = String(body.full_name || '').trim();
    const phone = String(body.phone || '').trim();
    if (!name || !phone || !body.plan_id) throw new ApiError(400, 'Name, phone, and a membership package are required.');

    const branchId = actor.branchId || String(body.branch_id || '');
    if (!branchId) throw new ApiError(400, 'Choose a branch before joining this member.');
    const branch = await prisma.branches.findFirst({ where: { id: branchId, gym_id: actor.gymId, is_active: true }, select: { id: true } });
    if (!branch) throw new ApiError(400, 'Choose an active branch belonging to this gym.');
    const plan = await prisma.membershipPlans.findFirst({ where: { id: String(body.plan_id), gym_id: actor.gymId, active: true } });
    if (!plan) throw new ApiError(400, 'Choose an active membership package.');

    const isStudent = body.is_student === true;
    const studentIdVerified = isStudent && body.student_id_verified === true;
    const discountPercent = Number(body.discount_percent || 0);
    if (!Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100) throw new ApiError(400, 'Student discount must be between 0 and 100 percent.');
    if (discountPercent > 0 && !studentIdVerified) throw new ApiError(400, 'Check the student ID card before applying a student discount.');
    if (!isStudent && discountPercent > 0) throw new ApiError(400, 'Student discounts are only available to students.');

    const monthlyPtPrice = Number(body.pt_monthly_price || 0);
    if (!Number.isFinite(monthlyPtPrice) || monthlyPtPrice < 0) throw new ApiError(400, 'PT monthly price must be zero or more.');
    const ptMonths = monthlyPtPrice > 0 ? Math.max(1, Math.round(plan.duration_days / 30)) : 0;
    const basePrice = Number(plan.price);
    const discountAmount = Math.round(basePrice * discountPercent) / 100;
    const ptTotal = monthlyPtPrice * ptMonths;
    const total = Math.max(0, basePrice - discountAmount + ptTotal);
    const amountPaid = Number(body.amount_paid || 0);
    const method = String(body.payment_method || 'cash');
    const methods = ['cash', 'upi', 'card', 'pos', 'bank_transfer', 'cheque', 'other'];
    if (!Number.isFinite(amountPaid) || amountPaid < 0 || amountPaid > total) throw new ApiError(400, 'Amount received must be between zero and the membership total.');
    if (amountPaid > 0 && !methods.includes(method)) throw new ApiError(400, 'Choose a valid payment method.');
    if (amountPaid > 0) await requirePermission(actor, 'payments.post');

    const todayIndia = new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10);
    const startsOn = new Date(`${String(body.starts_on || todayIndia)}T00:00:00.000Z`);
    if (Number.isNaN(startsOn.valueOf())) throw new ApiError(400, 'Choose a valid membership start date.');
    startsOn.setUTCHours(0, 0, 0, 0);
    const endsOn = new Date(startsOn);
    endsOn.setUTCDate(endsOn.getUTCDate() + plan.duration_days - 1);
    const memberNumber = `GM-${randomUUID().slice(0, 8).toUpperCase()}`;
    const paymentStatus = amountPaid >= total ? 'active' : 'pending';
    const result = await prisma.$transaction(async tx => {
      const member = await tx.members.create({ data: {
        gym_id: actor.gymId!, branch_id: branch.id, member_number: memberNumber, full_name: name,
        phone, email: body.email ? String(body.email).trim().toLowerCase() : null,
        whatsapp: body.whatsapp ? String(body.whatsapp).trim() : null,
        status: amountPaid >= total ? 'active' : 'pending_payment', joined_on: startsOn,
        is_student: isStudent, student_id_verified: studentIdVerified,
      } });
      const membership = await tx.memberships.create({ data: {
        gym_id: actor.gymId!, member_id: member.id, plan_id: plan.id, branch_id: branch.id,
        status: paymentStatus, starts_on: startsOn, ends_on: endsOn, total,
        discount_amount: discountAmount, discount_reason: discountAmount ? 'Verified student ID' : null,
        add_ons: (monthlyPtPrice ? [{ name: 'Personal training', monthly_price: monthlyPtPrice, months: ptMonths, total: ptTotal }] : []) as Prisma.InputJsonValue,
      } });
      if (body.email) {
        const reminderAt = new Date(endsOn);
        reminderAt.setUTCDate(reminderAt.getUTCDate() - 7);
        reminderAt.setUTCHours(3, 30, 0, 0);
        await tx.notifications.create({ data: {
          gym_id: actor.gymId!, channel: 'email', template_key: 'membership_expiry_7d', status: 'scheduled', scheduled_at: reminderAt,
          payload: { to: String(body.email).trim().toLowerCase(), member_id: member.id, membership_id: membership.id, member_name: name, plan_name: plan.name, ends_on: endsOn.toISOString().slice(0, 10) } as Prisma.InputJsonValue,
        } });
      }
      let paymentId: string | null = null;
      if (amountPaid > 0) {
        const payment = await tx.payments.create({ data: {
          gym_id: actor.gymId!, member_id: member.id, membership_id: membership.id,
          amount: amountPaid, currency: 'INR', method, status: 'paid',
          external_reference: body.payment_reference ? String(body.payment_reference).trim() : null,
          idempotency_key: `join:${membership.id}`,
          paid_at: new Date(),
        } });
        paymentId = payment.id;
        await tx.invoices.create({ data: {
          gym_id: actor.gymId!, member_id: member.id,
          invoice_number: `INV-${new Date().toISOString().slice(0, 7).replace('-', '')}-${randomUUID().slice(0, 8).toUpperCase()}`,
          amounts: { total, paid: amountPaid, balance: total - amountPaid, payment_id: payment.id } as Prisma.InputJsonValue,
        } });
      }
      if (body.lead_id) {
        const lead = await tx.leads.findFirst({ where: { id: String(body.lead_id), gym_id: actor.gymId, branch_id: branch.id } });
        if (!lead) throw new ApiError(404, 'Lead not found in this branch.');
        await tx.leads.update({ where: { id: lead.id }, data: { status: 'converted', converted_member_id: member.id } });
      }
      return { member, membership, paymentId };
    });
    await writeAudit(actor, 'members.joined', 'members', result.member.id, { membership_id: result.membership.id, lead_id: body.lead_id || null, student_discount: discountAmount, pt_total: ptTotal });
    const welcomeMessage = `Welcome to the gym, ${name}! Thanks for joining us. Your ${plan.name} membership is active from ${startsOn.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}. We look forward to helping you reach your fitness goals.`;
    let welcomeDelivery: 'sent' | 'message_ready' = 'message_ready';
    if (body.email && process.env.RESEND_API_KEY) {
      const safeName = name.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
      try {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST', cache: 'no-store',
          headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: process.env.EMAIL_FROM || 'GymOS <onboarding@resend.dev>', to: [String(body.email).trim().toLowerCase()], subject: 'Welcome to the gym!', html: `<p>Hi ${safeName},</p><p>Thanks for joining us. Your ${plan.name} membership is active until ${endsOn.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}.</p><p>We look forward to helping you reach your fitness goals.</p>` }),
        });
        if (response.ok) welcomeDelivery = 'sent';
      } catch (error) {
        console.error('Member welcome email delivery failed', error);
      }
    }
    return NextResponse.json({
      member: { id: result.member.id, member_number: result.member.member_number, full_name: result.member.full_name },
      membership: { id: result.membership.id, total, discount: discountAmount, pt_total: ptTotal, starts_on: startsOn, ends_on: endsOn, status: paymentStatus },
      payment_id: result.paymentId,
      welcome_message: welcomeMessage,
      welcome_delivery: welcomeDelivery,
    }, { status: 201 });
  } catch (error) {
    return respondError(error);
  }
}
