import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";
import { checkSecondStep, resetAuthenticator, SECOND_STEP_FAILURES, SECOND_STEP_WINDOW_MS } from "@ride/db/admin-authenticator";
import { signPortalTicket } from "@ride/db/session";
import { prisma as apiPrisma } from "@/lib/prisma";
import { prisma } from "./helpers";
import { adminWithApp, appCode, closePortal, codeFromPortal, cookieJar, enter, form, loadPortal, person, portalPrisma, press } from "./portal-harness";

/**
 * An admin's second step at the portal (ADR 0023, threat model OC-9, migration
 * 9t_admin_authenticator), through the portal's real server actions as `ride_portal`.
 */

type Security = typeof import("../../../../merchant-portal/src/lib/security-actions");
let security: Security;
let getSession: () => Promise<{ userId: string } | null>;

beforeAll(async () => {
  await loadPortal();
  security = await import("../../../../merchant-portal/src/lib/security-actions");
  getSession = (await import("../../../../merchant-portal/src/lib/session")).getSession;
});
beforeEach(() => cookieJar.clear());
afterAll(closePortal);

const signedIn = () => cookieJar.has("portal_session");
const rowOf = (userId: string) => prisma.adminAuthenticator.findUnique({ where: { userId } });
const auditActions = async (entityId: string) =>
  (await prisma.auditLog.findMany({ where: { entityId }, orderBy: { createdAt: "asc" }, select: { action: true } })).map((r) => r.action);
/** Up to the app's code: what somebody who reads the admin's texts can do. */
const passSms = async (phone: string) => enter(phone, await codeFromPortal(phone));

describe("the first sign-in", () => {
  it("sets up the app, shows the recovery codes once, and only then opens the portal", async () => {
    const admin = await person("ADMIN");
    const shown = await passSms(admin.phone);
    expect(shown.step).toBe("set-up");
    expect(shown.setUp?.link).toContain(`secret=${shown.setUp?.key.replace(/ /g, "")}`);
    // Nothing is kept until a code proves the app holds the secret.
    expect(await rowOf(admin.id)).toBeNull();

    const wrong = await press("set-up", { code: "000000" });
    expect(wrong).toMatchObject({ step: "set-up", setUp: { key: shown.setUp?.key }, error: expect.any(String) });
    expect(await rowOf(admin.id)).toBeNull();

    const done = await press("set-up", { code: appCode(shown.setUp!.key) });
    expect(done.step).toBe("recovery-codes");
    expect(new Set(done.recoveryCodes).size).toBe(8);
    expect(signedIn()).toBe(false);
    await expect(press("finish")).rejects.toThrow("redirect:/dashboard");
    expect(await getSession()).toMatchObject({ userId: admin.id });
    expect(await auditActions(admin.id)).toEqual(["admin.authenticator.set_up", "portal.signin.ok"]);
  });

  it("keeps the secret encrypted and the recovery codes as hashes", async () => {
    const admin = await adminWithApp();
    const stored = JSON.stringify(await rowOf(admin.id));
    expect(stored).not.toContain(admin.key.replace(/ /g, ""));
    for (const code of admin.recoveryCodes) expect(stored).not.toContain(code);
  });
});

describe("every sign-in after it", () => {
  it("asks for the app's code, which works once", async () => {
    const admin = await adminWithApp();
    expect(await passSms(admin.phone)).toEqual({ step: "second-step" });
    expect(signedIn()).toBe(false);
    const code = appCode(admin.key);
    await expect(press("app-code", { code })).rejects.toThrow("redirect:/dashboard");
    expect(await getSession()).toMatchObject({ userId: admin.id });

    cookieJar.clear();
    await passSms(admin.phone);
    expect(await press("app-code", { code })).toMatchObject({ step: "second-step", error: expect.stringMatching(/used already/) });
    expect(signedIn()).toBe(false);
  });

  it("takes a recovery code when the phone is gone, once, however it is typed", async () => {
    const admin = await adminWithApp();
    const typed = admin.recoveryCodes[3].toLowerCase().replace(/-/g, " ").replace(/o/g, "0").replace(/i/g, "1").replace(/b/g, "8");
    await passSms(admin.phone);
    await expect(press("app-code", { code: typed })).rejects.toThrow("redirect:/dashboard/security");
    expect((await rowOf(admin.id))?.recoveryHashes).toHaveLength(7);

    cookieJar.clear();
    await passSms(admin.phone);
    expect(await press("app-code", { code: typed })).toMatchObject({ error: expect.any(String) });
    expect(signedIn()).toBe(false);
  });

  it("spends one code once, even when two people send it at the same moment", async () => {
    const admin = await adminWithApp();
    const both = async (code: string) =>
      (await Promise.all([1, 2, 3].map(() => checkSecondStep(portalPrisma, { userId: admin.id, code })))).filter((r) => r.ok);
    expect(await both(appCode(admin.key))).toHaveLength(1);
    expect(await both(admin.recoveryCodes[0])).toHaveLength(1);
  });

  it("stops after five wrong codes, sent together or not, and lets the admin back after 15 minutes", async () => {
    const admin = await adminWithApp();
    const now = new Date();
    const tries = await Promise.all(
      Array.from({ length: 12 }, () => checkSecondStep(portalPrisma, { userId: admin.id, code: "ABCD-EFGH-JKLM-NPQR", now }))
    );
    expect(tries.filter((r) => !r.ok && r.reason === "wrong_code")).toHaveLength(SECOND_STEP_FAILURES);
    expect(tries.filter((r) => !r.ok && r.reason === "locked")).toHaveLength(12 - SECOND_STEP_FAILURES);

    await passSms(admin.phone);
    expect(await press("app-code", { code: appCode(admin.key) })).toMatchObject({ error: expect.stringMatching(/15 minutes/) });
    const later = new Date(now.getTime() + SECOND_STEP_WINDOW_MS + 1000);
    expect(await checkSecondStep(portalPrisma, { userId: admin.id, code: admin.recoveryCodes[0], now: later })).toMatchObject({ ok: true });
  });
});

describe("someone who reads an admin's texts", () => {
  it("does not get in, whichever button they press", async () => {
    const admin = await adminWithApp();
    await passSms(admin.phone);
    for (const intent of ["app-code", "set-up", "finish"]) {
      expect(await press(intent, { code: "123456", phone: admin.phone })).toMatchObject({ error: expect.any(String) });
      expect(signedIn()).toBe(false);
    }
    expect(await getSession()).toBeNull();
  });

  it("cannot put their own app in place of the admin's, even with a set-up begun before it", async () => {
    const admin = await person("ADMIN");
    const theirs = await passSms(admin.phone);
    const theirCookies = new Map(cookieJar);
    cookieJar.clear();

    // The admin signs in meanwhile, and is shown another secret than the stranger was.
    const own = await passSms(admin.phone);
    expect(own.setUp?.key).not.toBe(theirs.setUp?.key);
    expect((await press("set-up", { code: appCode(own.setUp!.key) })).step).toBe("recovery-codes");
    const before = await rowOf(admin.id);

    cookieJar.clear();
    for (const [name, value] of theirCookies) cookieJar.set(name, value);
    expect(await press("set-up", { code: appCode(theirs.setUp!.key) })).toMatchObject({ step: "phone", error: expect.any(String) });
    expect(signedIn()).toBe(false);
    expect(await rowOf(admin.id)).toEqual(before);
  });

  it("cannot use a ticket after the admin signs out everywhere, or is suspended", async () => {
    const admin = await adminWithApp();
    await passSms(admin.phone);
    await prisma.user.update({ where: { id: admin.id }, data: { tokenVersion: { increment: 1 } } });
    expect(await press("app-code", { code: appCode(admin.key) })).toMatchObject({ step: "phone", error: expect.any(String) });
    await passSms(admin.phone);
    await prisma.user.update({ where: { id: admin.id }, data: { isActive: false } });
    expect(await press("app-code", { code: appCode(admin.key) })).toMatchObject({ step: "phone", error: expect.any(String) });
  });
});

describe("a hijacked API", () => {
  it("cannot read, add, change or remove an admin's app, though it holds the field key", async () => {
    const admin = await adminWithApp();
    const where = { userId: admin.id };
    await expect(apiPrisma.adminAuthenticator.findUnique({ where })).rejects.toThrow(/denied/i);
    await expect(apiPrisma.adminAuthenticator.updateMany({ where, data: { failures: 0 } })).rejects.toThrow(/denied/i);
    await expect(apiPrisma.adminAuthenticator.deleteMany({ where })).rejects.toThrow(/denied/i);
    const row = (await rowOf(admin.id))!;
    await expect(apiPrisma.adminAuthenticator.create({ data: { ...row, userId: (await person("ADMIN")).id } })).rejects.toThrow(/denied/i);
  });

  it("cannot sign a ticket of its own: that takes the portal's secret", async () => {
    const admin = await adminWithApp();
    cookieJar.set("portal_step", signPortalTicket({ purpose: "passed", userId: admin.id, tokenVersion: 0 }, { secret: "a-secret-the-portal-does-not-have-0123" }));
    expect(await press("finish")).toMatchObject({ step: "phone", error: expect.any(String) });
  });
});

describe("Sign-in security", () => {
  /** Signed in with the current code, so the next one the app shows is still unspent. */
  async function signedInAdmin() {
    const admin = await adminWithApp();
    await passSms(admin.phone);
    await expect(press("app-code", { code: appCode(admin.key) })).rejects.toThrow("redirect:/dashboard");
    return admin;
  }

  it("moves to another phone with a fresh code, and the old phone's codes stop working", async () => {
    const admin = await signedInAdmin();
    expect(await security.changePhone({}, form({ intent: "confirm", code: "123456" }))).toMatchObject({ error: expect.any(String) });
    expect(await security.changePhone({}, form({ intent: "prove", code: "000000" }))).not.toHaveProperty("setUp");
    const { setUp } = await security.changePhone({}, form({ intent: "prove", code: admin.recoveryCodes[0] }));
    expect(await security.changePhone({}, form({ intent: "confirm", code: appCode(setUp!.key, -1) }))).toEqual({ done: true });

    expect(await checkSecondStep(portalPrisma, { userId: admin.id, code: appCode(admin.key, 1) })).toMatchObject({ ok: false });
    expect(await checkSecondStep(portalPrisma, { userId: admin.id, code: appCode(setUp!.key) })).toMatchObject({ ok: true });
    expect(await auditActions(admin.id)).toContain("admin.authenticator.replaced");
  });

  it("replaces the recovery codes, and the earlier ones stop working", async () => {
    const admin = await signedInAdmin();
    expect(await security.newRecoveryCodes({}, form({ code: "000000" }))).not.toHaveProperty("codes");
    const { codes } = await security.newRecoveryCodes({}, form({ code: appCode(admin.key, 1) }));
    expect(codes).toHaveLength(8);
    expect(await checkSecondStep(portalPrisma, { userId: admin.id, code: admin.recoveryCodes[1] })).toMatchObject({ ok: false });
    expect(await checkSecondStep(portalPrisma, { userId: admin.id, code: codes![1] })).toMatchObject({ ok: true });
  });

  it("does nothing for someone who is not signed in", async () => {
    expect(await security.newRecoveryCodes({}, form({ code: "123456" }))).toMatchObject({ error: expect.stringMatching(/session/) });
    expect(await security.changePhone({}, form({ intent: "prove", code: "123456" }))).toMatchObject({ error: expect.stringMatching(/session/) });
  });
});

describe("an admin who lost the phone and the codes", () => {
  it("starts afresh after the owner's job, which ends their sessions and leaves a record", async () => {
    const admin = await adminWithApp();
    await passSms(admin.phone);
    await expect(press("app-code", { code: appCode(admin.key) })).rejects.toThrow("redirect:/dashboard");
    // Other files leave admins behind: only this one may end in these digits.
    const last4 = admin.phone.slice(-4);
    await prisma.user.updateMany({ where: { role: "ADMIN", phone: { endsWith: last4 }, id: { not: admin.id } }, data: { role: "CUSTOMER" } });

    expect(await resetAuthenticator(prisma, last4)).toEqual({ ok: true, userId: admin.id });
    expect(await getSession()).toBeNull();
    expect(await auditActions(admin.id)).toContain("admin.authenticator.reset");
    expect(await resetAuthenticator(prisma, last4)).toMatchObject({ ok: false });
    cookieJar.clear();
    expect(await passSms(admin.phone)).toMatchObject({ step: "set-up" });
  });

  it("refuses digits that name nobody or two admins, and the portal's own role", async () => {
    const admin = await adminWithApp();
    expect(await resetAuthenticator(prisma, "12")).toMatchObject({ ok: false });
    const other = await person("ADMIN");
    const last4 = admin.phone.slice(-4);
    await prisma.user.update({ where: { id: other.id }, data: { phone: `+27830${admin.phone.slice(-6, -4)}${last4}` } });
    expect(await resetAuthenticator(prisma, last4)).toMatchObject({ ok: false, error: expect.stringMatching(/exactly one/) });
    await prisma.user.update({ where: { id: other.id }, data: { role: "CUSTOMER" } });
    await expect(resetAuthenticator(portalPrisma, last4)).rejects.toThrow(/denied/i);
    expect(await rowOf(admin.id)).not.toBeNull();
  });
});
