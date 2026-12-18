import { NextResponse } from 'next/server';
import { getActor, respondError } from '@/lib/server';
export async function GET() { try { const actor = await getActor(); return NextResponse.json({ user: actor }); } catch (e) { return respondError(e); } }
