/**
 * Opens, repairs or closes the two accounts Google's app reviewers use (ADR 0022;
 * docs/store-release.md, "The reviewers' way in").
 *
 * Runs on Cloud Run as the migration job's image with this script instead of the
 * migrations, like scripts/first-admin.ts. The numbers come from the environment of that
 * one run and only masked ones are logged. They are nobody's phone, and the code that goes
 * with them is never given to this job:
 *
 *   REVIEW_NUMBERS   "099NNNNNN/099NNNNNN" (customer/driver), or "off"
 *
 * Reads DATABASE_URL from the environment only, never from the root `.env`
 * (which points at a real database; AGENTS.md).
 */
import { createPrismaClient } from "../src/index";
import { setReviewAccounts } from "../src/review-accounts";

const log = (severity: "INFO" | "ERROR", message: string, fields: Record<string, unknown> = {}) =>
  console[severity === "ERROR" ? "error" : "log"](JSON.stringify({ severity, message: `[review-accounts] ${message}`, ...fields }));

async function main(): Promise<number> {
  const { DATABASE_URL, REVIEW_NUMBERS } = process.env;
  if (!DATABASE_URL || !REVIEW_NUMBERS) {
    log("ERROR", "DATABASE_URL and REVIEW_NUMBERS must both be set");
    return 1;
  }
  const prisma = createPrismaClient();
  try {
    const result = await setReviewAccounts(prisma, REVIEW_NUMBERS);
    if (!result.ok) {
      log("ERROR", `refused: ${result.error}`);
      return 1;
    }
    log("INFO", "done", { open: result.open, closed: result.closed });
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
