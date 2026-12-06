import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isReady } from "@/lib/readiness";

/**
 * Readiness: this instance can serve requests, database included. Cloud Run's
 * startup probe (`infra/gcp/cloudrun.tf`), the deploy workflow's smoke test
 * (`.github/workflows/deploy.yml`) and the uptime check (`infra/gcp/monitoring.tf`)
 * call it, so a revision that cannot reach the database never takes traffic.
 *
 * Public, because the smoke test and the uptime check call the service's public
 * URL. What it tells an outsider is only what any failing request would: ready
 * or not, with no dependency named. The check runs at most once every five
 * seconds per instance (`lib/readiness.ts`), and the proxy's per-address limit
 * applies as on every `/api` path (threat model IN-11).
 */
export async function GET() {
  const ready = await isReady(() => prisma.$queryRaw`SELECT 1`);
  return NextResponse.json(
    { status: ready ? "ok" : "unavailable" },
    { status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
