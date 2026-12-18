import { cookies } from 'next/headers';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import { prisma } from '@/lib/prisma';
import { ApiError, type Actor } from '@/lib/server';

export const sessionCookieName = 'gymos-pg-session';
export const sessionExpirySeconds = 60 * 60 * 24 * 14;
export const hashOpaqueToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const hashPassword = (password: string) => argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
export const verifyPassword = (hash: string, password: string) => argon2.verify(hash, password);

export async function createSession(userId: string) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + sessionExpirySeconds * 1000);
  await prisma.authSessions.create({ data: { id: randomUUID(), user_id: userId, token_hash: hashOpaqueToken(token), expires_at: expiresAt } });
  return { token, expiresAt };
}

export function sessionCookie(token: string, maxAge = sessionExpirySeconds) {
  return { name: sessionCookieName, value: token, httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/', maxAge };
}
export function expiredSessionCookie() { return sessionCookie('', 0); }

export async function revokeSession(token?: string | null) {
  if (!token) return;
  await prisma.authSessions.deleteMany({ where: { token_hash: hashOpaqueToken(token) } });
}

export async function getSessionActor(): Promise<Actor | null> {
  const token = (await cookies()).get(sessionCookieName)?.value;
  if (!token) return null;
  const session = await prisma.authSessions.findUnique({ where: { token_hash: hashOpaqueToken(token) } });
  if (!session) return null;
  if (session.expires_at <= new Date()) { await prisma.authSessions.delete({ where: { id: session.id } }); return null; }
  const user = await prisma.users.findUnique({ where: { id: session.user_id } });
  if (!user || user.disabled_at) return null;
  const actor: Actor = { id: user.id, email: user.email, name: user.full_name };
  const admin = await prisma.platformAdmins.findUnique({ where: { user_id: user.id } });
  if (admin) { actor.platformRole = admin.role; return actor; }
  const gymLinks = await prisma.gymUsers.findMany({ where: { user_id: user.id, status: 'active' }, take: 20, orderBy: { created_at: 'asc' } });
  const memberLink = await prisma.memberUsers.findFirst({ where: { user_id: user.id } });
  if (memberLink) {
    actor.gymId = memberLink.gym_id; actor.memberId = memberLink.member_id; actor.gymRole = 'Member';
    return actor;
  }
  const selectedGym = (await cookies()).get('gymos-gym')?.value;
  const link = gymLinks.find(x => x.gym_id === selectedGym) || gymLinks[0];
  if (!link) return actor;
  actor.gymId = link.gym_id; actor.branchId = link.branch_id;
  const userRole = await prisma.userRoles.findFirst({ where: { gym_id: link.gym_id, user_id: user.id } });
  if (userRole) {
    const role = await prisma.roles.findUnique({ where: { id: userRole.role_id } });
    actor.roleId = role?.id; actor.gymRole = role?.name || 'Staff';
  }
  if (actor.gymRole === 'Owner' || actor.gymRole === 'Gym Owner') actor.branchId = (await cookies()).get('gymos-branch')?.value || null;
  return actor;
}

export async function requireSessionActor() {
  const actor = await getSessionActor();
  if (!actor) throw new ApiError(401, 'Sign in to continue.');
  return actor;
}

export async function rotateSession(token: string) {
  const existing = await prisma.authSessions.findUnique({ where: { token_hash: hashOpaqueToken(token) } });
  if (!existing || existing.expires_at <= new Date()) return null;
  const next = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + sessionExpirySeconds * 1000);
  await prisma.authSessions.update({ where: { id: existing.id }, data: { token_hash: hashOpaqueToken(next), expires_at: expiresAt } });
  return { token: next, expiresAt };
}

export async function createPasswordReset(userId: string) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
  await prisma.passwordResetTokens.create({ data: { id: randomUUID(), user_id: userId, token_hash: hashOpaqueToken(token), expires_at: expiresAt } });
  return token;
}

export async function sendPasswordResetEmail(email: string, token: string): Promise<string | undefined> {
  const apiKey = process.env.RESEND_API_KEY;
  const origin = process.env.APP_URL || 'http://localhost:3000';
  const url = `${origin}/reset-password?token=${encodeURIComponent(token)}`;
  if (!apiKey) {
    if (process.env.NODE_ENV === 'development') return url;
    throw new ApiError(503, 'Password reset email is not configured. Set RESEND_API_KEY to send recovery links.');
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST', cache: 'no-store',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM || 'GymOS <onboarding@resend.dev>', to: [email], subject: 'Reset your GymOS password', html: `<p>Use this link within 30 minutes to reset your GymOS password:</p><p><a href="${url}">Reset password</a></p>` })
  });
  if (!response.ok) throw new ApiError(502, 'The password reset email could not be delivered.');
  return undefined;
}
