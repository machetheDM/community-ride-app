/**
 * The "did you forget to order?" job's entry point (backlog R5,
 * packages/db/src/remind.ts). Runs once and exits: 0 when the run and its audit
 * row committed, or when the job is switched off; 1 otherwise.
 *
 *   $env:REMINDERS_ENABLED = "true"; $env:DATABASE_URL = "..."; npx tsx scripts/send-order-reminders.ts
 *
 * Off unless REMINDERS_ENABLED=true. Reads DATABASE_URL from the environment
 * only, never from the root `.env` (which points at a real database; AGENTS.md).
 * In a deployment it signs in as a member of ride_remind (migration
 * 9e_customer_intelligence); its Cloud Run job and schedule are PLANNED.
 */
import { prisma } from "@ride/db";
import { runOrderReminders } from "@ride/db/remind";
import { sendPushToUser } from "@ride/push-service";

function log(severity: "INFO" | "ERROR", message: string, fields: Record<string, unknown> = {}): void {
  const line = JSON.stringify({ severity, message, ...fields });
  if (severity === "ERROR") console.error(line);
  else console.log(line);
}

async function main(): Promise<number> {
  if (process.env.REMINDERS_ENABLED !== "true") {
    log("INFO", "[reminders] off: REMINDERS_ENABLED is not true");
    return 0;
  }
  if (!process.env.DATABASE_URL) {
    log("ERROR", "[reminders] DATABASE_URL is not set");
    return 1;
  }
  try {
    const result = await runOrderReminders(prisma, (token, title, body, data) => sendPushToUser(token, title, body, data));
    log("INFO", "[reminders] done", { ...result });
    return 0;
  } catch (error) {
    log("ERROR", "[reminders] failed", { error: error instanceof Error ? error.message : String(error) });
    return 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().then((code) => {
  process.exitCode = code;
});
