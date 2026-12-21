import { NextRequest, NextResponse } from 'next/server';
import { ApiError, dbRequest, requireActor, requireGymActor, requirePermission, respondError } from '@/lib/server';

export async function POST(request: NextRequest) {
  try {
    const actor = await requireActor();
    if (actor.memberId || !actor.gymId) throw new ApiError(403, 'A gym staff account is required to record a payment.');
    await requireGymActor(actor.gymId); await requirePermission(actor, 'payments.post');
    const body = await request.json();
    const amount = Number(body.amount);
    const methods = ['cash','upi','card','pos','bank_transfer','cheque','razorpay','other'];
    if (!body.member_id || !Number.isFinite(amount) || amount <= 0 || !methods.includes(body.method)) throw new ApiError(400, 'Member, positive amount, and valid payment method are required.');
    if (body.method === 'razorpay') throw new ApiError(400, 'Use the Razorpay order flow for online payments.');
    const result = await dbRequest<Array<Record<string, unknown>>>('rpc/record_member_payment', { method: 'POST', body: JSON.stringify({ p_gym_id: actor.gymId, p_member_id: body.member_id, p_membership_id: body.membership_id || null, p_amount: amount, p_method: body.method, p_status: 'paid', p_provider: 'manual', p_reference: body.reference || null, p_installment_id: body.installment_id || null, p_idempotency_key: request.headers.get('idempotency-key') || crypto.randomUUID() }) });
    return NextResponse.json({ payment: result?.[0] || result }, { status: 201 });
  } catch (e) { return respondError(e); }
}
