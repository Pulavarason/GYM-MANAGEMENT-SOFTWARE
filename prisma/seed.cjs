const { PrismaClient } = require('@prisma/client');
const argon2 = require('argon2');
const { randomUUID } = require('node:crypto');
const db = new PrismaClient();
async function main() {
  if (process.env.NODE_ENV === 'production' || process.env.ALLOW_DEMO_SEED !== 'true') throw new Error('Seed is development-only. Set ALLOW_DEMO_SEED=true outside production.');
  const email = (process.env.DEMO_OWNER_EMAIL || 'owner@example.test').toLowerCase();
  const password = process.env.DEMO_OWNER_PASSWORD;
  if (!password || password.length < 12) throw new Error('Set DEMO_OWNER_PASSWORD (minimum 12 characters).');
  const userId = randomUUID(), gymId = randomUUID(), branchId = randomUUID(), roleId = randomUUID();
  const hash = await argon2.hash(password, { type: argon2.argon2id });
  await db.$transaction(async tx => {
    const existing = await tx.users.findUnique({ where: { email } });
    if (existing) throw new Error('Seed email already exists; refusing to overwrite an existing account.');
    await tx.users.create({ data: { id:userId,email,full_name:'GymOS Development Owner',password_hash:hash } });
    await tx.gyms.create({ data: { id:gymId,name:'Development Gym',slug:`development-${gymId.slice(0,8)}`,owner_name:'GymOS Development Owner',email,phone:'+10000000000',status:'trial' } });
    await tx.branches.create({ data: { id:branchId,gym_id:gymId,name:'Main Branch',code:'MAIN' } });
    await tx.roles.create({ data: { id:roleId,gym_id:gymId,name:'Owner',is_system:true } });
    await tx.gymUsers.create({ data: { gym_id:gymId,user_id:userId,branch_id:branchId,status:'active' } });
    await tx.userRoles.create({ data: { gym_id:gymId,user_id:userId,role_id:roleId } });
    await tx.gymSettings.create({ data: { gym_id:gymId,branding:{name:'Development Gym'},preferences:{currency:'INR'} } });
  });
  console.log(`Created development owner ${email} for gym ${gymId}`);
  const adminEmail=process.env.DEMO_PLATFORM_ADMIN_EMAIL;
  const adminPassword=process.env.DEMO_PLATFORM_ADMIN_PASSWORD;
  if(adminEmail||adminPassword){
    if(!adminEmail||!adminPassword||adminPassword.length<12)throw new Error('Set both DEMO_PLATFORM_ADMIN_EMAIL and a 12+ character DEMO_PLATFORM_ADMIN_PASSWORD.');
    const normalized=adminEmail.toLowerCase();
    if(await db.users.findUnique({where:{email:normalized}}))throw new Error('Development platform admin email already exists.');
    const adminId=randomUUID();
    await db.$transaction(async tx=>{await tx.users.create({data:{id:adminId,email:normalized,full_name:'GymOS Development Platform Admin',password_hash:await argon2.hash(adminPassword,{type:argon2.argon2id})}});await tx.platformAdmins.create({data:{user_id:adminId,role:'super_admin'}});});
    console.log(`Created development platform admin ${normalized}`);
  }
}
main().finally(() => db.$disconnect());
