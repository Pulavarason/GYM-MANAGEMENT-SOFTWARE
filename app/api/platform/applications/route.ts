import { NextResponse } from 'next/server';
import { dbRequest,getActor,platformOnly,respondError } from '@/lib/server';
export async function GET(){try{const actor=await getActor();if(!actor)throw new Error('Sign in required.');platformOnly(actor);const rows=await dbRequest('gym_applications?select=*&order=created_at.desc&limit=100');return NextResponse.json(rows);}catch(e){return respondError(e);}}
