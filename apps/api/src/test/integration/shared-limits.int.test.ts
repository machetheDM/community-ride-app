import { afterAll, beforeEach, describe, expect, it } from "@jest/globals";
import { randomBytes, randomInt } from "node:crypto";
import { NextRequest } from "next/server";
import { countHits } from "@ride/db/rate-counter";
import { POST as suggest, PUT as resolvePlace } from "@/app/api/maps/autocomplete/route";
import { POST as geocode } from "@/app/api/maps/geocode/route";
import { POST as quoteRide } from "@/app/api/rides/quote/route";
import { POST as requestOtp } from "@/app/api/auth/request-otp/route";
import { POST as verifyOtp } from "@/app/api/auth/verify-otp/route";
import { __resetRateLimitStore } from "@/lib/rate-limit";
import { MAPS_CALLS_PER_DAY, MAPS_PLACES_PER_DAY, MAPS_SUGGESTIONS_PER_DAY, SIGN_IN_PER_ADDRESS_PER_MINUTE } from "@/lib/shared-limit";
import { call, createUser, prisma, request, type TestUser } from "./helpers";

/**
 * Limits that hold across API instances (threat model RD-13, docs/architecture/gaps.md
 * items 6 and 7), against Postgres, where the upsert, its row lock and `now()` are real.
 *
 * A second instance is simulated by clearing the in-memory limiters
 * (`__resetRateLimitStore`): that is all a new Cloud Run instance would know. Before
 * 19 December 2026 the daily Maps cap and the sign-in address limit lived only in
 * memory, so a fresh instance started from nothing; that follows from the old code,
 * and these tests were not run against it.
 *
 * The route handlers run as `ride_api` (setup-env.ts), so these also prove the
 * migration's grants are enough. The suite has no Maps key: a call past the limits
 * answers 503 and nothing is billed.
 */

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(() => __resetRateLimitStore());

/** A fresh documentation address (RFC 3849) per test, so tests never share a counter. */
const freshAddress = () => {
  const [a, b] = [randomBytes(2).toString("hex"), randomBytes(2).toString("hex")];
  return `2001:db8::${a}:${b}`;
};

function from(address: string, req: NextRequest): NextRequest {
  const headers = new Headers(req.headers);
  headers.set("x-forwarded-for", address);
  return new NextRequest(req, { headers });
}

describe("countHits (@ride/db/rate-counter)", () => {
  const key = () => `it-${randomBytes(8).toString("hex")}`;

  it("adds to the current window and reports when it ends", async () => {
    const k = key();
    const first = await countHits(prisma, { scope: "it.window", key: k, windowMs: 60_000 });
    const second = await countHits(prisma, { scope: "it.window", key: k, windowMs: 60_000, hits: 3 });

    expect(first.count).toBe(1);
    expect(second.count).toBe(4);
    expect(second.resetAt.getTime()).toBe(first.resetAt.getTime());
    expect(first.resetAt.getTime() - Date.now()).toBeGreaterThan(50_000);
    expect(first.resetAt.getTime() - Date.now()).toBeLessThanOrEqual(61_000);
  });

  it("starts a new window once the old one has ended", async () => {
    const k = key();
    await prisma.rateCounter.create({ data: { scope: "it.window", key: k, count: 99, resetAt: new Date(Date.now() - 1000) } });

    const after = await countHits(prisma, { scope: "it.window", key: k, windowMs: 60_000 });

    expect(after.count).toBe(1);
    expect(after.resetAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("loses no hit when many instances count the same key at once", async () => {
    const k = key();
    const counts = await Promise.all(
      Array.from({ length: 40 }, () => countHits(prisma, { scope: "it.race", key: k, windowMs: 60_000 }).then((r) => r.count))
    );

    expect([...counts].sort((a, b) => a - b)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
  });
});

describe("item 6: the Maps daily cap holds across instances", () => {
  it("answers 429 to the cap-plus-one call, made on a new instance", async () => {
    const user = await createUser();
    // The day so far: one short of the cap, counted by other instances.
    await countHits(prisma, { scope: "maps.day", key: user.userId, windowMs: 24 * 60 * 60_000, hits: MAPS_CALLS_PER_DAY - 1 });
    const geocodeOnce = () => call(geocode, request("POST", "/api/maps/geocode", { user, body: { address: "1 Main Road, Testville" } }));

    // The cap-th call passes the limits (and meets the missing Maps key).
    expect((await geocodeOnce()).status).toBe(503);
    __resetRateLimitStore();
    // The cap-plus-one, on an instance that has counted nothing itself.
    expect((await geocodeOnce()).status).toBe(429);
  });

  it("keeps another account's day separate", async () => {
    const spent = await createUser();
    const other = await createUser();
    await countHits(prisma, { scope: "maps.day", key: spent.userId, windowMs: 24 * 60 * 60_000, hits: MAPS_CALLS_PER_DAY });

    const res = await call(geocode, request("POST", "/api/maps/geocode", { user: other, body: { address: "1 Main Road, Testville" } }));

    expect(res.status).toBe(503);
  });
});

describe("RD-13: one account cannot spend the project's day", () => {
  const DAY = 24 * 60 * 60_000;
  const spend = (scope: string, user: TestUser, hits: number) => countHits(prisma, { scope, key: user.userId, windowMs: DAY, hits });
  const sessionToken = "it-session-token";
  const routes = {
    quote: (user: TestUser) =>
      call(quoteRide, request("POST", "/api/rides/quote", { user, body: { origin: { lat: -26.2, lng: 28 }, destination: { lat: -26.3, lng: 28.1 } } })),
    suggest: (user: TestUser) => call(suggest, request("POST", "/api/maps/autocomplete", { user, body: { input: "Main Road", sessionToken } })),
    place: (user: TestUser) => call(resolvePlace, request("PUT", "/api/maps/autocomplete", { user, body: { placeId: "it-place", sessionToken } })),
  };

  // Three left in the day and ten requests at the same moment: exactly three pass.
  it.each([
    ["quotes", "maps.day", MAPS_CALLS_PER_DAY, routes.quote],
    ["suggestions", "maps.suggest", MAPS_SUGGESTIONS_PER_DAY, routes.suggest],
    ["place lookups", "maps.place", MAPS_PLACES_PER_DAY, routes.place],
  ] as const)("lets through only what is left when %s arrive together", async (_name, scope, limit, send) => {
    const user = await createUser();
    await spend(scope, user, limit - 3);

    const answers = await Promise.all(Array.from({ length: 10 }, () => send(user)));

    expect(answers.filter((a) => a.status === 503)).toHaveLength(3);
    expect(answers.filter((a) => a.status === 429)).toHaveLength(7);
  });

  it("holds suggestions on a new instance, says why, and leaves other accounts and booking alone", async () => {
    const user = await createUser();
    const other = await createUser();
    await spend("maps.suggest", user, MAPS_SUGGESTIONS_PER_DAY);
    __resetRateLimitStore();

    const refused = await routes.suggest(user);

    expect(refused.status).toBe(429);
    expect(refused.body.error).toMatch(/^You have reached today's limit for address searches\. Try again in about 24 hours\.$/);
    expect((await routes.suggest(other)).status).toBe(503);
    // An address already chosen can still be priced.
    expect((await routes.quote(user)).status).toBe(503);
  });
});

describe("item 7: the sign-in address limit holds across instances", () => {
  // The sign-in routes accept South African mobile numbers only (`normaliseSaMobile`),
  // which `fakePhone()`'s unallocated +27 00 range is not. Each call its own number,
  // so the per-phone limits never answer before the address limit.
  const mobile = () => `+2782${String(randomInt(0, 10_000_000)).padStart(7, "0")}`;
  const send = (address: string) =>
    call(requestOtp, from(address, request("POST", "/api/auth/request-otp", { body: { phone: mobile() } })));
  const guess = (address: string) =>
    call(verifyOtp, from(address, request("POST", "/api/auth/verify-otp", { body: { phone: mobile(), code: "000000" } })));

  it("refuses the eleventh request in a minute from one address, spread over two instances", async () => {
    const address = freshAddress();

    const statuses: number[] = [];
    for (let i = 0; i < SIGN_IN_PER_ADDRESS_PER_MINUTE; i++) {
      // Alternate instances: each one alone has seen at most five.
      if (i % 2 === 0) __resetRateLimitStore();
      statuses.push((await send(address)).status);
    }
    __resetRateLimitStore();
    const eleventh = await send(address);

    expect(statuses.every((s) => s === 200)).toBe(true);
    expect(eleventh.status).toBe(429);
  });

  it("counts request-otp and verify-otp together, as the proxy does", async () => {
    const address = freshAddress();
    for (let i = 0; i < SIGN_IN_PER_ADDRESS_PER_MINUTE / 2; i++) expect((await send(address)).status).toBe(200);
    __resetRateLimitStore();
    for (let i = 0; i < SIGN_IN_PER_ADDRESS_PER_MINUTE / 2; i++) expect((await guess(address)).status).toBe(401);
    __resetRateLimitStore();

    expect((await guess(address)).status).toBe(429);
  });

  it("does not hold back another address", async () => {
    const busy = freshAddress();
    for (let i = 0; i <= SIGN_IN_PER_ADDRESS_PER_MINUTE; i++) await send(busy);

    expect((await send(freshAddress())).status).toBe(200);
  });
});
