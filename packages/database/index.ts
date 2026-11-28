import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as typeof globalThis & { docuflowPrisma?: PrismaClient };

export const prisma = globalForPrisma.docuflowPrisma ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.docuflowPrisma = prisma;
}

export { PrismaClient };
