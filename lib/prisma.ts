import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { gymosPrisma?: PrismaClient };
export const prisma = globalForPrisma.gymosPrisma ?? new PrismaClient({ log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'] });
if (process.env.NODE_ENV !== 'production') globalForPrisma.gymosPrisma = prisma;
