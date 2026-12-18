import { NextRequest, NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { dbRequest, ApiError, respondError } from '@/lib/server';
export const runtime='nodejs';
export async function POST(request:NextRequest){
 try{
  const secret=process.env.RAZORPAY_WEBHOOK_SECRET;if(!secret)throw new ApiError(503,'Razorpay webhook is not configured.');
  const raw=await request.text(),signature=request.headers.get('x-razorpay-signature')||'',eventId=request.headers.get('x-razorpay-event-id')||'';
  const expected=createHmac('sha256',secret).update(raw).digest();let received:Buffer;try{received=Buffer.from(signature,'hex')}catch{throw new ApiError(401,'Invalid webhook signature.');}
  if(!signature||received.length!==expected.length||!timingSafeEqual(received,expected))throw new ApiError(401,'Invalid webhook signature.');
  if(!eventId)throw new ApiError(400,'Webhook event id is required.');
  const payload=JSON.parse(raw);const event=payload.event;
  const stored=await dbRequest<Array<{event_id:string}>>('payment_webhook_events',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=representation'},body:JSON.stringify({provider:'razorpay',event_id:eventId,status:'received',detail:{event}})});if(!stored?.length)return NextResponse.json({received:true,duplicate:true});
  if(event==='payment.captured'||event==='payment.failed'){
   const payment=payload.payload?.payment?.entity;const orderId=payment?.order_id;
   if(!orderId)throw new ApiError(400,'Webhook is missing the order reference.');
   const intents=await dbRequest<Array<{id:string;gym_id:string;member_id:string;membership_id:string|null;installment_id:string|null;amount:number}>>(`payment_intents?provider_order_id=eq.${encodeURIComponent(orderId)}&select=*&limit=1`);
   const intent=intents[0];if(!intent)throw new ApiError(404,'No GymOS payment intent matches this gateway order.');
   const status=event==='payment.captured'?'paid':'failed';
   if(status==='paid') await dbRequest('rpc/record_member_payment',{method:'POST',body:JSON.stringify({p_gym_id:intent.gym_id,p_member_id:intent.member_id,p_membership_id:intent.membership_id,p_amount:Number(payment.amount)/100,p_method:'razorpay',p_status:'paid',p_provider:'razorpay',p_reference:payment.id,p_installment_id:intent.installment_id,p_idempotency_key:`razorpay:${payment.id}`})});
   await dbRequest(`payment_intents?id=eq.${intent.id}`,{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({status,payload:{gateway_payment_id:payment.id}})});
  }
  await dbRequest(`payment_webhook_events?provider=eq.razorpay&event_id=eq.${encodeURIComponent(eventId)}`,{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({status:'processed',processed_at:new Date().toISOString()})});
  return NextResponse.json({received:true});
 }catch(e){return respondError(e);}
}
