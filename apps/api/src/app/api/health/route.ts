import { NextResponse } from "next/server";

/**
 * Liveness: the process is up and answering. Cloud Run's liveness probe and the
 * container's HEALTHCHECK call it.
 *
 * It used to query the database on every call and say `db: "connected"` or
 * `"disconnected"`, so anyone could learn whether the database was reachable and
 * make it run a query per request (threat model IN-11). It touches nothing now.
 * A liveness probe that checked the database would also be wrong for Cloud Run:
 * a database outage would restart every instance, which mends nothing.
 *
 * Readiness, with the database, is `/api/health/ready`.
 */
export function GET() {
  return NextResponse.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
