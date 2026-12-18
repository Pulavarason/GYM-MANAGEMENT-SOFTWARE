import { NextRequest, NextResponse } from 'next/server';
import { ApiError, respondError } from '@/lib/server';
import { prisma } from '@/lib/prisma';
import { hashPassword } from '@/lib/session';
import { randomUUID } from 'node:crypto';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 12 || !fullName) throw new ApiError(400, 'Provide your name, a valid email, and a password with at least 12 characters.');
    const password_hash = await hashPassword(password);
    const user = await prisma.users.create({ data: { id: randomUUID(), email, full_name: fullName, password_hash } });
    return NextResponse.json({ ok: true, user: { id: user.id, email: user.email } }, { status: 201 });
  } catch (e) { return respondError(e); }
}
