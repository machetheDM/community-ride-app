/**
 * Makes the first admin of a new database, once (docs/deploy.md step 8a).
 *
 * Runs on Cloud Run as the migration job's image with this script instead of the
 * migrations, so it needs no new job, secret or permission. The number and name
 * come from the environment of that one run, never from the repository, and
 * only the masked number is logged:
 *
 *   FIRST_ADMIN_PHONE   a South African mobile number
 *   FIRST_ADMIN_NAME    the name the portal shows
 *
 * Reads DATABASE_URL from the environment only, never from the root `.env`
 * (which points at a real database; AGENTS.md).
 */
import { setFirstAdmin } from "../src/first-admin";
import { createPrismaClient } from "../src/index";

const log = (severity: "INFO" | "ERROR", message: string, fields: Record<string, unknown> = {}) =>
  console[severity === "ERROR" ? "error" : "log"](JSON.stringify({ severity, message: `[first-admin] ${message}`, ...fields }));

async function main(): Promise<number> {
  const { DATABASE_URL, FIRST_ADMIN_PHONE, FIRST_ADMIN_NAME } = process.env;
  if (!DATABASE_URL || !FIRST_ADMIN_PHONE || !FIRST_ADMIN_NAME) {
    log("ERROR", "DATABASE_URL, FIRST_ADMIN_PHONE and FIRST_ADMIN_NAME must all be set");
    return 1;
  }
  const prisma = createPrismaClient();
  try {
    const result = await setFirstAdmin(prisma, { phone: FIRST_ADMIN_PHONE, name: FIRST_ADMIN_NAME });
    if (!result.ok) {
      log("ERROR", `refused: ${result.error}`);
      return 1;
    }
    log("INFO", "done", { outcome: result.outcome, phone: result.phone });
    return 0;
  } catch (error) {
    // The type and code only: a database error's message can quote the row, number included.
    const e = error as { name?: string; code?: string };
    log("ERROR", "failed", { error: e.name ?? "Error", code: e.code ?? null });
    return 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().then((code) => {
  process.exitCode = code;
});
