import { afterAll, beforeEach, describe, expect, it } from "@jest/globals";
import { randomInt } from "node:crypto";
import { FIRST_ADMIN_ACTIONS, setFirstAdmin } from "@ride/db/first-admin";
import { createPrismaClient } from "@ride/db";
import { throwawayDatabaseUrl } from "./guard";
import { createUser, prisma } from "./helpers";

/**
 * The first admin of a new database (packages/db/src/first-admin.ts, threat model
 * OC-6), against Postgres, where the lock and the unique phone are real.
 *
 * The job only works on a database with no admin, and other files leave admins in
 * this one, so each test starts by making them customers. The suite runs one file
 * at a time and no test relies on another's rows.
 */

const NAME = "Test Owner";
/** The job takes real South African mobile ranges only, so +27 00 will not do: 060 000 xxxx. */
const mobile = () => `+2760000${String(randomInt(0, 10_000)).padStart(4, "0")}`;

async function freshMobile(): Promise<string> {
  for (;;) {
    const phone = mobile();
    if ((await prisma.user.count({ where: { phone } })) === 0) return phone;
  }
}

const admins = () => prisma.user.findMany({ where: { role: "ADMIN" }, select: { id: true, phone: true, name: true, tokenVersion: true } });
const auditOf = (entityId: string) =>
  prisma.auditLog.findMany({ where: { entityId, action: { startsWith: "admin.first." } }, orderBy: { createdAt: "asc" } });

beforeEach(async () => {
  await prisma.user.updateMany({ where: { role: "ADMIN" }, data: { role: "CUSTOMER" } });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("the first admin", () => {
  it("is made once, with an audit row that never holds the whole number", async () => {
    const phone = await freshMobile();
    const result = await setFirstAdmin(prisma, { phone: `0${phone.slice(3)}`, name: ` ${NAME} ` });

    expect(result).toMatchObject({ ok: true, outcome: "created" });
    const [admin, ...others] = await admins();
    expect(others).toHaveLength(0);
    expect(admin).toMatchObject({ phone, name: NAME });
    const rows = await auditOf(admin.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ action: FIRST_ADMIN_ACTIONS.created, actorRole: "system", actorUserId: null });
    expect(JSON.stringify([rows, result])).not.toContain(phone.slice(3));
  });

  it("changes nothing when run again for the same number", async () => {
    const phone = await freshMobile();
    await setFirstAdmin(prisma, { phone, name: NAME });
    const before = await admins();

    expect(await setFirstAdmin(prisma, { phone, name: "Someone Else" })).toMatchObject({ ok: true, outcome: "unchanged" });
    expect(await admins()).toEqual(before);
    expect(await auditOf(before[0].id)).toHaveLength(1);
  });

  it("refuses while any admin it did not make exists, a suspended one included", async () => {
    const existing = await createUser("ADMIN");
    await prisma.user.update({ where: { id: existing.userId }, data: { isActive: false } });

    expect(await setFirstAdmin(prisma, { phone: await freshMobile(), name: NAME })).toMatchObject({ ok: false });
    expect((await admins()).map((a) => a.id)).toEqual([existing.userId]);
  });

  it("corrects a mistyped number until that admin has signed in, then refuses", async () => {
    const [wrong, right, later] = [await freshMobile(), await freshMobile(), await freshMobile()];
    await setFirstAdmin(prisma, { phone: wrong, name: NAME });
    const [{ id }] = await admins();

    expect(await setFirstAdmin(prisma, { phone: right, name: NAME })).toMatchObject({ ok: true, outcome: "corrected", userId: id });
    expect(await admins()).toMatchObject([{ id, phone: right, tokenVersion: 1 }]);

    await prisma.auditLog.create({ data: { actorUserId: id, actorRole: "ADMIN", action: "portal.signin.ok", entityType: "User", entityId: id } });
    expect(await setFirstAdmin(prisma, { phone: later, name: NAME })).toMatchObject({ ok: false });
    expect(await admins()).toMatchObject([{ id, phone: right }]);
  });

  it("does not move the admin to a number that already has an account", async () => {
    const [wrong, taken] = [await freshMobile(), await freshMobile()];
    const holder = await prisma.user.create({ data: { phone: taken, name: "Test Customer" } });
    // The holder's own number, but an admin already exists: refused, not swapped.
    await setFirstAdmin(prisma, { phone: wrong, name: NAME });

    expect(await setFirstAdmin(prisma, { phone: taken, name: NAME })).toMatchObject({ ok: false });
    expect(await prisma.user.findUniqueOrThrow({ where: { id: holder.id } })).toMatchObject({ role: "CUSTOMER", phone: taken });
  });

  it("promotes the owner's own customer account and ends its sessions", async () => {
    const phone = await freshMobile();
    const customer = await prisma.user.create({ data: { phone, name: "User", isVerified: true } });
    await prisma.refreshTokenFamily.create({
      data: { userId: customer.id, tokenVersion: 0, expiresAt: new Date(Date.now() + 86_400_000), lastUsedAt: new Date() },
    });

    expect(await setFirstAdmin(prisma, { phone, name: NAME })).toMatchObject({ ok: true, outcome: "promoted", userId: customer.id });
    expect(await admins()).toMatchObject([{ id: customer.id, name: NAME, tokenVersion: 1 }]);
    expect(await prisma.refreshTokenFamily.count({ where: { userId: customer.id, revokedAt: null } })).toBe(0);
  });

  it("refuses a driver's number and a suspended customer's", async () => {
    const [driver, suspended] = [await freshMobile(), await freshMobile()];
    await prisma.user.create({ data: { phone: driver, name: "Test Driver", role: "DRIVER" } });
    await prisma.user.create({ data: { phone: suspended, name: "Test Customer", isActive: false } });

    expect(await setFirstAdmin(prisma, { phone: driver, name: NAME })).toMatchObject({ ok: false });
    expect(await setFirstAdmin(prisma, { phone: suspended, name: NAME })).toMatchObject({ ok: false });
    expect(await admins()).toHaveLength(0);
  });

  it("refuses a number that is not a South African mobile, and an empty name", async () => {
    expect(await setFirstAdmin(prisma, { phone: "+447700900000", name: NAME })).toMatchObject({ ok: false });
    expect(await setFirstAdmin(prisma, { phone: await freshMobile(), name: " " })).toMatchObject({ ok: false });
    expect(await admins()).toHaveLength(0);
  });

  it("makes one admin when several runs start at the same moment", async () => {
    const phones = [await freshMobile(), await freshMobile(), await freshMobile()];
    await Promise.all(phones.map((phone) => setFirstAdmin(prisma, { phone, name: NAME })));
    expect(await admins()).toHaveLength(1);
  });

  // Not ride_api: it may write any column of "User", role included (8_db_roles). No API
  // code sets a role, but the database would let it: the open part of OC-6.
  it("cannot be done by the portal's database role", async () => {
    const url = new URL(throwawayDatabaseUrl());
    url.searchParams.set("options", `-c role=ride_portal`);
    const asPortal = createPrismaClient({ connectionString: url.toString() });
    try {
      await expect(setFirstAdmin(asPortal, { phone: await freshMobile(), name: NAME })).rejects.toThrow(/permission denied/);
      expect(await admins()).toHaveLength(0);
    } finally {
      await asPortal.$disconnect();
    }
  });
});
