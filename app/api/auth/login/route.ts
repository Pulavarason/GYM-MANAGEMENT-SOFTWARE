import { NextRequest, NextResponse } from 'next/server';
import { ApiError, respondError } from '@/lib/server';
import { prisma } from '@/lib/prisma';
import { createSession, sessionCookie, verifyPassword } from '@/lib/session';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    if (typeof body.email !== 'string' || typeof body.password !== 'string') throw new ApiError(400, 'Enter a valid email and password.');
    const user = await prisma.users.findUnique({ where: { email: body.email.trim().toLowerCase() } });
    if (!user?.password_hash || user.disabled_at || !(await verifyPassword(user.password_hash, body.password))) throw new ApiError(401, 'Email or password is incorrect.');
    const session = await createSession(user.id);
    const response = NextResponse.json({ ok: true, user: { id: user.id, email: user.email, name: user.full_name } });
    response.cookies.set(sessionCookie(session.token));
    return response;
  } catch (e) { return respondError(e); }
}
