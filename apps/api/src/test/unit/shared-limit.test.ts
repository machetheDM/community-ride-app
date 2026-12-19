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

describe("signInAddressLimit", () => {
  it("allows ten a minute from one address and refuses the eleventh, with a retry time", async () => {
    for (let i = 0; i < shared.SIGN_IN_PER_ADDRESS_PER_MINUTE; i++) await shared.signInAddressLimit("198.51.100.9");

    await expect(shared.signInAddressLimit("198.51.100.9")).rejects.toThrow(/Retry after \d+s/);
    await expect(shared.signInAddressLimit("198.51.100.10")).resolves.toBeUndefined();
  });
});
