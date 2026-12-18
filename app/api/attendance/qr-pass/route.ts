import { NextResponse } from 'next/server';
import { createHmac, randomUUID } from 'node:crypto';
import { ApiError, requireActor, respondError } from '@/lib/server';
export const runtime='nodejs';
export async function GET(){try{const actor=await requireActor();if(!actor.memberId||!actor.gymId)throw new ApiError(403,'Member account required.');const secret=process.env.QR_ATTENDANCE_SECRET;if(!secret)throw new ApiError(503,'QR attendance is not configured.');const exp=Math.floor(Date.now()/1000)+90,payload=Buffer.from(JSON.stringify({gymId:actor.gymId,memberId:actor.memberId,exp,jti:randomUUID()})).toString('base64url');const signature=createHmac('sha256',secret).update(payload).digest('base64url');return NextResponse.json({token:`${payload}.${signature}`,expiresAt:new Date(exp*1000).toISOString()});}catch(e){return respondError(e);}}
