import { PrismaPg } from "@prisma/adapter-pg";
import type { PoolConfig } from "pg";
import { PrismaClient } from "./generated/prisma/index";
import { poolConfigFromEnv } from "./connection";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * A client for this environment's database. TLS verification and IAM sign-in
 * are decided in one place, `poolConfigFromEnv` (ADR 0012). Tests pass their own
 * settings to open a second client as a different role.
 */
export function createPrismaClient(poolConfig: PoolConfig = poolConfigFromEnv(process.env)) {
  const adapter = new PrismaPg(poolConfig);
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export * from "./generated/prisma/index";
export * from "./audit";
