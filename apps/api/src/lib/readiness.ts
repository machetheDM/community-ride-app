/**
 * Whether this instance can serve: today, whether the database answers.
 *
 * Behind `/api/health/ready` (threat model IN-11), which Cloud Run's startup
 * probe, the deploy workflow's smoke test and the uptime check call. The public
 * liveness path, `/api/health`, never comes here.
 *
 * Two limits keep an outsider from turning the check into database load:
 *
 * - **One query per window per instance.** The answer is kept for `CACHE_MS`, and
 *   callers who arrive while a check is running share it. However many requests
 *   come in, the database sees at most one `SELECT 1` every five seconds from
 *   each instance.
 * - **A deadline.** A database that never answers is "not ready" after
 *   `TIMEOUT_MS`, inside the probe's three-second timeout, instead of a request
 *   held open.
 *
 * The answer names no dependency: ready or not, nothing about which part failed.
 */

export const CACHE_MS = 5_000;
export const TIMEOUT_MS = 2_000;

type Probe = () => Promise<unknown>;

let cached: { ready: boolean; at: number } | null = null;
let inFlight: Promise<boolean> | null = null;

async function runProbe(probe: Probe): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), TIMEOUT_MS);
  });
  try {
    return await Promise.race([probe().then(() => true, () => false), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

export async function isReady(probe: Probe, now: () => number = Date.now): Promise<boolean> {
  if (cached && now() - cached.at < CACHE_MS) return cached.ready;
  if (!inFlight) {
    inFlight = runProbe(probe).then((ready) => {
      cached = { ready, at: now() };
      inFlight = null;
      return ready;
    });
  }
  return inFlight;
}

/** Test-only hook, mirroring the other process-local stores. */
export function __resetReadiness(): void {
  cached = null;
  inFlight = null;
}
