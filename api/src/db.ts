// Prisma client singleton.
import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient({
  // The default limit is 5 s. The DB can be ~0.4 s away per statement, so a longer transaction would fail half-way (P2028).
  transactionOptions: { maxWait: 10_000, timeout: 20_000 },
});

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

export type Tx = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'>;
