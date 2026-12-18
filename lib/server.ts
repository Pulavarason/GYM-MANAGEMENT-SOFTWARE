import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';

export type Actor = { id:string; email:string; name?:string; platformRole?:string; gymId?:string; gymRole?:string; roleId?:string; branchId?:string|null; memberId?:string };
export class ApiError extends Error { constructor(public status:number,message:string){super(message);} }
export const configReady=()=>Boolean(process.env.DATABASE_URL);
export async function dbRequest<T>(path:string,init:RequestInit={}):Promise<T>{const {prismaRest}=await import('@/lib/prisma-rest');return prismaRest<T>(path,init);}
export async function getActor():Promise<Actor|null>{const {getSessionActor}=await import('@/lib/session');return getSessionActor();}
export async function requireActor():Promise<Actor>{const actor=await getActor();if(!actor)throw new ApiError(401,'Sign in to continue.');return actor;}
export async function requireGymActor(gymId?:string):Promise<Actor>{const actor=await requireActor();if(actor.platformRole)throw new ApiError(403,'Platform administrators must use platform operations.');if(!actor.gymId||(gymId&&actor.gymId!==gymId))throw new ApiError(403,'This account does not have access to that gym.');return actor;}
export const platformOnly=(actor:Actor)=>{if(!actor.platformRole)throw new ApiError(403,'Platform administrator access required.');};
export async function requirePermission(actor:Actor,permission:string){if(actor.platformRole)return;if(actor.gymRole==='Owner'||actor.gymRole==='Gym Owner')return;if(!actor.gymId||!actor.roleId)throw new ApiError(403,'This account has no gym role assigned.');const grant=await prisma.rolePermissions.findFirst({where:{role_id:actor.roleId,permission_key:permission}});if(!grant)throw new ApiError(403,'Your role does not allow this action.');}
export async function respondError(error:unknown){const {NextResponse}=await import('next/server');if(error instanceof ApiError)return NextResponse.json({error:error.message},{status:error.status});if(error instanceof Error && error.name==='PrismaClientKnownRequestError'){const code=(error as any).code;const status=code==='P2002'?409:code==='P2025'?404:400;return NextResponse.json({error:code==='P2002'?'A record with these unique values already exists.':code==='P2025'?'Record not found.':'Database operation rejected.'},{status});}console.error('GymOS API error',error);return NextResponse.json({error:'Unexpected server error.'},{status:500});}
export async function writeAudit(actor:Actor,action:string,entityType:string,entityId?:string,metadata:Record<string,unknown>={}){try{await prisma.auditLogs.create({data:{gym_id:actor.gymId||null,actor_id:actor.id,action,entity_type:entityType,entity_id:entityId||null,metadata:metadata as Prisma.InputJsonValue}});}catch(error){console.error('Audit event could not be persisted',error);}}
export function setWorkspaceCookie(name:'gymos-gym'|'gymos-branch',value:string){return {name,value,httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax' as const,path:'/',maxAge:60*60*24*14};}
export function clearSessionCookie(){return {name:'gymos-session',value:'',httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax' as const,path:'/',maxAge:0};}
export function clearRefreshCookie(){return {name:'gymos-refresh',value:'',httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax' as const,path:'/api/auth',maxAge:0};}
