import { describe, it, expect, beforeAll, beforeEach, jest } from "@jest/globals";
import { RateLimitError } from "@/lib/errors";
import { __resetRateLimitStore } from "@/lib/rate-limit";
import { sharedFakeDb as db } from "./fakes/fake-db";

/**
 * `chargeMaps` and the shared limits (threat model RD-13), against the in-memory
 * database. The counter's SQL is tested against Postgres in
 * `src/test/integration/shared-limits.int.test.ts`; this file tests the logic
 * around it. `jest.doMock` before a dynamic import, as in auth-routes.test.ts.
 */

let shared: typeof import("@/lib/shared-limit");

beforeAll(async () => {
  jest.doMock("@/lib/prisma", () => ({ prisma: db }));
  shared = await import("@/lib/shared-limit");
});

beforeEach(() => {
  db.reset();
  __resetRateLimitStore();
});

describe("chargeMaps", () => {
  it("refuses an account past 20 billed calls a minute, and not another account", async () => {
    for (let i = 0; i < 20; i++) await shared.chargeMaps("user_minute");

    await expect(shared.chargeMaps("user_minute")).rejects.toThrow(RateLimitError);
    await expect(shared.chargeMaps("user_other")).resolves.toBeUndefined();
  });

  it("counts several calls at once, as a booking that geocodes both ends does", async () => {
    await shared.chargeMaps("user_batch", 18);

    await expect(shared.chargeMaps("user_batch", 3)).rejects.toThrow(RateLimitError);
  });

  it("caps an account's day in the shared counter even when each instance forgets", async () => {
    // Ten fresh "instances" (the in-memory minute limit cleared each time) at the
    // full minute allowance reach the daily cap; the database remembers all of it.
    for (let instance = 0; instance < shared.MAPS_CALLS_PER_DAY / 20; instance++) {
      __resetRateLimitStore();
      for (let i = 0; i < 20; i++) await shared.chargeMaps("user_day");
    }
    __resetRateLimitStore();

    await expect(shared.chargeMaps("user_day")).rejects.toThrow(RateLimitError);
    await expect(shared.chargeMaps("user_fresh")).resolves.toBeUndefined();
  });

  it("counts the day under its own scope, so it never mixes with the sign-in limit", async () => {
    await shared.chargeMaps("same-key", 5);
    await shared.signInAddressLimit("same-key");

    expect(db.state.rateCounters.get("maps.day\u0000same-key")?.count).toBe(5);
    expect(db.state.rateCounters.get("auth.address\u0000same-key")?.count).toBe(1);
  });
});

describe("one account's share of the project's day (RD-13)", () => {
  // Set by hand on the Google project on 23 December 2026 (docs/maps-platform-cost-estimate.md).
  const PROJECT = { routes: 160, travelTimes: 160, suggestions: 300, places: 300, geocodes: 300 };

  it("is at most a quarter of every project limit, because a day here can straddle two of Google's", () => {
    expect(shared.MAPS_CALLS_PER_DAY * 4).toBeLessThanOrEqual(Math.min(PROJECT.routes, PROJECT.travelTimes, PROJECT.geocodes));
    expect(shared.MAPS_SUGGESTIONS_PER_DAY * 4).toBeLessThanOrEqual(PROJECT.suggestions);
    expect(shared.MAPS_PLACES_PER_DAY * 4).toBeLessThanOrEqual(PROJECT.places);
  });

  it("leaves travel times over even when a driver spends both of their counts twice", () => {
    expect((shared.MAPS_CALLS_PER_DAY + shared.MAPS_ARRIVAL_CHECKS_PER_DAY) * 2).toBeLessThan(PROJECT.travelTimes);
  });

  it("counts suggestions, places and arrival checks each on their own", async () => {
    await shared.chargeSuggestion("user_kinds");
    await shared.chargePlace("user_kinds");
    await shared.chargePlace("user_kinds");
    await shared.mayCheckArrival("user_kinds");

    const count = (scope: string) => db.state.rateCounters.get(`${scope}\u0000user_kinds`)?.count;
    expect([count("maps.suggest"), count("maps.place"), count("maps.arrival"), count("maps.day")]).toEqual([1, 2, 1, undefined]);
  });

  it("tells the person which limit it was and when to come back, in hours", async () => {
    for (let i = 0; i < shared.MAPS_PLACES_PER_DAY; i++) await shared.chargePlace("user_words");

    await expect(shared.chargePlace("user_words")).rejects.toThrow(
      "You have reached today's limit for address searches. Try again in about 24 hours."
    );
  });

  it("answers no to an arrival check past the day's count, and does not throw", async () => {
    for (let i = 0; i < shared.MAPS_ARRIVAL_CHECKS_PER_DAY; i++) expect(await shared.mayCheckArrival("driver_busy")).toBe(true);

    expect(await shared.mayCheckArrival("driver_busy")).toBe(false);
    expect(await shared.mayCheckArrival("driver_other")).toBe(true);
  });
});

describe("dailyLimitFromEnv", () => {
  it("reads a whole number, 0 included", () => {
    expect(shared.dailyLimitFromEnv("X", 40, { X: " 120 " })).toBe(120);
    expect(shared.dailyLimitFromEnv("X", 40, { X: "0" })).toBe(0);
  });

  it("falls back to the default, never to no limit, when unset or unreadable", () => {
    for (const X of [undefined, "", "-1", "1.5", "lots", "Infinity", "99999999"]) {
      expect(shared.dailyLimitFromEnv("X", 40, { X })).toBe(40);
    }
  });
});

describe("signInAddressLimit", () => {
  it("allows ten a minute from one address and refuses the eleventh, with a retry time", async () => {
    for (let i = 0; i < shared.SIGN_IN_PER_ADDRESS_PER_MINUTE; i++) await shared.signInAddressLimit("198.51.100.9");

    await expect(shared.signInAddressLimit("198.51.100.9")).rejects.toThrow(/Retry after \d+s/);
    await expect(shared.signInAddressLimit("198.51.100.10")).resolves.toBeUndefined();
  });
});
