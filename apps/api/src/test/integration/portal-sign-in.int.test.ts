import { afterAll, beforeAll, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { randomInt } from "node:crypto";
import { keyedHash } from "@ride/db/crypto";
import { issueOtp, portalOtpStore, verifyOtp, type SmsTransport } from "@ride/db/otp";
import { prisma as apiPrisma } from "@/lib/prisma";
import { POST as requestOtp } from "@/app/api/auth/request-otp/route";
import { POST as verifyOtpRoute } from "@/app/api/auth/verify-otp/route";
import { portalClient } from "./errand-helpers";
import { call, createStore, createUser, prisma, request } from "./helpers";

/**
 * Signing in to the portal with the portal's own codes (threat model OC-8, migration
 * 9r_portal_sign_in_codes). The portal's real server action runs as `ride_portal`, the
 * API's routes and the "hijacked API" as `ride_api`.
 *
 * Before the change the attack below signed in as the admin: the two shared one table
 * and one key.
 */

const portalPrisma = portalClient();
const cookieJar = new Map<string, string>();
type State = { step: "phone" | "code"; phone?: string; error?: string; notice?: string };
let signIn: (prev: State, form: FormData) => Promise<State>;

beforeAll(async () => {
  jest.doMock("next/headers", () => ({
    headers: async () => new Headers(),
    cookies: async () => ({
      get: (name: string) => (cookieJar.has(name) ? { value: cookieJar.get(name) } : undefined),
      set: (name: string, value: string) => void cookieJar.set(name, value),
    }),
  }));
  jest.doMock("next/navigation", () => ({
    redirect: (to: string) => {
      throw new Error(`redirect:${to}`);
    },
    notFound: () => {
      throw new Error("not found");
    },
  }));
  jest.doMock("next/cache", () => ({ revalidatePath: () => undefined }));
  jest.doMock("../../../../merchant-portal/src/lib/prisma", () => ({ prisma: portalPrisma }));
  jest.doMock("../../../../merchant-portal/src/lib/notifications", () => ({ sendPushToMany: async () => 0, sendPushToUser: async () => 0 }));
  signIn = (await import("../../../../merchant-portal/src/lib/actions")).signIn as typeof signIn;
});

beforeEach(() => cookieJar.clear());

afterAll(async () => {
  await portalPrisma.$disconnect();
  await prisma.$disconnect();
});

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const START: State = { step: "phone" };
const enter = (phone: string, code: string) => signIn({ step: "code", phone }, form({ intent: "verify", phone, code }));

/** Presses "send a code" and reads the text the development console transport prints. */
async function codeFromPortal(phone: string): Promise<string> {
  const env = process.env as Record<string, string | undefined>;
  const info = jest.spyOn(console, "info").mockImplementation(() => undefined);
  const before = env.NODE_ENV;
  env.NODE_ENV = "development";
  try {
    expect(await signIn(START, form({ intent: "send", phone }))).toMatchObject({ step: "code", phone });
    const line = info.mock.calls.map((c) => String(c[0])).find((l) => l.startsWith("[sms:console]"));
    const code = line?.match(/code is (\d{6})/)?.[1];
    if (!code) throw new Error("no code was sent");
    return code;
  } finally {
    env.NODE_ENV = before;
    info.mockRestore();
  }
}

/** Sign-in takes South African mobiles only, which the shared `fakePhone` is not. No text is sent. */
async function person(role: "CUSTOMER" | "ADMIN") {
  const user = await createUser(role);
  return withMobile(user.userId);
}
const withMobile = (id: string) =>
  prisma.user.update({
    where: { id },
    data: { phone: `+2782${String(randomInt(0, 10_000_000)).padStart(7, "0")}` },
    select: { id: true, phone: true },
  });

const silent: SmsTransport = { send: async () => undefined };

describe("signing in to the portal", () => {
  it("lets an admin in with the code they were sent, and only once", async () => {
    const admin = await person("ADMIN");
    const code = await codeFromPortal(admin.phone);
    await expect(enter(admin.phone, code)).rejects.toThrow("redirect:/dashboard");
    expect(cookieJar.get("portal_session")).toMatch(/^v1\./);

    cookieJar.clear();
    expect(await enter(admin.phone, code)).toMatchObject({ step: "code", error: expect.stringMatching(/not valid/) });
    expect(cookieJar.size).toBe(0);
  });

  it("lets a store owner in", async () => {
    const { storeId } = await createStore();
    const store = await prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { merchant: { select: { userId: true } } } });
    const { phone } = await withMobile(store.merchant.userId);
    await expect(enter(phone, await codeFromPortal(phone))).rejects.toThrow("redirect:/dashboard");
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
    await expect(enter(admin.phone, await codeFromPortal(admin.phone))).rejects.toThrow("redirect:/dashboard");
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
