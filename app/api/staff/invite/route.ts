import { NextRequest, NextResponse } from 'next/server';
import { randomUUID, randomBytes } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { ApiError, requireActor, requireGymActor, requirePermission, respondError } from '@/lib/server';
import { createPasswordReset, hashPassword, sendPasswordResetEmail } from '@/lib/session';
export async function POST(request: NextRequest) {
  let createdUserId: string | undefined;
  try {
    const actor = await requireActor(); if (!actor.gymId || actor.memberId) throw new ApiError(403, 'Gym owner access is required.');
    await requireGymActor(actor.gymId); await requirePermission(actor, 'staff.post');
    const body = await request.json(); const email = String(body.email || '').trim().toLowerCase();
    const fullName = String(body.full_name || email.split('@')[0]).trim();
    if (!/^\S+@\S+\.\S+$/.test(email) || !body.role_id) throw new ApiError(400, 'Valid email and staff role are required.');
    const [role, branch] = await Promise.all([
      prisma.roles.findFirst({ where: { id: String(body.role_id), gym_id: actor.gymId } }),
      prisma.branches.findFirst({ where: { id: String(body.branch_id || actor.branchId || ''), gym_id: actor.gymId } })
    ]);
    if (!role || role.name === 'Owner') throw new ApiError(400, 'Select a valid non-owner role.');
    if (!branch) throw new ApiError(400, 'Select a branch belonging to this gym.');
    if (await prisma.users.findUnique({ where: { email } })) throw new ApiError(409, 'An account with this email already exists.');
    createdUserId = randomUUID();
    await prisma.$transaction(async tx => {
      await tx.users.create({ data: { id: createdUserId!, email, full_name: fullName, password_hash: await hashPassword(randomBytes(48).toString('base64url')) } });
      await tx.gymUsers.create({ data: { gym_id: actor.gymId!, user_id: createdUserId!, branch_id: branch.id, status: 'active' } });
      await tx.userRoles.create({ data: { gym_id: actor.gymId!, user_id: createdUserId!, role_id: role.id } });
      await tx.staff.create({ data: { gym_id: actor.gymId!, user_id: createdUserId!, branch_id: branch.id, designation: role.name, employment_status: 'active', joined_on: new Date() } });
    });
    const resetToken = await createPasswordReset(createdUserId);
    const devSetupUrl=await sendPasswordResetEmail(email, resetToken);
    return NextResponse.json({ invited: true, userId: createdUserId, role: role.name, ...(devSetupUrl?{devSetupUrl}:{}) }, { status: 201 });
  } catch (e) {
    if (createdUserId) await prisma.$transaction(async tx=>{await tx.passwordResetTokens.deleteMany({where:{user_id:createdUserId}});await tx.staff.deleteMany({where:{user_id:createdUserId}});await tx.userRoles.deleteMany({where:{user_id:createdUserId}});await tx.gymUsers.deleteMany({where:{user_id:createdUserId}});await tx.users.deleteMany({where:{id:createdUserId}});}).catch(()=>undefined);
    return respondError(e);
  }
}
