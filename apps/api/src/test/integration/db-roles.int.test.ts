import { randomBytes } from "node:crypto";
import { afterAll, describe, expect, it } from "@jest/globals";
import { Client } from "pg";
import { createPrismaClient } from "@ride/db";
import { approveEventPost } from "@ride/db/event-posts";
import { cancelOrder } from "@ride/db/order-moves";
import { PRUNE_AUDIT_ACTION, pruneExpired } from "@ride/db/prune";
import { signOutEverywhere } from "@ride/db/refresh";
import { prisma as apiPrisma } from "@/lib/prisma";
import { grantRoleMembers, parseRoleMembers } from "../../../../../packages/db/scripts/migrate-job";
import { createEvent, createOrder, createRider, createStore, createUser, prisma } from "./helpers";
import { throwawayDatabaseUrl } from "./guard";

/**
 * One database role per workload (threat model IN-4, ADR 0012, migration
 * 8_db_roles), checked against Postgres itself.
 *
 * Every other integration test already runs its route handlers as `ride_api`
 * (setup-env.ts), which proves the API's grants are enough. This file proves the
 * other half: what each role may NOT do, that no table is left undecided, that
 * the portal's own shared code works under its role, and that the migration
 * job's membership step gives a sign-in user exactly its group's privileges.
 *
 * Before migration 8 every test here fails: the roles do not exist.
 */

const ownerUrl = throwawayDatabaseUrl();

function urlAs(role: string): string {
  const u = new URL(ownerUrl);
  u.searchParams.set("options", `-c role=${role}`);
  return u.toString();
}

const portalPrisma = createPrismaClient({ connectionString: urlAs("ride_portal") });
const prunePrisma = createPrismaClient({ connectionString: urlAs("ride_prune") });

afterAll(async () => {
  await portalPrisma.$disconnect();
  await prunePrisma.$disconnect();
  await prisma.$disconnect();
});

/** Runs `sql` as `role` inside a transaction that is always rolled back. */
async function asRole(role: string, sql: string): Promise<{ ok: true } | { ok: false; code: string; message: string }> {
  const db = new Client({ connectionString: ownerUrl });
  await db.connect();
  try {
    await db.query("BEGIN");
    await db.query(`SET LOCAL ROLE ${db.escapeIdentifier(role)}`);
    await db.query(sql);
    return { ok: true };
  } catch (e) {
    const err = e as { code?: string; message: string };
    return { ok: false, code: err.code ?? "", message: err.message };
  } finally {
    await db.query("ROLLBACK").catch(() => undefined);
    await db.end();
  }
}

const DENIED = "42501"; // insufficient_privilege

/** Tables no workload reads or writes yet. A migration that starts using one grants it. */
const NO_APP_ACCESS = ["DeliveryLocation", "DriverEarning", "Notification", "RideLocation", "RiderEarning"];

describe("the route handlers' connection", () => {
  it("is signed in as ride_api, not as the schema owner", async () => {
    const rows = await apiPrisma.$queryRaw<{ who: string }[]>`SELECT current_user AS who`;
    expect(rows[0]?.who).toBe("ride_api");
  });
});

describe("what the portal's role may not do", () => {
  it.each([
    ["change a ledger entry", `UPDATE ride."LedgerEntry" SET amount = 0`],
    ["delete a ledger entry", `DELETE FROM ride."LedgerEntry"`],
    ["change the audit log", `UPDATE ride."AuditLog" SET action = 'x'`],
    ["delete from the audit log", `DELETE FROM ride."AuditLog"`],
    ["read the audit log", `SELECT 1 FROM ride."AuditLog" LIMIT 1`],
    ["read refresh tokens", `SELECT "tokenHash" FROM ride."RefreshToken" LIMIT 1`],
    ["change what a person wrote to support", `UPDATE ride."SupportMessage" SET "bodyEnc" = 'x'`],
    ["open a ticket in someone's name", `INSERT INTO ride."SupportTicket" (id) VALUES ('x')`],
    ["read location traces", `SELECT 1 FROM ride."RideLocation" LIMIT 1`],
    ["read the rate counters", `SELECT 1 FROM ride."RateCounter" LIMIT 1`],
    ["read earnings", `SELECT 1 FROM ride."DriverEarning" LIMIT 1`],
    ["make a user an admin", `UPDATE ride."User" SET role = 'ADMIN'`],
    ["change a user's phone", `UPDATE ride."User" SET phone = '+27000000000'`],
    ["delete a user", `DELETE FROM ride."User"`],
    ["create a user", `INSERT INTO ride."User" (id, phone, name, "updatedAt") VALUES ('x', 'x', 'x', now())`],
    // Since R6 the portal approves drivers and riders (migration 9i, ADR 0015), and nothing more on them.
    ["change a driver's licence number", `UPDATE ride."Driver" SET "licenseNumber" = 'x'`],
    ["put a driver online", `UPDATE ride."Driver" SET "isOnline" = true`],
    ["approve a store owner", `UPDATE ride."Merchant" SET "isApproved" = true`],
    ["change a member's terms", `UPDATE ride."Membership" SET "joiningFee" = 0`],
    ["rewrite the fee history", `UPDATE ride."FeeSchedule" SET "joiningFee" = 0`],
    ["add a user who is not a driver or rider", `SELECT ride.register_member_user('x', '+27001112222', 'x', 'MERCHANT')`],
    ["move a store's shelf to another store", `UPDATE ride."StoreCategory" SET "storeId" = 'x'`],
    ["add a store owner's profile itself", `INSERT INTO ride."Merchant" (id, "userId", "updatedAt") VALUES ('x', 'x', now())`],
    ["read the migrations table", `SELECT 1 FROM public."_prisma_migrations" LIMIT 1`],
    ["create a table", `CREATE TABLE ride.it_should_not_exist (id int)`],
    ["empty a table", `TRUNCATE ride."Order"`],
  ])("cannot %s", async (_what, sql) => {
    const result = await asRole("ride_portal", sql);
    expect(result).toMatchObject({ ok: false, code: DENIED });
  });

  it("can bump a user's token version, which is all that signing out everywhere needs", async () => {
    expect(await asRole("ride_portal", `UPDATE ride."User" SET "tokenVersion" = "tokenVersion" + 1, "updatedAt" = now()`)).toEqual({
      ok: true,
    });
  });
});

describe("a store's products as the portal's role (migration 9s, threat model OC-10)", () => {
  it.each([
    ["show a photo no admin approved", `UPDATE ride."Product" SET "imageUrl" = 'https://example.test/x.jpg'`],
    ["add a product with such a photo", `INSERT INTO ride."Product" (id, "storeId", name, price, "imageUrl", "updatedAt") VALUES ('x', 'x', 'x', 1, 'x', now())`],
    ["move a product to another store", `UPDATE ride."Product" SET "storeId" = 'x'`],
    ["delete a product", `DELETE FROM ride."Product"`],
  ])("cannot %s", async (_what, sql) => {
    expect(await asRole("ride_portal", sql)).toMatchObject({ ok: false, code: DENIED });
  });
});

describe("when drivers and riders are online (migration 9u, threat model OC-12)", () => {
  it.each([
    ["ride_api", "read the history", `SELECT 1 FROM ride."OnlinePeriod" LIMIT 1`],
    ["ride_api", "write a time itself", `UPDATE ride."OnlinePeriod" SET "endedAt" = now()`],
    ["ride_portal", "change a time", `UPDATE ride."OnlinePeriod" SET "endedAt" = now()`],
    ["ride_portal", "record a time", `SELECT ride.note_online('x')`],
    ["ride_prune", "read who was online", `SELECT "userId" FROM ride."OnlinePeriod" LIMIT 1`],
    ["ride_remind", "read the history", `SELECT 1 FROM ride."OnlinePeriod" LIMIT 1`],
  ])("%s cannot %s", async (role, _what, sql) => {
    expect(await asRole(role, sql)).toMatchObject({ ok: false, code: DENIED });
  });

  it("lets the API note it, and the portal read it", async () => {
    expect(await asRole("ride_api", `SELECT ride.note_online('nobody')`)).toEqual({ ok: true });
    expect(await asRole("ride_portal", `SELECT 1 FROM ride."OnlinePeriod" LIMIT 1`)).toEqual({ ok: true });
  });
});

describe("what an admin said about a profile photo (migration 9w, threat model PP-7)", () => {
  it.each([
    ["ride_api", "approve a photo", `INSERT INTO ride."ProfilePhotoCheck" ("userId", "photoKey", decision, "checkedById", "checkedAt") VALUES ('x', 'x', 'APPROVED', 'x', now())`],
    ["ride_api", "turn a refusal round", `UPDATE ride."ProfilePhotoCheck" SET decision = 'APPROVED'`],
    ["ride_api", "use the portal's way in", `SELECT ride.check_profile_photo('x', 'x', 'x', true, NULL)`],
    ["ride_api", "read which admin checked", `SELECT "checkedById" FROM ride."ProfilePhotoCheck" LIMIT 1`],
    ["ride_portal", "write a decision itself", `UPDATE ride."ProfilePhotoCheck" SET decision = 'APPROVED'`],
    ["ride_portal", "put someone's photo up for them", `UPDATE ride."User" SET "avatarForJobsAt" = now()`],
    ["ride_remind", "read it", `SELECT 1 FROM ride."ProfilePhotoCheck" LIMIT 1`],
  ])("%s cannot %s", async (role, _what, sql) => {
    expect(await asRole(role, sql)).toMatchObject({ ok: false, code: DENIED });
  });
});

describe("cancelling an order as the portal's role (migration 9l)", () => {
  it("cannot write a delivery itself, but the cancel returns the stock and ends the delivery", async () => {
    expect(await asRole("ride_portal", `UPDATE ride."Delivery" SET status = 'FAILED'`)).toMatchObject({ ok: false, code: DENIED });

    const customer = await createUser();
    const rider = await createRider();
    const { storeId } = await createStore();
    const order = await createOrder(customer.userId, storeId, { status: "PREPARING", riderId: rider.riderId });
    const item = await prisma.orderItem.findFirstOrThrow({ where: { orderId: order.id } });
    await prisma.product.update({ where: { id: item.productId }, data: { stock: 2 } });

    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe("SET LOCAL ROLE ride_portal");
      expect(await cancelOrder(tx, { id: order.id, from: "PREPARING", by: "MERCHANT" })).toBe(true);
    });

    expect((await prisma.product.findUniqueOrThrow({ where: { id: item.productId } })).stock).toBe(3);
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: { delivery: true } });
    expect(after).toMatchObject({ status: "CANCELLED", cancelledBy: "MERCHANT", delivery: { status: "FAILED" } });
  });

  it("is not for the other roles", async () => {
    for (const role of ["ride_prune", "ride_remind"]) {
      expect(await asRole(role, `SELECT ride.cancel_order('x', 'PENDING', 'ADMIN', NULL)`)).toMatchObject({ ok: false, code: DENIED });
    }
  });
});

describe("what the API's role may not do", () => {
  it.each([
    ["change a ledger entry", `UPDATE ride."LedgerEntry" SET amount = 0`],
    ["delete from the audit log", `DELETE FROM ride."AuditLog"`],
    ["delete a ride", `DELETE FROM ride."Ride"`],
    ["read the model-call records", `SELECT 1 FROM ride."ModelCall" LIMIT 1`],
    ["write an approved post", `INSERT INTO ride."EventPost" (id) VALUES ('x')`],
    ["publish an event", `UPDATE ride."Event" SET status = 'PUBLISHED'`],
    ["change a store", `UPDATE ride."Store" SET name = 'x'`],
    ["add a store owner", `SELECT ride.register_store_owner('x', 'x', '+27001112222', 'x')`],
    ["create a table", `CREATE TABLE ride.it_should_not_exist (id int)`],
    ["approve a help article", `UPDATE ride."HelpArticle" SET status = 'APPROVED'`],
    ["write a help article", `INSERT INTO ride."HelpArticle" (id) VALUES ('x')`],
    ["change a support message", `UPDATE ride."SupportMessage" SET "bodyEnc" = 'x'`],
    ["delete a support ticket", `DELETE FROM ride."SupportTicket"`],
    ["delete a rate counter", `DELETE FROM ride."RateCounter"`],
    // Signing in to the portal from a hijacked API (migration 9r, threat model OC-8).
    ["read a portal sign-in code", `SELECT id FROM ride."PortalOtpCode" LIMIT 1`],
    ["write a portal sign-in code", `INSERT INTO ride."PortalOtpCode" (id, phone, "codeHash", "expiresAt") VALUES ('x', 'x', 'x', now())`],
    ["change a portal sign-in code", `UPDATE ride."PortalOtpCode" SET "codeHash" = 'x'`],
    ["delete a portal sign-in code", `DELETE FROM ride."PortalOtpCode"`],
    // An admin's authenticator app from a hijacked API (migration 9v, threat model OC-9).
    ["read an admin's authenticator", `SELECT "userId" FROM ride."AdminAuthenticator" LIMIT 1`],
    ["set up an admin's authenticator", `INSERT INTO ride."AdminAuthenticator" VALUES ('x', 'x', 0, '{}', 0, now(), now())`],
    ["change an admin's authenticator", `UPDATE ride."AdminAuthenticator" SET "secretEnc" = 'x'`],
    ["remove an admin's authenticator", `DELETE FROM ride."AdminAuthenticator"`],
    // Taking over an admin's account from a hijacked API (migration 9p, threat model OC-6).
    ["make a user an admin", `UPDATE ride."User" SET role = 'ADMIN'`],
    ["give an admin's account another phone", `UPDATE ride."User" SET phone = '+27000000000'`],
    ["lift a suspension", `UPDATE ride."User" SET "isActive" = true`],
    ["bring a deleted account back", `UPDATE ride."User" SET "deletedAt" = NULL`],
    ["change a wallet balance", `UPDATE ride."User" SET "walletBalance" = 1000`],
  ])("cannot %s", async (_what, sql) => {
    const result = await asRole("ride_api", sql);
    expect(result).toMatchObject({ ok: false, code: DENIED });
  });

  const insertUser = (role: string) =>
    `INSERT INTO ride."User" (id, phone, name, role, "updatedAt") VALUES ('it-role', '+27009998888', 'x', '${role}', now())`;

  it.each(["ADMIN", "MERCHANT", "DRIVER", "RIDER", "ERRAND_AGENT"])("cannot create a user who is %s", async (role) => {
    expect(await asRole("ride_api", insertUser(role))).toMatchObject({ ok: false, code: DENIED });
  });

  it("can create a customer, which is all that a first sign-in needs", async () => {
    expect(await asRole("ride_api", insertUser("CUSTOMER"))).toEqual({ ok: true });
  });

  it("can change the six things about a user that its routes change", async () => {
    const sql = `UPDATE ride."User" SET "fcmToken" = 'x', "pushProvider" = 'expo', "marketingConsentAt" = now(), "avatar" = NULL, "avatarForJobsAt" = NULL,
                 "tokenVersion" = "tokenVersion" + 1, "updatedAt" = now()`;
    expect(await asRole("ride_api", sql)).toEqual({ ok: true });
  });

  it("holds for a role nobody has thought of yet: only the table's owner makes anyone but a customer", async () => {
    const role = `it_new_${randomBytes(4).toString("hex")}`;
    const db = new Client({ connectionString: ownerUrl });
    await db.connect();
    try {
      await db.query(`CREATE ROLE ${role} NOLOGIN`);
      await db.query(`GRANT USAGE ON SCHEMA ride TO ${role}`);
      await db.query(`GRANT SELECT, INSERT, UPDATE ON ride."User" TO ${role}`);
      const user = await createUser();
      expect(await asRole(role, insertUser("ADMIN"))).toMatchObject({ ok: false, code: DENIED });
      expect(await asRole(role, `UPDATE ride."User" SET role = 'ADMIN' WHERE id = '${user.userId}'`)).toMatchObject({ ok: false, code: DENIED });
      expect(await asRole(role, insertUser("CUSTOMER"))).toEqual({ ok: true });
    } finally {
      await db.query(`DROP OWNED BY ${role}`).catch(() => undefined);
      await db.query(`DROP ROLE IF EXISTS ${role}`);
      await db.end();
    }
  });
});

describe("what the prune's role may not do", () => {
  it.each([
    ["read a sign-in code's hash", `SELECT "codeHash" FROM ride."OtpCode" LIMIT 1`],
    ["read the phone a code went to", `SELECT phone FROM ride."OtpCode" LIMIT 1`],
    ["read a portal code's hash", `SELECT "codeHash" FROM ride."PortalOtpCode" LIMIT 1`],
    ["read the phone a portal code went to", `SELECT phone FROM ride."PortalOtpCode" LIMIT 1`],
    ["read a refresh token's hash", `SELECT "tokenHash" FROM ride."RefreshToken" LIMIT 1`],
    ["read which user a family belongs to", `SELECT "userId" FROM ride."RefreshTokenFamily" LIMIT 1`],
    ["read the audit log", `SELECT 1 FROM ride."AuditLog" LIMIT 1`],
    ["delete from the audit log", `DELETE FROM ride."AuditLog"`],
    ["delete a user", `DELETE FROM ride."User"`],
    ["delete a ride or its GPS points", `DELETE FROM ride."RideLocation"`],
    ["change a sign-in code", `UPDATE ride."OtpCode" SET used = true`],
    ["read users", `SELECT 1 FROM ride."User" LIMIT 1`],
    ["read whom a rate counter counts (an address)", `SELECT key FROM ride."RateCounter" LIMIT 1`],
    ["change a rate counter", `UPDATE ride."RateCounter" SET count = 0`],
  ])("cannot %s", async (_what, sql) => {
    const result = await asRole("ride_prune", sql);
    expect(result).toMatchObject({ ok: false, code: DENIED });
  });
});

describe("the grants as a whole", () => {
  it("give no role TRUNCATE, REFERENCES or TRIGGER, and DELETE only to the prune, on the four sign-in tables, the rate counters and online times", async () => {
    const rows = await prisma.$queryRaw<{ grantee: string; table_name: string; privilege_type: string }[]>`
      SELECT grantee, table_name, privilege_type FROM information_schema.role_table_grants
      WHERE grantee IN ('ride_api', 'ride_portal', 'ride_prune', 'ride_remind') AND privilege_type NOT IN ('SELECT', 'INSERT', 'UPDATE')
      ORDER BY grantee, table_name, privilege_type`;
    expect(rows).toEqual([
      { grantee: "ride_prune", table_name: "OnlinePeriod", privilege_type: "DELETE" },
      { grantee: "ride_prune", table_name: "OtpCode", privilege_type: "DELETE" },
      { grantee: "ride_prune", table_name: "PortalOtpCode", privilege_type: "DELETE" },
      { grantee: "ride_prune", table_name: "RateCounter", privilege_type: "DELETE" },
      { grantee: "ride_prune", table_name: "RefreshToken", privilege_type: "DELETE" },
      { grantee: "ride_prune", table_name: "RefreshTokenFamily", privilege_type: "DELETE" },
    ]);
  });

  it("leave no table undecided: each is granted to a workload or listed as used by none", async () => {
    const rows = await prisma.$queryRaw<{ table_name: string; granted: boolean }[]>`
      SELECT t.table_name,
             EXISTS (SELECT 1 FROM information_schema.role_table_grants g
                     WHERE g.table_schema = 'ride' AND g.table_name = t.table_name
                       AND g.grantee IN ('ride_api', 'ride_portal', 'ride_remind')) AS granted
      FROM information_schema.tables t WHERE t.table_schema = 'ride' ORDER BY t.table_name`;
    const ungranted = rows.filter((r) => !r.granted).map((r) => r.table_name);
    // A new table fails this until its migration grants it or adds it here.
    expect(ungranted).toEqual(NO_APP_ACCESS);
  });
});

describe("the portal's own code, run as ride_portal", () => {
  it("signs a user out everywhere", async () => {
    const user = await createUser("MERCHANT");
    const before = await prisma.user.findUniqueOrThrow({ where: { id: user.userId } });
    const result = await signOutEverywhere(portalPrisma, user.userId);
    expect(result.tokenVersion).toBe(before.tokenVersion + 1);
  });

  it("approves a drafted post: marks the draft, stores the post, writes the audit row", async () => {
    const event = await createEvent();
    const admin = await createUser("ADMIN");
    const hash = "b".repeat(64);
    const draft = await portalPrisma.modelCall.create({
      data: {
        feature: "post.draft",
        model: "gemini-test",
        promptVersion: "post-draft-v1",
        latencyMs: 500,
        outcome: "OK",
        eventId: event.id,
        inputSha256: hash,
        proposal: { text: "Test Event, drafted." },
        requestedById: admin.userId,
      },
    });
    const result = await approveEventPost(portalPrisma, {
      eventId: event.id,
      modelCallId: draft.id,
      text: "Test Event, approved.\n\nhttps://events.example.test/e/x?src=fb",
      shareUrl: "https://events.example.test/e/x?src=fb",
      detailsSha256: hash,
      actor: { userId: admin.userId, role: "ADMIN" },
      ip: "127.0.0.1",
    });
    expect(result.ok).toBe(true);
  });

  it("records a fee payment, and cannot then change it", async () => {
    const operator = await createUser("DRIVER");
    const admin = await createUser("ADMIN");
    const row = await portalPrisma.ledgerEntry.create({
      data: { operatorUserId: operator.userId, kind: "FEE_PAID", amount: "50.00", sourceType: "manual", recordedById: admin.userId },
    });
    await expect(portalPrisma.ledgerEntry.update({ where: { id: row.id }, data: { amount: "0.00" } })).rejects.toThrow(/denied/i);
  });

  it("creates and edits a venue", async () => {
    const venue = await portalPrisma.venue.create({
      data: { name: "Test Venue", slug: `test-venue-${randomBytes(4).toString("hex")}`, address: "1 Test Road", lat: -26.2, lng: 28.04 },
    });
    const { count } = await portalPrisma.venue.updateMany({ where: { id: venue.id }, data: { isActive: false } });
    expect(count).toBe(1);
  });
});

describe("the nightly prune, run as ride_prune", () => {
  it("deletes what has expired and writes its one audit row", async () => {
    const result = await pruneExpired(prunePrisma);
    expect(result).toMatchObject({ complete: true });
    const audit = await prisma.auditLog.findFirst({ where: { action: PRUNE_AUDIT_ACTION }, orderBy: { createdAt: "desc" } });
    expect(audit).not.toBeNull();
  });
});

describe("the migration job's membership step", () => {
  it("gives a sign-in user its group's privileges and nothing else", async () => {
    const member = `it-portal-${randomBytes(4).toString("hex")}@test.iam`;
    const db = new Client({ connectionString: ownerUrl });
    await db.connect();
    try {
      // As Cloud SQL makes an IAM user: able to sign in, holding nothing.
      await db.query(`CREATE ROLE ${db.escapeIdentifier(member)} LOGIN`);
      expect((await asRole(member, `SELECT 1 FROM ride."User" LIMIT 1`)).ok).toBe(false);

      await grantRoleMembers(db, parseRoleMembers(`ride_portal=${member}`));
      // Idempotent: the job runs it on every deploy.
      await grantRoleMembers(db, parseRoleMembers(`ride_portal=${member}`));

      expect(await asRole(member, `SELECT 1 FROM ride."User" LIMIT 1`)).toEqual({ ok: true });
      expect(await asRole(member, `UPDATE ride."LedgerEntry" SET amount = 0`)).toMatchObject({ ok: false, code: DENIED });
      expect(await asRole(member, `SELECT 1 FROM ride."RefreshToken" LIMIT 1`)).toMatchObject({ ok: false, code: DENIED });
    } finally {
      await db.query(`DROP ROLE IF EXISTS ${db.escapeIdentifier(member)}`);
      await db.end();
    }
  });

  it("refuses to hand out any role but the four workload roles", () => {
    expect(() => parseRoleMembers("cloudsqlsuperuser=someone@test.iam")).toThrow(/not a workload role/);
    expect(() => parseRoleMembers("ride_api")).toThrow(/cannot read/);
  });

  it("stops when the sign-in user does not exist", async () => {
    const db = new Client({ connectionString: ownerUrl });
    await db.connect();
    try {
      await expect(grantRoleMembers(db, [{ role: "ride_api", member: "nobody@test.iam" }])).rejects.toThrow(/does not exist/);
    } finally {
      await db.end();
    }
  });
});
