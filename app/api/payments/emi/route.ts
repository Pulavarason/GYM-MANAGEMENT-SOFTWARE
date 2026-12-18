import { NextRequest, NextResponse } from 'next/server';
import { ApiError, dbRequest, requireActor, requireGymActor, requirePermission, respondError } from '@/lib/server';
import { buildInstallmentSchedule } from '@/lib/finance.mjs';
export async function POST(request: NextRequest) {
 try {
  const actor = await requireActor(); if (!actor.gymId || actor.memberId) throw new ApiError(403,'Gym staff access required.');
  await requireGymActor(actor.gymId); await requirePermission(actor,'payments.post');
  const data = await request.json(); const advance=Number(data.advance||0), installment=Number(data.installment), count=Number(data.count), days=Number(data.frequencyDays||30);
  if (!data.membership_id || !Number.isFinite(advance) || !Number.isFinite(installment) || !Number.isInteger(count) || count<1 || count>60 || !/^\d{4}-\d\d-\d\d$/.test(data.firstDue||'')) throw new ApiError(400,'Valid membership, amount, installment count, and first due date are required.');
  const memberships=await dbRequest<Array<{total:number}>>(`memberships?id=eq.${encodeURIComponent(data.membership_id)}&gym_id=eq.${actor.gymId}&select=total&limit=1`);if(!memberships[0])throw new ApiError(404,'Membership not found.');buildInstallmentSchedule({total:memberships[0].total,advance,installment,count,firstDue:data.firstDue,frequencyDays:days});
  const result=await dbRequest('rpc/create_emi_schedule',{method:'POST',body:JSON.stringify({p_gym_id:actor.gymId,p_membership_id:data.membership_id,p_advance:advance,p_installment:installment,p_count:count,p_first_due:data.firstDue,p_frequency_days:days,p_advance_method:data.advance_method||'cash'})});
  return NextResponse.json({schedule:result},{status:201});
 } catch(e){return respondError(e);}
}
