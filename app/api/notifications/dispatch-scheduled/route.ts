import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

function validSecret(request: NextRequest) {
  const secret = process.env.NOTIFICATION_CRON_SECRET;
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || '';
  if (!secret) return false;
  const expected = Buffer.from(secret);
  const received = Buffer.from(token);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export async function POST(request: NextRequest) {
  if (!validSecret(request)) return NextResponse.json({ error: 'Scheduled notification access denied.' }, { status: 401 });
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return NextResponse.json({ error: 'Set RESEND_API_KEY to deliver scheduled email reminders.' }, { status: 503 });
  const due = await prisma.notifications.findMany({
    where: { channel: 'email', template_key: 'membership_expiry_7d', status: 'scheduled', scheduled_at: { lte: new Date() } },
    orderBy: { scheduled_at: 'asc' }, take: 100,
  });
  let sent = 0, skipped = 0, failed = 0;
  for (const notification of due) {
    const payload = notification.payload as { to?: string; member_id?: string; membership_id?: string; member_name?: string; plan_name?: string; ends_on?: string };
    const current = payload.membership_id ? await prisma.memberships.findFirst({ where: { id: payload.membership_id, gym_id: notification.gym_id || undefined } }) : null;
    const currentEnd = current?.ends_on.toISOString().slice(0, 10);
    if (!payload.to || !current || !['active', 'pending'].includes(current.status) || currentEnd !== payload.ends_on) {
      await prisma.notifications.update({ where: { id: notification.id }, data: { status: 'cancelled', last_error: 'Membership changed before reminder date.' } });
      skipped++;
      continue;
    }
    const safeName = String(payload.member_name || 'Member').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST', cache: 'no-store',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || 'GymOS <onboarding@resend.dev>', to: [payload.to],
          subject: 'Your gym membership expires in 7 days',
          html: `<p>Hi ${safeName},</p><p>Your ${payload.plan_name || 'gym'} membership expires on ${payload.ends_on}. Contact the gym to renew and keep your training on track.</p>`,
        }),
      });
      if (!response.ok) throw new Error('Email provider rejected the reminder.');
      await prisma.notifications.update({ where: { id: notification.id }, data: { status: 'sent', sent_at: new Date(), attempts: { increment: 1 }, last_error: null } });
      sent++;
    } catch (error) {
      await prisma.notifications.update({ where: { id: notification.id }, data: { status: 'failed', attempts: { increment: 1 }, last_error: error instanceof Error ? error.message : 'Delivery failed.' } });
      failed++;
    }
  }
  return NextResponse.json({ processed: due.length, sent, skipped, failed });
}
