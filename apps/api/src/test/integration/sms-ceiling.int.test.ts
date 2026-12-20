import { afterAll, afterEach, describe, expect, it } from "@jest/globals";
import { randomBytes, randomInt } from "node:crypto";
import { NextRequest } from "next/server";
import { saClock } from "@ride/db/habits";
import { POST as requestOtp } from "@/app/api/auth/request-otp/route";
import { call, prisma, request } from "./helpers";

/**
 * Threat model AU-9 (ADR 0016, gaps item 23): the platform's daily ceiling on
 * sign-in codes, against Postgres and as `ride_api`, where the conditional UPDATE
 * and the grants are real.
 *
 * The per-number send cap does not bound spend across many numbers. Before this
 * change every one of these requests was answered "OTP sent", however many there
 * were. The suite shares one database across files, so each test sets the ceiling
 * a few sends above whatever today's count already is.
 *
 * NODE_ENV is "test" here, so the transport is the silent console one: nothing is
 * sent anywhere.
 */

const env = process.env as Record<string, string | undefined>;

afterEach(() => {
  delete env.SMS_DAILY_CEILING;
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** A South African mobile number that no test has used: the per-number caps never bite. */
function mobile(): string {
  return `+2782${String(randomInt(0, 10_000_000)).padStart(7, "0")}`;
}

/**
 * Each request from its own documentation address (RFC 3849): the shared sign-in limit
 * per address (`signInAddressLimit`, ten a minute) would otherwise refuse the burst
 * before the ceiling is reached, and this file tests the ceiling.
 */
function fromFreshAddress(req: NextRequest): NextRequest {
  const headers = new Headers(req.headers);
  headers.set("x-forwarded-for", `2001:db8::${randomBytes(2).toString("hex")}:${randomBytes(2).toString("hex")}`);
  return new NextRequest(req, { headers });
}

const send = (phone: string) =>
  call(requestOtp, fromFreshAddress(request("POST", "/api/auth/request-otp", { body: { phone } })));

async function sentToday(): Promise<number> {
  const row = await prisma.smsDailyCount.findUnique({ where: { day: saClock(new Date()).day } });
  return row?.sent ?? 0;
}

async function ceilingAudits(): Promise<number> {
  return prisma.auditLog.count({ where: { action: "auth.otp.ceiling_reached", entityId: saClock(new Date()).day } });
}

describe("AU-9: the platform's daily ceiling on sign-in codes", () => {
  it("answers the ceiling-plus-one request 503, for a number it has never seen, and writes one audit row", async () => {
    // Clear today's mark so this test sees its own audit row, whatever ran before.
    await prisma.smsDailyCount.updateMany({ where: { day: saClock(new Date()).day }, data: { ceilingReachedAt: null } });
    await prisma.auditLog.deleteMany({ where: { action: "auth.otp.ceiling_reached" } });

    const ceiling = (await sentToday()) + 3;
    env.SMS_DAILY_CEILING = String(ceiling);

    for (let i = 0; i < 3; i++) expect((await send(mobile())).status).toBe(200);

    const plusOne = await send(mobile());
    expect(plusOne.status).toBe(503);
    expect(plusOne.body.error).toBe("Sign-in codes are paused for today. Please try again later.");
    const again = await send(mobile());
    expect(again.status).toBe(503);

    expect(await sentToday()).toBe(ceiling);
    expect(await ceilingAudits()).toBe(1);
  });

  it("holds when the requests arrive at once: exactly the allowance is sent, never more", async () => {
    const before = await sentToday();
    env.SMS_DAILY_CEILING = String(before + 5);

    const results = await Promise.all(Array.from({ length: 12 }, () => send(mobile())));
    const statuses = results.map((result) => result.status).sort();

    expect(statuses.filter((status) => status === 200)).toHaveLength(5);
    expect(statuses.filter((status) => status === 503)).toHaveLength(7);
    expect(await sentToday()).toBe(before + 5);
  });

  it("lets the API role count but never delete a day's count", async () => {
    // As ride_api, the route handlers' own connection (setup-env.ts).
    const { prisma: asApi } = await import("@/lib/prisma");
    await expect(asApi.smsDailyCount.deleteMany({})).rejects.toThrow(/permission denied/);
  });
});
