/**
 * Removes an admin's authenticator app, for an admin who has lost both the phone and the
 * recovery codes (docs/deploy.md step 8b, ADR 0023). Their next sign-in sets up a new one.
 *
 * Runs like the first admin: on Cloud Run as the migration job's image with this script instead of
 * the migrations. Only the project's owner and the deploy account may start that job.
 *
 *   ADMIN_PHONE_LAST4   the last four digits of the admin's number
 *
 * Reads DATABASE_URL from the environment only, never from the root `.env`
 * (which points at a real database; AGENTS.md).
 */
import { resetAuthenticator } from "../src/admin-authenticator";
import { createPrismaClient } from "../src/index";

const log = (severity: "INFO" | "ERROR", message: string, fields: Record<string, unknown> = {}) =>
  console[severity === "ERROR" ? "error" : "log"](
    JSON.stringify({ severity, message: `[reset-admin-authenticator] ${message}`, ...fields })
  );

async function main(): Promise<number> {
  const { DATABASE_URL, ADMIN_PHONE_LAST4 } = process.env;
  if (!DATABASE_URL || !ADMIN_PHONE_LAST4) {
    log("ERROR", "DATABASE_URL and ADMIN_PHONE_LAST4 must both be set");
    return 1;
  }
  const prisma = createPrismaClient();
  try {
    const result = await resetAuthenticator(prisma, ADMIN_PHONE_LAST4);
    if (!result.ok) {
      log("ERROR", `refused: ${result.error}`);
      return 1;
    }
    log("INFO", "done");
    return 0;
  } catch (error) {
    // The type and code only: a database error's message can quote the row.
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
