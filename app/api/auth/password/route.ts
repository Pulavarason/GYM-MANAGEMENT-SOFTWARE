import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ApiError, respondError } from '@/lib/server';
import { hashOpaqueToken, hashPassword } from '@/lib/session';
export async function POST(request: NextRequest) {
  try {
    const { accessToken, token, password } = await request.json(); const resetToken = typeof token === 'string' ? token : accessToken;
    if (typeof resetToken !== 'string' || typeof password !== 'string' || password.length < 12) throw new ApiError(400, 'A valid recovery token and password with at least 12 characters are required.');
    const tokenHash = hashOpaqueToken(resetToken); const now = new Date(); const password_hash = await hashPassword(password);
    await prisma.$transaction(async tx => {
      const reset = await tx.passwordResetTokens.findUnique({ where: { token_hash: tokenHash } });
      if (!reset || reset.used_at || reset.expires_at <= now) throw new ApiError(400, 'Recovery link is invalid or expired.');
      await tx.users.update({ where: { id: reset.user_id }, data: { password_hash, updated_at: now } });
      await tx.passwordResetTokens.update({ where: { id: reset.id }, data: { used_at: now } });
      await tx.authSessions.deleteMany({ where: { user_id: reset.user_id } });
    });
    return NextResponse.json({ updated: true });
  } catch (e) { return respondError(e); }
}
