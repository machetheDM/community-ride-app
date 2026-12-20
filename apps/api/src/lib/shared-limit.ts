import { countHits } from "@ride/db/rate-counter";
import { prisma } from "@/lib/prisma";
import { RateLimitError } from "./errors";
import { mapsLimiter } from "./rate-limit";

/**
 * Limits that hold across every API instance (threat model RD-13,
 * docs/architecture/gaps.md items 6 and 7).
 *
 * The limiters in `rate-limit.ts` count in memory, per instance. They stay as the
 * first, free filter. The limits below count in Postgres (`@ride/db/rate-counter`),
 * so N instances give a caller one allowance, not N, and a restart forgets nothing.
 * A separate module from `rate-limit.ts` on purpose: the proxy imports that one,
 * and the proxy must not open a database connection for every request.
 */

export interface SharedLimitOptions {
  scope: string;
  windowMs: number;
  maxRequests: number;
}

/** Counts `hits` against `key`; throws RateLimitError (429) once the window's count passes the limit. */
export type SharedLimit = (key: string, hits?: number) => Promise<void>;

export function sharedLimit({ scope, windowMs, maxRequests }: SharedLimitOptions): SharedLimit {
  return async (key, hits = 1) => {
    const { count, resetAt } = await countHits(prisma, { scope, key, windowMs, hits });
    if (count > maxRequests) {
      const retryAfter = Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000));
      throw new RateLimitError(`Too many requests. Retry after ${retryAfter}s.`);
    }
  };
}

/**
 * Billed Maps calls an account may cause in a day: geocodes, routes and ETAs,
 * whether through `/api/maps/*`, a quote or a booking.
 *
 * A customer who quotes and books a few trips uses a handful; a driver who opens
 * a route for each of twenty trips uses about forty. 200 covers both with room,
 * and caps one account at about $1 a day at Google's $5 per 1,000. The hard
 * ceiling on the whole bill is the API quota on the server key (gaps.md item 32).
 */
export const MAPS_CALLS_PER_DAY = 200;
export const mapsDailyLimit = sharedLimit({ scope: "maps.day", windowMs: 24 * 60 * 60_000, maxRequests: MAPS_CALLS_PER_DAY });

/**
 * Counts `calls` billed Maps calls against an account before they are made: the
 * per-minute burst limit in memory, then the daily cap in Postgres. Throws
 * RateLimitError (429) over either, so a refused request spends nothing at Google.
 */
export async function chargeMaps(userId: string, calls = 1): Promise<void> {
  for (let i = 0; i < calls; i++) mapsLimiter.hit(userId);
  await mapsDailyLimit(userId, calls);
}

/**
 * Sign-in requests per client address, a minute: the same ten as the proxy's
 * `authLimiter`, counted for the whole service. The proxy's copy still sheds a
 * burst on one instance before it reaches the database; this one stops a caller
 * whose requests are spread over many instances. Shared by request-otp and
 * verify-otp, as the proxy's is.
 *
 * The key is the trusted client address (`client-ip.ts`). The row lives until its
 * minute ends and the next nightly prune deletes it (`@ride/db/prune`).
 */
export const SIGN_IN_PER_ADDRESS_PER_MINUTE = 10;
export const signInAddressLimit = sharedLimit({
  scope: "auth.address",
  windowMs: 60_000,
  maxRequests: SIGN_IN_PER_ADDRESS_PER_MINUTE,
});
