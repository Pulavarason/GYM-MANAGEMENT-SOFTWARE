import { NextRequest, NextResponse } from 'next/server';
import { ApiError, dbRequest, requireActor, requireGymActor, requirePermission, respondError,writeAudit } from '@/lib/server';

const resources: Record<string, { table: string; permission: string; deletable?: boolean; immutable?: boolean }> = {
  members: { table: 'members', permission: 'members' }, membership_plans: { table: 'membership_plans', permission: 'memberships' }, memberships: { table: 'memberships', permission: 'memberships' }, payments: { table: 'payments', permission: 'payments', immutable: true }, emi_schedules: { table: 'emi_schedules', permission: 'payments', immutable: true }, emi_installments: { table: 'emi_installments', permission: 'payments', immutable: true }, invoices: { table: 'invoices', permission: 'payments', immutable: true },
  attendance: { table: 'attendance', permission: 'attendance', immutable: true }, trainers: { table: 'trainers', permission: 'training' }, trainer_assignments: { table: 'trainer_assignments', permission: 'training' }, workout_plans: { table: 'workout_plans', permission: 'training' }, exercises: { table: 'exercises', permission: 'training' }, diet_plans: { table: 'diet_plans', permission: 'training' }, fitness_assessments: { table: 'fitness_assessments', permission: 'training' }, fitness_progress: { table: 'fitness_progress', permission: 'training' }, classes: { table: 'classes', permission: 'classes' }, class_bookings: { table: 'class_bookings', permission: 'classes', immutable: true },
  staff: { table: 'staff', permission: 'staff' }, staff_attendance: { table: 'staff_attendance', permission: 'staff' }, employee_shifts: { table: 'employee_shifts', permission: 'staff' }, leave_requests: { table: 'leave_requests', permission: 'staff' }, payroll: { table: 'payroll', permission: 'payroll' }, leads: { table: 'leads', permission: 'leads' }, follow_ups: { table: 'follow_ups', permission: 'leads' }, expenses: { table: 'expenses', permission: 'expenses' }, expense_categories: { table: 'expense_categories', permission: 'expenses' }, suppliers: { table: 'suppliers', permission: 'inventory' }, products: { table: 'products', permission: 'inventory' }, inventory: { table: 'inventory', permission: 'inventory', immutable: true }, equipment: { table: 'equipment', permission: 'inventory' }, support_tickets: { table: 'support_tickets', permission: 'support' }, notifications: { table: 'notifications', permission: 'notifications', immutable: true }, notification_templates: { table: 'notification_templates', permission: 'notifications' }, automation_rules: { table: 'automation_rules', permission: 'automations' }, automation_logs: { table: 'automation_logs', permission: 'automations', immutable: true }, branches: { table: 'branches', permission: 'branches' }, gym_settings: { table: 'gym_settings', permission: 'settings' }, gym_subscriptions: { table: 'gym_subscriptions', permission: 'subscriptions', immutable: true },
};
const sensitive = new Set(['payments','emi_schedules','emi_installments','invoices','attendance','inventory','notifications','gym_subscriptions','automation_logs']);
const branchScoped = new Set(['members','memberships','attendance','trainers','classes','staff','staff_attendance','employee_shifts','expenses','leads','equipment','inventory']);
const orderColumn:Record<string,string>={members:'created_at',memberships:'created_at',membership_plans:'created_at',payments:'created_at',emi_schedules:'created_at',emi_installments:'due_on',attendance:'checked_in_at',trainers:'created_at',trainer_assignments:'created_at',workout_plans:'created_at',workout_sessions:'completed_at',diet_plans:'created_at',fitness_assessments:'assessed_at',fitness_progress:'recorded_at',class_bookings:'created_at',staff_attendance:'clock_in',employee_shifts:'starts_at',leave_requests:'starts_on',payroll:'period_start',leads:'created_at',follow_ups:'occurred_at',expenses:'created_at',inventory:'created_at',support_tickets:'created_at',notifications:'created_at',automation_rules:'created_at',automation_logs:'created_at',branches:'created_at',gym_subscriptions:'created_at'};
const assignedRead: Record<string, string[]> = { Receptionist: ['members','memberships','attendance','payments','invoices'], Trainer: ['members','attendance','trainers','workout_plans','workout_sessions','exercises','diet_plans','fitness_assessments','fitness_progress','classes','class_bookings'], Accountant: ['members','memberships','payments','emi_schedules','emi_installments','invoices','expenses','expense_categories','payroll'], 'Branch Manager': Object.keys(resources).filter(x => !['gym_settings','gym_subscriptions','automation_rules','automation_logs'].includes(x)), 'Sales Executive': ['members','membership_plans','memberships','leads','follow_ups'], Member: ['members','memberships','payments','emi_schedules','emi_installments','invoices','attendance','workout_plans','diet_plans','fitness_progress','classes','class_bookings','notifications','support_tickets'] };

type Context = { params: Promise<{ resource: string }> };
async function scope(resource: string, request: NextRequest, write = false) {
  const definition = resources[resource]; if (!definition) throw new ApiError(404, 'Unknown resource.');
  const actor = await requireActor();
  if (actor.platformRole) { if (!resource.startsWith('platform_')) throw new ApiError(403, 'Use platform administration endpoints.'); return { actor, definition, gymId: null as string | null }; }
  if (actor.memberId) {
    if (!assignedRead.Member.includes(resource) || (write && !['support_tickets','class_bookings'].includes(resource))) throw new ApiError(403, 'Member portal access is limited to their own records.');
  } else {
    const gymId = request.nextUrl.searchParams.get('gym_id') || actor.gymId;
    const gymActor = await requireGymActor(gymId || undefined);
    const role = gymActor.gymRole || 'Staff';
    if (role !== 'Owner' && role !== 'Gym Owner' && !assignedRead[role]?.includes(resource)) throw new ApiError(403, 'This role cannot access the requested module.');
    if (write) await requirePermission(gymActor, `${definition.permission}.${request.method.toLowerCase()}`);
    return { actor: gymActor, definition, gymId: gymActor.gymId! };
  }
  return { actor, definition, gymId: actor.gymId! };
}

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const { resource } = await params; const { actor, definition, gymId } = await scope(resource, request);
    const query = new URLSearchParams({ select: '*' });
    if (gymId) query.set('gym_id', `eq.${gymId}`);
    const id = request.nextUrl.searchParams.get('id'); if (id) query.set('id', `eq.${id}`);
    const status = request.nextUrl.searchParams.get('status'); if (status && /^[a-z_ -]{1,40}$/i.test(status)) query.set('status', `eq.${status}`);
    const search = request.nextUrl.searchParams.get('search')?.trim();
    if (resource === 'members' && search) query.set('or', `(full_name.ilike.*${search.replace(/[(),]/g,'')}*,phone.ilike.*${search.replace(/[(),]/g,'')}*,member_number.ilike.*${search.replace(/[(),]/g,'')}*)`);
    if (actor.memberId) {
      const filters: Record<string,string> = { members: 'id', memberships: 'member_id', payments: 'member_id', invoices: 'member_id', attendance: 'member_id', workout_plans: 'member_id', diet_plans: 'member_id', fitness_progress: 'member_id', class_bookings: 'member_id', notifications: 'recipient_id', support_tickets: 'requester_id' };
      const key = filters[resource]; if (!key && resource !== 'emi_schedules' && resource !== 'emi_installments') return NextResponse.json([]); if(key)query.set(key, `eq.${resource==='notifications'||resource==='support_tickets'?actor.id:actor.memberId}`);
      if (resource === 'emi_schedules' || resource === 'emi_installments') {
        const memberships = await dbRequest<Array<{id:string}>>(`memberships?gym_id=eq.${actor.gymId}&member_id=eq.${actor.memberId}&select=id`);
        const membershipIds = memberships.map(x=>x.id); if (!membershipIds.length) return NextResponse.json([]);
        const scheduleRows = resource === 'emi_installments' ? await dbRequest<Array<{id:string}>>(`emi_schedules?gym_id=eq.${actor.gymId}&membership_id=in.(${membershipIds.join(',')})&select=id`) : [];
        const ids = resource === 'emi_schedules' ? membershipIds : scheduleRows.map(x=>x.id);
        query.set(resource === 'emi_schedules' ? 'membership_id' : 'schedule_id', `in.(${ids.join(',')})`);
      }
    } else {
      if (actor.gymRole==='Trainer') {
        const trainers=await dbRequest<Array<{id:string}>>(`trainers?gym_id=eq.${actor.gymId}&user_id=eq.${actor.id}&select=id&limit=10`);const trainerIds=trainers.map(x=>x.id);if(!trainerIds.length)return NextResponse.json([]);
        if(resource==='members'||resource==='attendance'||resource==='workout_plans'||resource==='workout_sessions'||resource==='diet_plans'||resource==='fitness_progress'||resource==='fitness_assessments'){
          const assignments=await dbRequest<Array<{member_id:string}>>(`trainer_assignments?gym_id=eq.${actor.gymId}&trainer_id=in.(${trainerIds.join(',')})&select=member_id`);const memberIds=[...new Set(assignments.map(x=>x.member_id))];if(!memberIds.length)return NextResponse.json([]);query.set(resource==='members'?'id':'member_id',`in.(${memberIds.join(',')})`);
        }else if(resource==='classes')query.set('trainer_id',`in.(${trainerIds.join(',')})`);
      }
      if(actor.branchId&&branchScoped.has(resource))query.set('branch_id', `eq.${actor.branchId}`);
      if(resource==='members'&&!['Owner','Gym Owner','Branch Manager'].includes(actor.gymRole||''))query.set('select','id,gym_id,branch_id,member_number,full_name,email,phone,whatsapp,status,joined_on');
    }
    if(orderColumn[resource])query.set('order', `${orderColumn[resource]}.desc`); query.set('limit', String(Math.min(100, Math.max(1, Number(request.nextUrl.searchParams.get('limit')) || 50))));
    const rows = await dbRequest(`${definition.table}?${query.toString()}`);
    return NextResponse.json(rows);
  } catch (e) { return respondError(e); }
}

export async function POST(request: NextRequest, { params }: Context) {
  try {
    const { resource } = await params; const { actor, definition, gymId } = await scope(resource, request, true);
    if (definition.immutable) throw new ApiError(405, 'This ledger is append-only; use its dedicated operation.');
    const body = await request.json(); if (!body || Array.isArray(body) || typeof body !== 'object') throw new ApiError(400, 'A JSON object is required.');
    const clean = { ...body, gym_id: gymId };
    delete clean.id; delete clean.created_at; delete clean.updated_at; delete clean.deleted_at;
    // A branch is a top-level location record; selected workspace branch context
    // must not be passed as a branch_id field when creating another branch.
    if (resource === 'branches') { delete clean.branch_id; clean.timezone = 'Asia/Kolkata'; }
    if(branchScoped.has(resource)){if(actor.branchId)clean.branch_id=actor.branchId;else if(clean.branch_id){const valid=await dbRequest<Array<{id:string}>>(`branches?id=eq.${encodeURIComponent(clean.branch_id)}&gym_id=eq.${gymId}&select=id&limit=1`);if(!valid[0])throw new ApiError(400,'Branch does not belong to this gym.');}else if(['members','memberships','attendance','trainers','classes','staff','staff_attendance','employee_shifts','expenses','leads','equipment'].includes(resource))throw new ApiError(400,'Branch is required for this record.');}
    if (resource === 'members' && (!String(clean.full_name || '').trim() || !String(clean.phone || '').trim())) throw new ApiError(400, 'Member name and phone are required.');
    if (resource === 'payments') throw new ApiError(405, 'Record payments through the ledger endpoint.');
    if (resource === 'class_bookings') throw new ApiError(405, 'Book sessions through the class booking endpoint.');
    if (resource === 'support_tickets' && actor.memberId) { clean.requester_id=actor.id; clean.status='open'; }
    if(actor.gymRole==='Trainer'){
      if(['trainers','trainer_assignments'].includes(resource))throw new ApiError(403,'Trainers cannot change trainer or assignment records.');
      if(['workout_plans','workout_sessions','diet_plans','fitness_progress','fitness_assessments'].includes(resource)){
        const trainers=await dbRequest<Array<{id:string}>>(`trainers?gym_id=eq.${gymId}&user_id=eq.${actor.id}&select=id&limit=1`);const trainerId=trainers[0]?.id;if(!trainerId)throw new ApiError(403,'Trainer profile is not linked.');
        const memberId=clean.member_id||'';const assignment=await dbRequest<Array<{member_id:string}>>(`trainer_assignments?gym_id=eq.${gymId}&trainer_id=eq.${trainerId}&member_id=eq.${encodeURIComponent(memberId)}&select=member_id&limit=1`);if(!assignment[0])throw new ApiError(403,'Member is not assigned to this trainer.');if(resource==='workout_plans')clean.trainer_id=trainerId;if(resource==='diet_plans')clean.author_id=actor.id;
      }
    }
    const rows = await dbRequest(`${definition.table}`, { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(clean) });
    await writeAudit(actor,`${resource}.created`,definition.table,(rows as any)?.[0]?.id,{branch_id:clean.branch_id||null});
    return NextResponse.json(rows, { status: 201 });
  } catch (e) { return respondError(e); }
}

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const { resource } = await params; const { actor,definition, gymId } = await scope(resource, request, true);
    if (actor.memberId) throw new ApiError(403,'Member accounts cannot edit these records.');
    if (definition.immutable) throw new ApiError(405, 'This ledger is append-only.');
    const id = request.nextUrl.searchParams.get('id'); if (!id) throw new ApiError(400, 'Record id is required.');
    const body = await request.json(); if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'A JSON object is required.');
    for (const key of ['id','gym_id','created_at','deleted_at']) delete body[key];
    if(branchScoped.has(resource)&&body.branch_id){if(actor.branchId)body.branch_id=actor.branchId;else{const valid=await dbRequest<Array<{id:string}>>(`branches?id=eq.${encodeURIComponent(body.branch_id)}&gym_id=eq.${gymId}&select=id&limit=1`);if(!valid[0])throw new ApiError(400,'Branch does not belong to this gym.');}}
    if(['members','memberships','membership_plans','branches','support_tickets'].includes(resource))body.updated_at = new Date().toISOString();
    let filter=`id=eq.${encodeURIComponent(id)}&gym_id=eq.${encodeURIComponent(gymId!)}`;if(actor.branchId&&branchScoped.has(resource))filter+=`&branch_id=eq.${encodeURIComponent(actor.branchId)}`;
    const rows = await dbRequest(`${definition.table}?${filter}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(body) });
    await writeAudit(actor,`${resource}.updated`,definition.table,id);
    return NextResponse.json(rows);
  } catch (e) { return respondError(e); }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  try {
    const { resource } = await params; const { actor,definition, gymId } = await scope(resource, request, true);
    if (actor.memberId) throw new ApiError(403,'Member accounts cannot delete records.');
    if (definition.immutable) throw new ApiError(405, 'This ledger is append-only.');
    const id = request.nextUrl.searchParams.get('id'); if (!id) throw new ApiError(400, 'Record id is required.');
    const table = definition.table; const archive:Record<string,Record<string,unknown>>={members:{deleted_at:new Date().toISOString(),updated_at:new Date().toISOString()},memberships:{status:'cancelled'},membership_plans:{active:false},products:{active:false},branches:{is_active:false},classes:{active:false},equipment:{condition:'out_of_service'}};const softDelete=Boolean(archive[resource]);
    let filter=`id=eq.${encodeURIComponent(id)}&gym_id=eq.${encodeURIComponent(gymId!)}`;if(actor.branchId&&branchScoped.has(resource))filter+=`&branch_id=eq.${encodeURIComponent(actor.branchId)}`;
    const rows = softDelete
      ? await dbRequest(`${table}?${filter}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(archive[resource]) })
      : await dbRequest(`${table}?${filter}`, { method: 'DELETE', headers: { Prefer: 'return=representation' } });
    await writeAudit(actor,`${resource}.deleted`,table,id,{soft:softDelete});
    return NextResponse.json({ deleted: true, rows });
  } catch (e) { return respondError(e); }
}
