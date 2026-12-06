/**
 * The pruning job's entry point (infra/gcp/prune.tf). Runs once and exits:
 * 0 when the run and its audit row committed, 1 otherwise, so Cloud Run marks a
 * failed night as failed.
 *
 *   DATABASE_URL=... npx tsx scripts/prune.ts
 *
 * Reads DATABASE_URL from the environment only, never from the root `.env`
 * (which points at a real database; AGENTS.md).
 */
import { prisma } from "../src/index";
import { pruneExpired } from "../src/prune";

async function main(): Promise<number> {
  if (!process.env.DATABASE_URL) {
    console.error(JSON.stringify({ severity: "ERROR", message: "[prune] DATABASE_URL is not set" }));
    return 1;
  }
  try {
    const result = await pruneExpired(prisma);
    // One JSON line: Cloud Logging reads `severity` and keeps the rest as fields.
    console.log(JSON.stringify({ severity: "INFO", message: "[prune] done", ...result }));
    return 0;
  } catch (error) {
    console.error(
      JSON.stringify({
        severity: "ERROR",
        message: "[prune] failed",
        error: error instanceof Error ? error.message : String(error),
      })
    );
    return 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().then((code) => {
  process.exitCode = code;
});
