import { NextRequest, NextResponse } from 'next/server';
import { dbRequest, ApiError, respondError } from '@/lib/server';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const gymName = String(body.gymName || '').trim(), ownerName = String(body.ownerName || '').trim(), email = String(body.email || '').trim().toLowerCase(), phone = String(body.phone || '').trim();
    if (gymName.length < 2 || ownerName.length < 2 || !/^\S+@\S+\.\S+$/.test(email) || phone.length < 7) throw new ApiError(400, 'Gym, owner, valid email, and phone are required.');
    const rows = await dbRequest<Array<{ id: string }>>('gym_applications', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ gym_name: gymName, owner_name: ownerName, email, phone, payload: body, status: 'submitted' }) });
    return NextResponse.json({ submitted: true, applicationId: rows?.[0]?.id }, { status: 201 });
  } catch (e) { return respondError(e); }
}
