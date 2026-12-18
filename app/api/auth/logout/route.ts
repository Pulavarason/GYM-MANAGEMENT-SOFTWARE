import { NextResponse } from 'next/server';
import { clearRefreshCookie,clearSessionCookie } from '@/lib/server';
import { cookies } from 'next/headers';
import { expiredSessionCookie, revokeSession, sessionCookieName } from '@/lib/session';
export async function POST() { const store=await cookies();await revokeSession(store.get(sessionCookieName)?.value);const response = NextResponse.json({ ok: true }); response.cookies.set(expiredSessionCookie());response.cookies.set(clearSessionCookie()); response.cookies.set(clearRefreshCookie()); return response; }
