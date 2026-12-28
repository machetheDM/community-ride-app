import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";
import { keyedHash } from "@ride/db/crypto";
import { issueOtp, portalOtpStore, verifyOtp, type SmsTransport } from "@ride/db/otp";
import { prisma as apiPrisma } from "@/lib/prisma";
import { POST as requestOtp } from "@/app/api/auth/request-otp/route";
import { POST as verifyOtpRoute } from "@/app/api/auth/verify-otp/route";
import { call, createStore, prisma, request } from "./helpers";
import { closePortal, codeFromPortal, cookieJar, enter, loadPortal, person, withMobile } from "./portal-harness";

/**
 * Signing in to the portal with the portal's own codes (threat model OC-8, migration
 * 9r_portal_sign_in_codes). The portal's real server action runs as `ride_portal`, the
 * API's routes and the "hijacked API" as `ride_api`.
 *
 * Before the change the attack below signed in as the admin: the two shared one table
 * and one key.
 */

beforeAll(loadPortal);
beforeEach(() => cookieJar.clear());
afterAll(closePortal);

const silent: SmsTransport = { send: async () => undefined };

describe("signing in to the portal", () => {
  // What comes after the SMS code for an admin is in admin-authenticator.int.test.ts.
  it("takes an admin to the next step with the code they were sent, and only once", async () => {
    const admin = await person("ADMIN");
    const code = await codeFromPortal(admin.phone);
    expect(await enter(admin.phone, code)).toMatchObject({ step: "set-up" });
    expect(cookieJar.has("portal_session")).toBe(false);

    cookieJar.clear();
    expect(await enter(admin.phone, code)).toMatchObject({ step: "code", error: expect.stringMatching(/not valid/) });
    expect(cookieJar.size).toBe(0);
  });

  it("lets a store owner in", async () => {
    const { storeId } = await createStore();
    const store = await prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { merchant: { select: { userId: true } } } });
    const { phone } = await withMobile(store.merchant.userId);
    await expect(enter(phone, await codeFromPortal(phone))).rejects.toThrow("redirect:/dashboard");
    expect(cookieJar.get("portal_session")).toMatch(/^v1\./);
  });

  it("keeps its codes out of the apps' table, under another key, and counts the text with the platform's", async () => {
    const admin = await person("ADMIN");
    const sent = async () => (await prisma.smsDailyCount.aggregate({ _sum: { sent: true } }))._sum.sent ?? 0;
    const before = await sent();
    const code = await codeFromPortal(admin.phone);
    expect(await prisma.otpCode.count({ where: { phone: admin.phone } })).toBe(0);
    const row = await prisma.portalOtpCode.findFirstOrThrow({ where: { phone: admin.phone } });
    expect(row.codeHash).not.toBe(keyedHash(code, "OTP_HASH_KEY"));
    expect(await sent()).toBe(before + 1);
  });
});

describe("a hijacked API, holding the API's role and key", () => {
  it("cannot sign in as an admin with a code it wrote itself", async () => {
    const admin = await person("ADMIN");
    const code = "135790";
    await apiPrisma.otpCode.create({
      data: { phone: admin.phone, codeHash: keyedHash(code, "OTP_HASH_KEY"), expiresAt: new Date(Date.now() + 600_000) },
    });
    expect(await enter(admin.phone, code)).toMatchObject({ step: "code", error: expect.stringMatching(/not valid/) });
    expect(cookieJar.size).toBe(0);
  });

  it("cannot use the apps' own sign-in to make a code for the portal", async () => {
    const admin = await person("ADMIN");
    const issued = await issueOtp(apiPrisma, admin.phone, { sms: silent });
    if (!issued.ok) throw new Error(issued.reason);
    expect(await enter(admin.phone, issued.code)).toMatchObject({ error: expect.stringMatching(/not valid/) });
  });

  it("cannot read, write, change or delete a portal code", async () => {
    const admin = await person("ADMIN");
    await codeFromPortal(admin.phone);
    const row = { phone: admin.phone, codeHash: "x", expiresAt: new Date(Date.now() + 600_000) };
    await expect(apiPrisma.portalOtpCode.findFirst({ where: { phone: admin.phone } })).rejects.toThrow(/denied/i);
    await expect(apiPrisma.portalOtpCode.create({ data: row })).rejects.toThrow(/denied/i);
    await expect(apiPrisma.portalOtpCode.updateMany({ data: { codeHash: "x" } })).rejects.toThrow(/denied/i);
    await expect(apiPrisma.portalOtpCode.deleteMany()).rejects.toThrow(/denied/i);
    await expect(issueOtp(portalOtpStore(apiPrisma), admin.phone, { sms: silent })).rejects.toThrow(/denied/i);
  });

  it("cannot lock an admin out of the portal by spending the apps' codes for their number", async () => {
    const admin = await person("ADMIN");
    for (let i = 0; i < 3; i++) expect((await issueOtp(apiPrisma, admin.phone, { sms: silent })).ok).toBe(true);
    expect((await issueOtp(apiPrisma, admin.phone, { sms: silent })).ok).toBe(false);
    expect(await enter(admin.phone, await codeFromPortal(admin.phone))).toMatchObject({ step: "set-up" });
  });
});

describe("signing in to the apps", () => {
  it("still works through the API's routes, and a portal code does not work there", async () => {
    const customer = await person("CUSTOMER");
    const asked = await call(requestOtp, request("POST", "/api/auth/request-otp", { body: { phone: customer.phone } }));
    expect(asked.status).toBe(200);
    const issued = await issueOtp(apiPrisma, customer.phone, { sms: silent });
    if (!issued.ok) throw new Error(issued.reason);
    const ok = await call(verifyOtpRoute, request("POST", "/api/auth/verify-otp", { body: { phone: customer.phone, code: issued.code } }));
    expect(ok.status).toBe(200);

    const admin = await person("ADMIN");
    const code = await codeFromPortal(admin.phone);
    expect(await verifyOtp(apiPrisma, admin.phone, code)).toEqual({ ok: false, reason: "no_live_code" });
  });
});
