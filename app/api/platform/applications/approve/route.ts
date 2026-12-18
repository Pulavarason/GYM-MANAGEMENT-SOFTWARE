import { NextRequest, NextResponse } from 'next/server';
import { randomBytes, randomUUID } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { ApiError, dbRequest, getActor, platformOnly, respondError } from '@/lib/server';
import { createPasswordReset, hashPassword, sendPasswordResetEmail } from '@/lib/session';
export async function POST(request: NextRequest) {
  try {
    const actor = await getActor(); if (!actor) throw new ApiError(401, 'Sign in required.'); platformOnly(actor);
    const { applicationId } = await request.json(); if (!applicationId) throw new ApiError(400, 'Application id is required.');
    const application = await prisma.gymApplications.findUnique({ where: { id:String(applicationId) } });
    if (!application || !['submitted','under_review'].includes(application.status)) throw new ApiError(404, 'Application is not awaiting review.');
    if (await prisma.users.findUnique({ where: { email:application.email } })) throw new ApiError(409, 'An account already exists for this application email.');
    const userId = randomUUID();
    await prisma.users.create({ data: { id:userId,email:application.email,full_name:application.owner_name,password_hash:await hashPassword(randomBytes(48).toString('base64url')) } });
    try {
      const gym = await dbRequest('rpc/provision_gym_from_application',{method:'POST',body:JSON.stringify({p_application_id:application.id,p_owner_user_id:userId,p_reviewer_id:actor.id})});
      const reset = await createPasswordReset(userId); const devSetupUrl=await sendPasswordResetEmail(application.email,reset);
      return NextResponse.json({ approved:true,gym,...(devSetupUrl?{devSetupUrl}:{}) },{status:201});
    } catch (error) {
      // If provisioning failed, the unlinked temporary account is safe to remove.
      const link = await prisma.gymUsers.findFirst({ where:{user_id:userId} });
      if (!link) await prisma.users.deleteMany({ where:{id:userId} });
      throw error;
    }
  } catch (e) { return respondError(e); }
}
