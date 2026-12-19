import type { PrismaClient } from "./generated/prisma/index";

/**
 * Fixed-window counters in Postgres (`@ride/db/rate-counter`; threat model RD-13,
 * docs/architecture/gaps.md items 6 and 7).
 *
 * The API's in-memory limiters (`apps/api/src/lib/rate-limit.ts`) count per
 * instance: behind N Cloud Run instances a caller gets N allowances, and a
 * restart forgets them. A limit that must hold for the whole service counts here
 * instead, where every instance sees the same number.
 *
 * One statement per hit: an upsert that starts a new window when the old one has
 * ended and adds to it otherwise. Postgres takes the row lock for the conflict, so
 * two instances counting the same key at once are serialised and neither count is
 * lost. Refused hits are counted too, as the in-memory limiters count them: a caller
 * who keeps trying past the limit stays refused until the window ends.
 *
 * Time is the database's (`now()`), not the instance's, so instances whose clocks
 * differ still agree on when a window ends.
 */

export interface CountHitsInput {
  /** Which limit, such as "maps.day". Keys of different limits never mix. */
  scope: string;
  /** Who is counted: an account id or a client address. */
  key: string;
  windowMs: number;
  /** How many hits to add at once. Defaults to 1. */
  hits?: number;
}

export interface CountHitsResult {
  /** Hits in the current window, this call's included. */
  count: number;
  /** When the current window ends. */
  resetAt: Date;
}

type Db = Pick<PrismaClient, "$queryRaw">;

export async function countHits(db: Db, input: CountHitsInput): Promise<CountHitsResult> {
  const hits = input.hits ?? 1;
  if (!Number.isInteger(hits) || hits < 1) throw new Error("hits must be a positive integer");
  if (!Number.isInteger(input.windowMs) || input.windowMs < 1) throw new Error("windowMs must be a positive integer");
  if (!input.scope || !input.key) throw new Error("scope and key are required");

  const rows = await db.$queryRaw<Array<{ count: number; resetAt: Date }>>`
    INSERT INTO "ride"."RateCounter" AS c ("scope", "key", "count", "resetAt")
    VALUES (${input.scope}, ${input.key}, ${hits}::integer,
            now() + ${input.windowMs}::integer * interval '1 millisecond')
    ON CONFLICT ("scope", "key") DO UPDATE SET
      "count"   = CASE WHEN c."resetAt" <= now() THEN EXCLUDED."count" ELSE c."count" + EXCLUDED."count" END,
      "resetAt" = CASE WHEN c."resetAt" <= now() THEN EXCLUDED."resetAt" ELSE c."resetAt" END
    RETURNING "count", "resetAt"`;

  const row = rows[0];
  if (!row) throw new Error("rate counter: the upsert returned no row");
  return { count: Number(row.count), resetAt: new Date(row.resetAt) };
}
