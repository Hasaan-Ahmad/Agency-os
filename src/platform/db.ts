// Prisma 7 client with the official PostgreSQL driver adapter (one per process).
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

export type Db = PrismaClient;

function createClient(): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.DB_POOL_MAX ?? 10),
    // pg has no connection timeout by default; set one explicitly.
    connectionTimeoutMillis: 5_000,
  });
  return new PrismaClient({ adapter });
}

const globalForPrisma = globalThis as unknown as { __agencyOsPrisma?: PrismaClient };

export const prisma: PrismaClient = globalForPrisma.__agencyOsPrisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.__agencyOsPrisma = prisma;
}

/** Interactive-transaction client type. */
export type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];
