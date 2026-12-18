import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { ApiError, respondError } from '@/lib/server';
import { rotateSession, sessionCookie, sessionCookieName } from '@/lib/session';
export async function POST(_request: NextRequest) {
  try {
    const oldToken = (await cookies()).get(sessionCookieName)?.value;
    if (!oldToken) throw new ApiError(401, 'Session expired.');
    const rotated = await rotateSession(oldToken);
    if (!rotated) throw new ApiError(401, 'Session expired. Sign in again.');
    const response = NextResponse.json({ ok: true, expiresAt: rotated.expiresAt.toISOString() });
    response.cookies.set(sessionCookie(rotated.token));
    return response;
  } catch (e) { return respondError(e); }
}
