import { NextRequest, NextResponse } from 'next/server';
import { randomBytes, randomUUID } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { ApiError, requireActor, requireGymActor, requirePermission, respondError } from '@/lib/server';
import { createPasswordReset, hashPassword, sendPasswordResetEmail } from '@/lib/session';
export async function POST(request: NextRequest) {
  let createdUserId:string|undefined;
  try {
    const actor = await requireActor(); if (!actor.gymId || actor.memberId) throw new ApiError(403, 'Gym staff access required.');
    await requireGymActor(actor.gymId); await requirePermission(actor, 'members.patch');
    const { memberId } = await request.json();
    const member = await prisma.members.findFirst({ where: { id: String(memberId), gym_id: actor.gymId }, select: { id:true,email:true,full_name:true } });
    if (!member?.email) throw new ApiError(400, 'Add an email address to the member profile before inviting portal access.');
    if (await prisma.memberUsers.findFirst({ where: { gym_id:actor.gymId,member_id:member.id } })) throw new ApiError(409, 'This member already has portal access.');
    const existing = await prisma.users.findUnique({ where: { email:member.email } });
    if (existing) throw new ApiError(409, 'This email already belongs to an account.');
    const userId = randomUUID();createdUserId=userId;
    await prisma.$transaction(async tx => {
      await tx.users.create({ data: { id:userId,email:member.email!,full_name:member.full_name,password_hash:await hashPassword(randomBytes(48).toString('base64url')) } });
      await tx.memberUsers.create({ data: { gym_id:actor.gymId!,member_id:member.id,user_id:userId } });
    });
    const reset = await createPasswordReset(userId);
    const devSetupUrl=await sendPasswordResetEmail(member.email, reset);
    return NextResponse.json({ invited:true,memberId:member.id,...(devSetupUrl?{devSetupUrl}:{}) }, { status:201 });
  } catch (e) { if(createdUserId)await prisma.$transaction(async tx=>{await tx.passwordResetTokens.deleteMany({where:{user_id:createdUserId}});await tx.memberUsers.deleteMany({where:{user_id:createdUserId}});await tx.users.deleteMany({where:{id:createdUserId}});}).catch(()=>undefined);return respondError(e); }
}
