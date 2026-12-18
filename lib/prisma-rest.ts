import { prisma } from '@/lib/prisma';
import { ApiError } from '@/lib/server';
import { Prisma } from '@prisma/client';

// Compatibility bridge for existing handlers while they are migrated route by
// route. It accepts the former PostgREST path grammar but executes exclusively
// through Prisma delegates or explicitly allow-listed PostgreSQL business RPCs.
const delegates: Record<string,string> = {
 gyms:'gyms',branches:'branches',users:'users',gym_users:'gymUsers',roles:'roles',permissions:'permissions',role_permissions:'rolePermissions',user_roles:'userRoles',platform_admins:'platformAdmins',subscription_plans:'subscriptionPlans',gym_subscriptions:'gymSubscriptions',gym_applications:'gymApplications',members:'members',membership_plans:'membershipPlans',memberships:'memberships',payments:'payments',emi_schedules:'emiSchedules',emi_installments:'emiInstallments',invoices:'invoices',attendance_devices:'attendanceDevices',attendance:'attendance',audit_logs:'auditLogs',support_tickets:'supportTickets',notifications:'notifications',trainers:'trainers',trainer_assignments:'trainerAssignments',exercises:'exercises',workout_plans:'workoutPlans',workout_sessions:'workoutSessions',diet_plans:'dietPlans',fitness_assessments:'fitnessAssessments',fitness_progress:'fitnessProgress',classes:'classes',class_bookings:'classBookings',staff:'staff',staff_attendance:'staffAttendance',employee_shifts:'employeeShifts',leave_requests:'leaveRequests',payroll:'payroll',leads:'leads',follow_ups:'followUps',expense_categories:'expenseCategories',expenses:'expenses',suppliers:'suppliers',products:'products',inventory:'inventory',equipment:'equipment',notification_templates:'notificationTemplates',automation_rules:'automationRules',automation_logs:'automationLogs',member_documents:'memberDocuments',gym_settings:'gymSettings',member_users:'memberUsers',member_communication_preferences:'memberCommunicationPreferences',platform_settings:'platformSettings',platform_transactions:'platformTransactions',payment_transactions:'paymentTransactions',attendance_device_events:'attendanceDeviceEvents',payment_webhook_events:'paymentWebhookEvents',payment_intents:'paymentIntents',auth_sessions:'authSessions',password_reset_tokens:'passwordResetTokens'
};
function val(raw:string):unknown { const s=raw.replace(/^eq\./,''); if(s==='null')return null;if(s==='true')return true;if(s==='false')return false;return decodeURIComponent(s); }
function parseWhere(params:URLSearchParams):Record<string,any>{
 const where:Record<string,any>={};
 for(const [key,raw] of params){if(['select','order','limit','offset','or','and','on_conflict'].includes(key))continue;
  if(raw.startsWith('eq.'))where[key]=val(raw.slice(3));
  else if(raw==='is.null')where[key]=null;
  else if(raw.startsWith('neq.'))where[key]={not:val(raw.slice(4))};
  else if(raw.startsWith('gte.'))where[key]={gte:val(raw.slice(4))};
  else if(raw.startsWith('gt.'))where[key]={gt:val(raw.slice(3))};
  else if(raw.startsWith('lte.'))where[key]={lte:val(raw.slice(4))};
  else if(raw.startsWith('lt.'))where[key]={lt:val(raw.slice(3))};
  else if(raw.startsWith('in.(')&&raw.endsWith(')'))where[key]={in:raw.slice(4,-1).split(',').map(x=>val(x))};
  else if(raw.startsWith('not.in.(')&&raw.endsWith(')'))where[key]={notIn:raw.slice(8,-1).split(',').map(x=>val(x))};
  else if(raw.startsWith('ilike.'))where[key]={contains:raw.slice(6).replace(/^\*|\*$/g,''),mode:'insensitive'};
 }
 const or=params.get('or'); if(or){const matches=[...or.matchAll(/([a-z_]+)\.ilike\.\*([^*(),]*)\*/g)];if(matches.length)where.OR=matches.map(m=>({[m[1]]:{contains:m[2],mode:'insensitive'}}));}
 const and=params.get('and');if(and){const matches=[...and.matchAll(/([a-z_]+)\.(gte|lte|eq)\.([^,)&]+)/g)];for(const m of matches){const op:Record<string,string>={gte:'gte',lte:'lte',eq:'equals'};where[m[1]]={...(where[m[1]]||{}),[op[m[2]]]:val(m[3])};}}
 return where;
}
function normalizeObject(table:string,value:Record<string,any>):Record<string,any>{
 const model=(Prisma as any).dmmf.datamodel.models.find((m:any)=>m.dbName===table);const fields=new Map((model?.fields||[]).map((f:any)=>[f.name,f]));const out={...value};
 for(const [key,v] of Object.entries(out)){const field=fields.get(key) as any;if(!field||v===null||v===undefined)continue;if(field.type==='DateTime'&&typeof v==='string')out[key]=new Date(v);else if(field.type==='Json'&&typeof v==='string'){try{out[key]=JSON.parse(v)}catch{throw new ApiError(400,`${key} must be valid JSON.`)}}}
 return out;
}
function normalizeWhere(table:string,where:Record<string,any>):Record<string,any>{
 const model=(Prisma as any).dmmf.datamodel.models.find((m:any)=>m.dbName===table);const fields=new Map((model?.fields||[]).map((f:any)=>[f.name,f]));const out={...where};
 for(const [key,v] of Object.entries(out)){if(key==='OR'){out.OR=(v as any[]).map(x=>normalizeWhere(table,x));continue;}const field=fields.get(key) as any;if(!field||field.type!=='DateTime')continue;if(typeof v==='string')out[key]=new Date(v);else if(v&&typeof v==='object')for(const [op,val] of Object.entries(v))if(typeof val==='string')(v as any)[op]=new Date(val);}
 return out;
}
type Projection={select:Record<string,any>;scalars:Array<[string,string]>;relations:Array<{output:string;field:string;many:boolean;projection:Projection}>};
function splitSelection(source:string):string[]{const parts:string[]=[];let depth=0,start=0;for(let i=0;i<source.length;i++){if(source[i]==='(')depth++;else if(source[i]===')')depth--;else if(source[i]===','&&depth===0){parts.push(source.slice(start,i).trim());start=i+1;}if(depth<0)throw new ApiError(400,'Invalid select expression.');}if(depth!==0)throw new ApiError(400,'Invalid select expression.');if(source.slice(start).trim())parts.push(source.slice(start).trim());return parts;}
function modelForTable(table:string):any{const model=(Prisma as any).dmmf.datamodel.models.find((item:any)=>item.dbName===table);if(!model)throw new ApiError(404,'Unknown database resource.');return model;}
function buildProjection(table:string,expression:string):Projection{
 const model=modelForTable(table),select:Record<string,any>={},scalars:Array<[string,string]>=[],relations:Projection['relations']=[];
 for(const part of splitSelection(expression)){
  if(part==='*'){for(const field of model.fields.filter((item:any)=>item.kind!=='object')){select[field.name]=true;scalars.push([field.name,field.name]);}continue;}
  const nested=part.match(/^([^()]+)\((.*)\)$/);
  if(nested){const [requested,output]=nested[1].includes(':')?nested[1].split(':',2).reverse():[nested[1],nested[1]];const target=(Prisma as any).dmmf.datamodel.models.find((item:any)=>item.dbName===requested||item.name.toLowerCase()===requested.toLowerCase());if(!target)throw new ApiError(400,`Unknown related resource: ${requested}.`);const candidates=model.fields.filter((item:any)=>item.kind==='object'&&item.type===target.name);if(candidates.length!==1)throw new ApiError(400,`Related resource is ambiguous or unavailable: ${requested}.`);const relation=candidates[0],child=buildProjection(target.dbName, nested[2]||'*');select[relation.name]={select:child.select};relations.push({output,field:relation.name,many:Boolean(relation.isList),projection:child});continue;}
  const [output,column]=part.includes(':')?part.split(':',2):[part,part];const field=model.fields.find((item:any)=>item.kind!=='object'&&(item.name===column||item.dbName===column));if(!field)throw new ApiError(400,`Unknown selected field: ${column}.`);select[field.name]=true;scalars.push([output,field.name]);
 }
 return {select,scalars,relations};
}
function mapProjection(row:any,projection:Projection):any{if(row===null||row===undefined)return row;if(Array.isArray(row))return row.map(value=>mapProjection(value,projection));const result:Record<string,any>={};for(const [output,field] of projection.scalars)result[output]=row[field];for(const relation of projection.relations){const value=row[relation.field];result[relation.output]=relation.many?(value||[]).map((item:any)=>mapProjection(item,relation.projection)):mapProjection(value,relation.projection);}return result;}
const rpcAllowlist=['record_member_payment','create_emi_schedule','provision_gym_from_application','book_class'];
export async function prismaRest<T>(path:string,init:RequestInit={}):Promise<T>{
 const [pathname,query='']=path.split('?');
 if(pathname.startsWith('rpc/')){
  const name=pathname.slice(4);if(!rpcAllowlist.includes(name))throw new ApiError(404,'Database operation not found.');
  const body=init.body?JSON.parse(String(init.body)):{};
  const signatures:Record<string,string[]>={record_member_payment:['p_gym_id','p_member_id','p_membership_id','p_amount','p_method','p_status','p_provider','p_reference','p_installment_id','p_idempotency_key'],create_emi_schedule:['p_gym_id','p_membership_id','p_advance','p_installment','p_count','p_first_due','p_frequency_days','p_advance_method'],provision_gym_from_application:['p_application_id','p_owner_user_id','p_reviewer_id'],book_class:['p_gym_id','p_class_id','p_member_id','p_session_at']};
  const casts:Record<string,string[]>={record_member_payment:['uuid','uuid','uuid','numeric','text','text','text','text','uuid','text'],create_emi_schedule:['uuid','uuid','numeric','numeric','integer','date','integer','text'],provision_gym_from_application:['uuid','uuid','uuid'],book_class:['uuid','uuid','uuid','timestamptz']};
  const args=signatures[name].map(k=>body[k]??null);const placeholders=args.map((_,i)=>`$${i+1}::${casts[name][i]}`).join(',');return await (prisma as any).$queryRawUnsafe(`SELECT * FROM ${name}(${placeholders})`,...args) as T;
 }
 const table=pathname.replace(/^\//,'').split('/')[0];const delegateName=delegates[table];if(!delegateName)throw new ApiError(404,'Unknown database resource.');const delegate=(prisma as any)[delegateName];if(!delegate)throw new ApiError(500,`Prisma model is missing: ${table}`);
 const params=new URLSearchParams(query);const where=normalizeWhere(table,parseWhere(params));const method=(init.method||'GET').toUpperCase();
 if(method==='GET'){
  const orderRaw=params.get('order')?.split(',')[0];const orderBy=orderRaw?{[orderRaw.split('.')[0]]:orderRaw.split('.')[1]==='desc'?'desc':'asc'}:undefined;
  const limit=Math.min(10000,Math.max(1,Number(params.get('limit'))||1000));const skip=Math.max(0,Number(params.get('offset'))||0);
  const requested=params.get('select');const projection=requested?buildProjection(table,requested):null;const rows=await delegate.findMany({where,orderBy,take:limit,skip,...(projection?{select:projection.select}:{})});return (projection?rows.map((row:any)=>mapProjection(row,projection)):rows) as T;
 }
 const body=init.body?JSON.parse(String(init.body)):{};const minimal=String((init.headers as any)?.Prefer||'').includes('return=minimal');
 if(method==='POST'){
  const rows=Array.isArray(body)?body:[body];
  if(rows.length>1){await delegate.createMany({data:rows.map((r:any)=>normalizeObject(table,r)),skipDuplicates:String((init.headers as any)?.Prefer||'').includes('resolution=ignore-duplicates')});return (minimal?null:rows) as T;}
  const data=normalizeObject(table,rows[0]);const prefer=String((init.headers as any)?.Prefer||'');
  const uniqueUpsert:Record<string,string>={gym_settings:'gym_id',users:'email'};
  let result:any;
  if(prefer.includes('resolution=merge-duplicates')&&uniqueUpsert[table]){const key=uniqueUpsert[table];result=await delegate.upsert({where:{[key]:data[key]},create:data,update:data});}
  else result=await delegate.create({data});
  return (minimal?null:[result]) as T;
 }
 if(method==='PATCH'){
  const normalized=normalizeObject(table,body);const prior=await delegate.findMany({where});await delegate.updateMany({where,data:normalized});if(minimal)return null as T;
  const ids=prior.map((r:any)=>r.id).filter(Boolean);return ids.length?await delegate.findMany({where:{id:{in:ids}}}) as T:[] as T;
 }
 if(method==='DELETE'){
  const prior=await delegate.findMany({where});await delegate.deleteMany({where});return (minimal?null:prior) as T;
 }
 throw new ApiError(405,'Unsupported database operation.');
}
