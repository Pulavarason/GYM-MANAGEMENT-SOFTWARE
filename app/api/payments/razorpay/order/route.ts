import { NextRequest, NextResponse } from 'next/server';
import { ApiError, dbRequest, requireActor, requireGymActor, requirePermission, respondError } from '@/lib/server';

export async function POST(request: NextRequest) {
 try {
  const actor=await requireActor(); if(!actor.gymId) throw new ApiError(403,'Gym account required.');
  const key=process.env.RAZORPAY_KEY_ID, secret=process.env.RAZORPAY_KEY_SECRET; if(!key||!secret) throw new ApiError(503,'Razorpay is not configured.');
  const data=await request.json(); const amount=Number(data.amount); if(actor.memberId&&data.member_id&&data.member_id!==actor.memberId)throw new ApiError(403,'Members can only pay their own balance.');const memberId=actor.memberId||data.member_id;if(!memberId||!Number.isFinite(amount)||amount<=0) throw new ApiError(400,'Member and positive amount are required.');
  if(!actor.memberId){await requireGymActor(actor.gymId);await requirePermission(actor,'payments.post');}
  if(data.membership_id){const m=await dbRequest<Array<{id:string;member_id:string;total:number}>>(`memberships?id=eq.${encodeURIComponent(data.membership_id)}&gym_id=eq.${actor.gymId}&select=id,member_id,total&limit=1`);if(!m[0]||m[0].member_id!==memberId)throw new ApiError(404,'Membership not found for this member.');const paid=await dbRequest<Array<{amount:number}>>(`payments?gym_id=eq.${actor.gymId}&membership_id=eq.${m[0].id}&status=eq.paid&select=amount&limit=1000`);const balance=Math.max(0,Number(m[0].total)-paid.reduce((s,p)=>s+Number(p.amount),0));if(amount>balance+0.001)throw new ApiError(400,'Payment amount exceeds the membership outstanding balance.');if(balance<=0)throw new ApiError(409,'Membership has no outstanding balance.');}
  if(data.installment_id){const installments=await dbRequest<Array<{id:string;gym_id:string;amount:number;amount_paid:number;status:string}>>(`emi_installments?id=eq.${encodeURIComponent(data.installment_id)}&gym_id=eq.${actor.gymId}&select=id,gym_id,amount,amount_paid,status&limit=1`);const item=installments[0];if(!item||item.status==='cancelled')throw new ApiError(404,'EMI installment not found.');if(amount>Number(item.amount)-Number(item.amount_paid)+0.001)throw new ApiError(400,'Payment exceeds the EMI installment balance.');}
  const receipt=`gymos_${crypto.randomUUID().replaceAll('-','').slice(0,24)}`;
  const response=await fetch('https://api.razorpay.com/v1/orders',{method:'POST',headers:{Authorization:`Basic ${Buffer.from(`${key}:${secret}`).toString('base64')}`,'Content-Type':'application/json'},body:JSON.stringify({amount:Math.round(amount*100),currency:'INR',receipt,notes:{gym_id:actor.gymId,member_id:memberId,membership_id:data.membership_id||''}}),cache:'no-store'});
  const order=await response.json(); if(!response.ok) throw new ApiError(502,order.error?.description||'Razorpay order creation failed.');
  await dbRequest('payment_intents',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({gym_id:actor.gymId,member_id:memberId,membership_id:data.membership_id||null,installment_id:data.installment_id||null,provider:'razorpay',provider_order_id:order.id,amount,status:'created',payload:{receipt}})});
  return NextResponse.json({orderId:order.id,amount:order.amount,currency:order.currency,keyId:key});
 }catch(e){return respondError(e);}
}
