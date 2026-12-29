import { countHits } from "@ride/db/rate-counter";
import { prisma } from "@/lib/prisma";
import { RateLimitError } from "./errors";
import { mapsStandinActive } from "./maps";
import { autocompleteLimiter, mapsLimiter } from "./rate-limit";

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
  /** What the person reads when refused; the default gives the seconds left. */
  refusal?: (retryAfterSeconds: number) => string;
}

/** Counts `hits` against `key`; throws RateLimitError (429) once the window's count passes the limit. */
export type SharedLimit = (key: string, hits?: number) => Promise<void>;

const inSeconds = (retryAfter: number) => `Too many requests. Retry after ${retryAfter}s.`;

export function sharedLimit({ scope, windowMs, maxRequests, refusal = inSeconds }: SharedLimitOptions): SharedLimit {
  return async (key, hits = 1) => {
    const { count, resetAt } = await countHits(prisma, { scope, key, windowMs, hits });
    if (count > maxRequests) {
      const retryAfter = Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000));
      throw new RateLimitError(refusal(retryAfter));
    }
  };
}

const DAY_MS = 24 * 60 * 60_000;

/**
 * A daily limit from the environment: a whole number, 0 or more (0 stops every
 * call). Unset or unreadable is the default, never "no limit".
 */
export function dailyLimitFromEnv(name: string, fallback: number, env: Record<string, string | undefined> = process.env): number {
  const raw = env[name]?.trim() ?? "";
  return /^\d{1,7}$/.test(raw) ? Number(raw) : fallback;
}

const tryAgain = (retryAfter: number) => {
  const hours = Math.ceil(retryAfter / 3600);
  return hours <= 1 ? "Try again in about an hour." : `Try again in about ${hours} hours.`;
};

/*
 * What one account may spend at Google in a day (threat model RD-13).
 *
 * The Google project has its own daily limits, shared by every customer
 * (docs/maps-platform-cost-estimate.md): 160 routes, 160 travel times, 300
 * suggestions, 300 place lookups and 300 geocodes. An account that reaches one of
 * those leaves everyone else with a 503 until the next day, so each limit here is
 * at most a quarter of the project's. A quarter, not a half, because an account's
 * 24 hours start at its first call and Google's day at midnight Pacific time: one
 * account can spend two allowances inside one of Google's days.
 *
 * Each is a setting, to rise with the project's limits. Keep the quarter.
 */

/**
 * Routes, travel times and geocodes, through `/api/maps/*`, a quote or a booking.
 *
 * Counted from the code, a customer's ride makes 4: the quote and the preview's
 * route (`ride/book.tsx`), the booking, and the ride screen's route. "Use my
 * current location" adds 1, and each change of an address or move of the pin adds
 * 1 to 3. So 40 is about eight rides, or five by somebody who keeps changing their
 * mind. A driver's ride makes 1 each time its screen opens: twenty rides opened
 * twice. Past it a driver still works; the map draws a straight line.
 *
 * One count for all three kinds, so 40 is also the most of any one of them.
 */
export const MAPS_CALLS_PER_DAY = dailyLimitFromEnv("MAPS_CALLS_PER_DAY", 40);
export const mapsDailyLimit = sharedLimit({
  scope: "maps.day",
  windowMs: DAY_MS,
  maxRequests: MAPS_CALLS_PER_DAY,
  refusal: (s) => `You have reached today's limit for prices and map lookups. ${tryAgain(s)}`,
});

/**
 * Address suggestions: one request for each pause in typing (`AddressAutocomplete`).
 * At the 12 requests Google bills for one address, 75 is six addresses, or three
 * rides with both ends typed; at six requests an address, six rides. The phone's
 * position and the pin on the map need none.
 */
export const MAPS_SUGGESTIONS_PER_DAY = dailyLimitFromEnv("MAPS_SUGGESTIONS_PER_DAY", 75);
const suggestionsDailyLimit = sharedLimit({
  scope: "maps.suggest",
  windowMs: DAY_MS,
  maxRequests: MAPS_SUGGESTIONS_PER_DAY,
  refusal: (s) => `You have reached today's limit for address searches. ${tryAgain(s)}`,
});

/** The position of a chosen suggestion: one for each address, so 30 is fifteen rides. */
export const MAPS_PLACES_PER_DAY = dailyLimitFromEnv("MAPS_PLACES_PER_DAY", 30);
const placesDailyLimit = sharedLimit({
  scope: "maps.place",
  windowMs: DAY_MS,
  maxRequests: MAPS_PLACES_PER_DAY,
  refusal: (s) => `You have reached today's limit for address searches. ${tryAgain(s)}`,
});

/**
 * "Your driver is arriving" travel times for one driver (`arrival.ts`), which no
 * person asks for, so they are counted apart from the driver's own calls. About two
 * a ride: 30 is about fifteen rides. With the driver's own 40 calls, all of them
 * travel times and spent twice over, that is 140 of the project's 160.
 */
export const MAPS_ARRIVAL_CHECKS_PER_DAY = dailyLimitFromEnv("MAPS_ARRIVAL_CHECKS_PER_DAY", 30);
const arrivalDailyLimit = sharedLimit({ scope: "maps.arrival", windowMs: DAY_MS, maxRequests: MAPS_ARRIVAL_CHECKS_PER_DAY });

/**
 * Counts `calls` billed Maps calls against an account before they are made: the
 * per-minute burst limit in memory, then the daily cap in Postgres. Throws
 * RateLimitError (429) over either, so a refused request spends nothing at Google.
 *
 * The development stand-in calls nobody, so its calls have no daily count: a day of
 * phone testing on one account would otherwise use it up. It is never active with a
 * Maps key or outside development (`mapsStandinActive`).
 */
export async function chargeMaps(userId: string, calls = 1): Promise<void> {
  for (let i = 0; i < calls; i++) mapsLimiter.hit(userId);
  if (!mapsStandinActive()) await mapsDailyLimit(userId, calls);
}

/** The same for one suggestion request. */
export async function chargeSuggestion(userId: string): Promise<void> {
  autocompleteLimiter.hit(userId);
  if (!mapsStandinActive()) await suggestionsDailyLimit(userId);
}

/** The same for the position of a chosen suggestion. */
export async function chargePlace(userId: string): Promise<void> {
  autocompleteLimiter.hit(userId);
  if (!mapsStandinActive()) await placesDailyLimit(userId);
}

/**
 * Whether this driver's arrival check may make one more billed lookup today. Says
 * no instead of throwing: a location update never fails for it.
 */
export async function mayCheckArrival(driverId: string): Promise<boolean> {
  if (mapsStandinActive()) return true;
  try {
    await arrivalDailyLimit(driverId);
    return true;
  } catch (error) {
    if (error instanceof RateLimitError) return false;
    throw error;
  }
}

/**
 * New profile photos for one account, a day (threat model PP-3). Each is up to 2 MB sent to us and
 * a write to storage; ten is more than anyone choosing a picture needs.
 */
export const PROFILE_PHOTOS_PER_DAY = 10;
export const profilePhotoLimit = sharedLimit({
  scope: "profile.photo",
  windowMs: DAY_MS,
  maxRequests: PROFILE_PHOTOS_PER_DAY,
  refusal: (s) => `You have changed your photo many times today. ${tryAgain(s)}`,
});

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
