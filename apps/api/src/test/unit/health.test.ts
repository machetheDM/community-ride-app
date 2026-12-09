import { describe, it, expect, beforeAll, beforeEach, jest } from "@jest/globals";

/**
 * The health checks (threat model IN-11). The database client is replaced, so
 * nothing here can reach a database; the stand-in counts the queries instead.
 * On the old route, which ran `SELECT 1` per call and answered
 * `db: "connected"`, the liveness tests fail.
 */

/**
 * `jest.doMock` before a dynamic import, not a hoisted `jest.mock`: under
 * next/jest's SWC transform a top-level `jest.mock` does not intercept
 * (auth-routes.test.ts), and the ready route would reach the real client.
 */
const mockQueryRaw = jest.fn<() => Promise<unknown>>();

type Route = () => Promise<Response> | Response;
let live: Route;
let ready: Route;
let readiness: typeof import("@/lib/readiness");

beforeAll(async () => {
  jest.doMock("@/lib/prisma", () => ({ prisma: { $queryRaw: () => mockQueryRaw() } }));
  live = (await import("@/app/api/health/route")).GET;
  ready = (await import("@/app/api/health/ready/route")).GET;
  readiness = await import("@/lib/readiness");
});

beforeEach(() => {
  mockQueryRaw.mockReset();
  mockQueryRaw.mockResolvedValue([{ "?column?": 1 }]);
  readiness.__resetReadiness();
});

describe("GET /api/health (liveness)", () => {
  it("answers ok without touching the database", async () => {
    const res = await live();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
    expect(mockQueryRaw).not.toHaveBeenCalled();
  });

  it("still answers ok when the database is down, and says nothing about it", async () => {
    mockQueryRaw.mockRejectedValue(new Error("connection refused"));

    const res = await live();
    const text = await res.text();

    expect(res.status).toBe(200);
    expect(text).not.toMatch(/db|database|connect/i);
  });
});

describe("GET /api/health/ready (readiness)", () => {
  it("answers ok when the database answers", async () => {
    const res = await ready();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("answers 503 when it does not, naming no dependency", async () => {
    mockQueryRaw.mockRejectedValue(new Error("connection refused"));

    const res = await ready();
    const text = await res.text();

    expect(res.status).toBe(503);
    expect(text).not.toMatch(/db|database|connect|refused/i);
  });

  it("runs one query for a burst of callers, however many arrive", async () => {
    const answers = await Promise.all(Array.from({ length: 100 }, () => ready()));

    expect(answers.every((r) => r.status === 200)).toBe(true);
    expect(mockQueryRaw).toHaveBeenCalledTimes(1);
  });
});

describe("isReady", () => {
  it("keeps its answer for CACHE_MS, then asks again", async () => {
    let clock = 1_000_000;
    const now = () => clock;

    await readiness.isReady(mockQueryRaw, now);
    clock += readiness.CACHE_MS - 1;
    await readiness.isReady(mockQueryRaw, now);
    expect(mockQueryRaw).toHaveBeenCalledTimes(1);

    clock += 1;
    await readiness.isReady(mockQueryRaw, now);
    expect(mockQueryRaw).toHaveBeenCalledTimes(2);
  });

  it("says not ready when the database never answers, by the deadline", async () => {
    jest.useFakeTimers();
    try {
      const answer = readiness.isReady(() => new Promise(() => {}));
      jest.advanceTimersByTime(readiness.TIMEOUT_MS);
      await expect(answer).resolves.toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });
});
