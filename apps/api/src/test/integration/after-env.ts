import { afterAll } from "@jest/globals";
import { prisma as apiPrisma } from "@/lib/prisma";

/**
 * Each test file closes the fixtures' client itself (helpers.ts). This closes
 * the other one, the route handlers' client signed in as `ride_api`, so no pool
 * outlives its file.
 */
afterAll(async () => {
  await apiPrisma.$disconnect();
});
