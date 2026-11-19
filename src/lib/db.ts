import { PrismaClient } from '@prisma/client'

const globalForPrisma = global as unknown as { prisma: PrismaClient }

export const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    transactionOptions: { isolationLevel: 'Serializable', timeout: 20000 },
  })

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma
