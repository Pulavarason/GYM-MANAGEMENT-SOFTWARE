import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ApiError, respondError } from '@/lib/server';
import { createPasswordReset, sendPasswordResetEmail } from '@/lib/session';
export async function POST(request: NextRequest) {
  try {
    const body = await request.json(); const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new ApiError(400, 'Enter a valid email.');
    const user = await prisma.users.findUnique({ where: { email } });
    let devResetUrl: string | undefined;
    if (user && !user.disabled_at) { const token = await createPasswordReset(user.id); devResetUrl = await sendPasswordResetEmail(email, token); }
    return NextResponse.json({ ok: true, message: 'If the account exists, a recovery email has been sent.', ...(devResetUrl?{devResetUrl}:{}) });
  } catch (e) { return respondError(e); }
}
