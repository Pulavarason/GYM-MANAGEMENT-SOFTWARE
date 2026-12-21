import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ApiError, requireActor, requireGymActor, requirePermission, respondError } from '@/lib/server';

const starterPlans = [
  { name: '1 Month Gym Membership', duration_days: 30, price: 2000 },
  { name: '3 Month Gym Membership', duration_days: 90, price: 4999 },
  { name: '6 Month Gym Membership', duration_days: 180, price: 6999 },
  { name: 'Yearly Gym Membership', duration_days: 365, price: 9999 },
];

export async function POST() {
  try {
    const actor = await requireActor();
    if (!actor.gymId || actor.memberId) throw new ApiError(403, 'Gym staff access required.');
    await requireGymActor(actor.gymId);
    await requirePermission(actor, 'memberships.post');
    const result = await prisma.$transaction(async tx => {
      const created: string[] = [];
      for (const item of starterPlans) {
        const existing = await tx.membershipPlans.findFirst({ where: { gym_id: actor.gymId!, name: item.name } });
        if (!existing) {
          await tx.membershipPlans.create({ data: { gym_id: actor.gymId!, ...item, rules: { source: 'GymOS starter package' } } });
          created.push(item.name);
        }
      }
      return created;
    });
    return NextResponse.json({ created: result, message: result.length ? 'Starter packages added.' : 'Starter packages already exist.' });
  } catch (error) {
    return respondError(error);
  }
}
