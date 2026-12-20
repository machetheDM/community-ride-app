import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import { Client } from "pg";
import { createPrismaClient } from "@ride/db";
import { approveMember, recordMemberPayment, registerMember, type RegisterMemberInput } from "@ride/db/members";
import { ADMIN_FEE_AUDIT_ACTION, feeScheduleAt, monthKey, monthRange, raiseAdminFees } from "@ride/db/membership";
import { ownerDashboard, ownerInsights } from "@ride/db/owner";
import { PATCH as patchDriver } from "@/app/api/drivers/me/route";
import { PATCH as patchRider } from "@/app/api/riders/me/route";
import { GET as statement } from "@/app/api/operators/me/statement/route";
import { call, createDriver, createRide, createUser, data, fakePhone, prisma, request, type TestUser } from "./helpers";
import { throwawayDatabaseUrl } from "./guard";

/**
 * The owner's console (backlog R6, ADR 0015), with the portal's steps run as
 * `ride_portal` and the API's go-online check run as `ride_api`, so the grants
 * of migration 9i_membership_fees are proved against Postgres.
 */

const ownerUrl = throwawayDatabaseUrl();
const asPortal = new URL(ownerUrl);
asPortal.searchParams.set("options", "-c role=ride_portal");
const portal = createPrismaClient({ connectionString: asPortal.toString() });

let admin: TestUser;
const actor = () => ({ userId: admin.userId, role: "ADMIN" });

// An offer far from today, so it touches no other test's approvals.
const OFFER_START = new Date("2040-01-01T00:00:00+02:00");
const OFFER_END = new Date("2040-04-01T00:00:00+02:00");
const DURING_OFFER = new Date("2040-02-10T09:00:00+02:00");

function memberInput(kind: "DRIVER" | "RIDER"): RegisterMemberInput {
  const tag = randomUUID().slice(0, 6).toUpperCase();
  return {
    kind,
    name: `Test ${kind.toLowerCase()} ${tag}`,
    phone: fakePhone(),
    licenseNumber: kind === "DRIVER" ? `LIC${tag}` : null,
    idNumber: null,
    vehicle: { type: kind === "DRIVER" ? "MINIBUS" : "SCOOTER", make: "Testmake", model: "Testmodel", year: 2020, color: "White", licensePlate: `T${tag}`, seats: null },
    documents: kind === "DRIVER" ? [{ kind: "DRIVING_PERMIT", reference: `DP${tag}`, expiresOn: null }] : [],
  };
}

async function registered(kind: "DRIVER" | "RIDER"): Promise<TestUser> {
  const input = memberInput(kind);
  const result = await registerMember(portal, input, actor());
  if (!result.ok) throw new Error(result.error);
  return { userId: result.value.userId, phone: input.phone, role: kind, name: input.name };
}

beforeAll(async () => {
  admin = await createUser("ADMIN");
  await prisma.promotion.create({
    data: { name: "Test launch offer", joiningFee: "150.00", freeAdminMonths: 3, startsAt: OFFER_START, endsAt: OFFER_END },
  });
});

afterAll(async () => {
  await portal.$disconnect();
  await prisma.$disconnect();
});

describe("registering a member, as ride_portal", () => {
  it("adds an unapproved driver with a vehicle and a document checked by the admin", async () => {
    const member = await registered("DRIVER");
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: member.userId },
      include: { driverProfile: { include: { vehicle: true } }, operatorDocuments: true },
    });
    expect(user.role).toBe("DRIVER");
    expect(user.driverProfile?.isApproved).toBe(false);
    expect(user.driverProfile?.vehicle?.isApproved).toBe(false);
    expect(user.operatorDocuments).toEqual([expect.objectContaining({ kind: "DRIVING_PERMIT", status: "VERIFIED", verifiedById: admin.userId })]);
    expect(await prisma.auditLog.count({ where: { action: "member.register", entityId: member.userId } })).toBe(1);
  });

  it("refuses a phone number that already has an account", async () => {
    const existing = await createUser();
    const result = await registerMember(portal, { ...memberInput("RIDER"), phone: existing.phone }, actor());
    expect(result).toEqual({ ok: false, error: "That phone number already has an account." });
  });

  it("cannot make an admin through the register function, or insert a user directly", async () => {
    const db = new Client({ connectionString: ownerUrl });
    await db.connect();
    try {
      await db.query("BEGIN");
      await db.query("SET LOCAL ROLE ride_portal");
      await expect(db.query(`SELECT ride.register_member_user('x-admin', '+27001234567', 'Not an admin', 'ADMIN')`)).rejects.toMatchObject({ code: "42501" });
      await db.query("ROLLBACK");
      await db.query("BEGIN");
      await db.query("SET LOCAL ROLE ride_portal");
      await expect(
        db.query(`INSERT INTO ride."User" (id, phone, name, role, "updatedAt") VALUES ('x', '+27001234568', 'x', 'ADMIN', now())`)
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      await db.query("ROLLBACK").catch(() => undefined);
      await db.end();
    }
  });
});

describe("approving a member", () => {
  it("writes the launch offer's terms and raises the R150 joining fee once", async () => {
    const member = await registered("DRIVER");
    const first = await approveMember(portal, member.userId, actor(), { now: DURING_OFFER });
    expect(first).toMatchObject({ ok: true, value: { terms: { joiningFee: 150, normalJoiningFee: 300, freeAdminMonths: 3, adminFeeFromMonth: "2040-05" } } });
    const second = await approveMember(portal, member.userId, actor(), { now: DURING_OFFER });
    expect(second).toEqual({ ok: false, error: "Someone has already approved this member." });

    const membership = await prisma.membership.findUniqueOrThrow({ where: { userId: member.userId }, include: { promotion: true } });
    expect(membership.promotion?.name).toBe("Test launch offer");
    const due = await prisma.ledgerEntry.findMany({ where: { operatorUserId: member.userId, kind: "JOINING_FEE_DUE" } });
    expect(due.map((d) => Number(d.amount))).toEqual([150]);
  });

  it("charges the normal R300 outside the offer", async () => {
    const member = await registered("RIDER");
    const result = await approveMember(portal, member.userId, actor());
    expect(result).toMatchObject({ ok: true, value: { terms: { joiningFee: 300, promotionId: null, freeAdminMonths: 0 } } });
  });

  it("lets nobody approve themselves", async () => {
    expect(await approveMember(portal, admin.userId, actor())).toEqual({ ok: false, error: "You cannot approve yourself." });
  });

  it("keeps the member's terms when the offer changes afterwards", async () => {
    const member = await registered("DRIVER");
    await approveMember(portal, member.userId, actor(), { now: DURING_OFFER });
    await portal.promotion.updateMany({ where: { name: "Test launch offer" }, data: { joiningFee: "50.00", freeAdminMonths: 1 } });
    const membership = await prisma.membership.findUniqueOrThrow({ where: { userId: member.userId } });
    expect(Number(membership.joiningFee)).toBe(150);
    expect(membership.freeAdminMonths).toBe(3);
    await portal.promotion.updateMany({ where: { name: "Test launch offer" }, data: { joiningFee: "150.00", freeAdminMonths: 3 } });
  });

  it("cannot change a member's terms afterwards, as ride_portal", async () => {
    const member = await registered("RIDER");
    await approveMember(portal, member.userId, actor());
    await expect(portal.membership.updateMany({ where: { userId: member.userId }, data: { joiningFee: "0.00" } })).rejects.toThrow(/denied/i);
    await expect(portal.feeSchedule.updateMany({ data: { joiningFee: "0.00" } })).rejects.toThrow(/denied/i);
  });
});

describe("the joining fee keeps a member offline until it is paid", () => {
  it("refuses a driver going online, then lets them once an admin records the EFT", async () => {
    const member = await registered("DRIVER");
    await approveMember(portal, member.userId, actor(), { now: DURING_OFFER });

    const refused = await call(patchDriver, request("PATCH", "/api/drivers/me", { user: member, body: { isOnline: true } }));
    expect(refused.status).toBe(403);
    expect(refused.text).toContain("joining fee of R150.00");

    const over = await recordMemberPayment(portal, { userId: member.userId, towards: "JOINING", amount: "200.00", method: "EFT", reference: "EFT 1", entryKey: randomUUID() }, actor());
    expect(over).toEqual({ ok: false, error: "Only R150.00 is outstanding on this fee." });

    const key = randomUUID();
    const paid = await recordMemberPayment(portal, { userId: member.userId, towards: "JOINING", amount: "150.00", method: "EFT", reference: "EFT 2", entryKey: key }, actor());
    expect(paid.ok).toBe(true);
    // The same form twice: recorded once.
    await recordMemberPayment(portal, { userId: member.userId, towards: "JOINING", amount: "150.00", method: "EFT", reference: "EFT 2", entryKey: key }, actor());
    expect(await prisma.ledgerEntry.count({ where: { operatorUserId: member.userId, kind: "JOINING_FEE_PAID" } })).toBe(1);

    const online = await call(patchDriver, request("PATCH", "/api/drivers/me", { user: member, body: { isOnline: true } }));
    expect(online.status).toBe(200);

    const mine = await call(statement, request("GET", "/api/operators/me/statement", { user: member }));
    expect(data(mine)).toMatchObject({ owed: 0, joiningFeeOwed: 0, adminFeeOwed: 0 });
  });

  it("holds a scooter rider back the same way", async () => {
    const member = await registered("RIDER");
    await approveMember(portal, member.userId, actor());
    const refused = await call(patchRider, request("PATCH", "/api/riders/me", { user: member, body: { isOnline: true } }));
    expect(refused.status).toBe(403);
    expect(refused.text).toContain("joining fee of R300.00");
  });

  it("does not hold back an operator approved before R6, who owes no joining fee", async () => {
    const old = await createDriver({ online: false });
    const res = await call(patchDriver, request("PATCH", "/api/drivers/me", { user: old, body: { isOnline: true } }));
    expect(res.status).toBe(200);
  });
});

describe("the plan migration 9i writes", () => {
  it("is R300 and R150, in force from the first day of this month, so this month can be billed", async () => {
    const start = monthRange(monthKey(new Date())).start;
    const plan = await feeScheduleAt(portal, start);
    expect(plan).toMatchObject({ id: "fee-schedule-2026-12-19", joiningFee: 300, adminFeeMonthly: 150 });
  });
});

describe("the monthly administration fee, as ride_portal", () => {
  const MONTH = "2025-03";
  const now = new Date("2025-04-02T08:00:00+02:00");

  it("raises R150 for a member who worked, nothing in a free month or an idle month, and nothing twice", async () => {
    await prisma.feeSchedule.create({ data: { joiningFee: "300.00", adminFeeMonthly: "150.00", effectiveFrom: new Date("2020-01-01T00:00:00Z"), note: "test" } });
    const customer = await createUser();
    const worked = await createDriver();
    const free = await createDriver();
    const idle = await createDriver();
    const joined = new Date("2025-01-15T00:00:00Z");
    await prisma.membership.createMany({
      data: [
        { userId: worked.userId, kind: "DRIVER", joinedAt: joined, normalJoiningFee: "300.00", joiningFee: "300.00", adminFeeFromMonth: "2025-01" },
        { userId: free.userId, kind: "DRIVER", joinedAt: joined, normalJoiningFee: "300.00", joiningFee: "150.00", freeAdminMonths: 6, adminFeeFromMonth: "2025-07" },
        { userId: idle.userId, kind: "DRIVER", joinedAt: joined, normalJoiningFee: "300.00", joiningFee: "300.00", adminFeeFromMonth: "2025-01" },
      ],
    });
    for (const driver of [worked, free]) {
      const ride = await createRide(customer.userId, { status: "COMPLETED", driverId: driver.driverId });
      await prisma.ride.update({ where: { id: ride.id }, data: { completedAt: new Date("2025-03-14T10:00:00+02:00") } });
    }

    const first = await portal.$transaction((tx) => raiseAdminFees(tx, MONTH, { now, actor: actor() }));
    expect(first.raised).toBeGreaterThanOrEqual(1);
    const second = await portal.$transaction((tx) => raiseAdminFees(tx, MONTH, { now, actor: actor() }));
    expect(second.raised).toBe(0);

    const rows = await prisma.ledgerEntry.findMany({ where: { kind: "ADMIN_FEE_DUE", operatorUserId: { in: [worked.userId, free.userId, idle.userId] } } });
    expect(rows.map((r) => [r.operatorUserId, Number(r.amount), r.sourceId])).toEqual([[worked.userId, 150, `${worked.userId}:${MONTH}`]]);
    expect(await prisma.auditLog.count({ where: { action: ADMIN_FEE_AUDIT_ACTION, entityId: MONTH } })).toBe(2);

    // An unpaid administration fee counts towards the R500 limit.
    const mine = await call(statement, request("GET", "/api/operators/me/statement", { user: worked }));
    expect(data(mine)).toMatchObject({ owed: 150, adminFeeOwed: 150 });
  });

  it("refuses a month that has not ended", async () => {
    await expect(raiseAdminFees(portal, "2025-04", { now })).rejects.toThrow(/not ended/);
  });
});

describe("the owner's dashboard, as ride_portal", () => {
  it("reads every figure the page shows, and counts the offer's joining discounts", async () => {
    const dashboard = await ownerDashboard(portal, "month");
    expect(dashboard.members.length).toBeGreaterThan(0);
    expect(dashboard.promotion.joiningDiscount).toBeGreaterThanOrEqual(150);
    expect(dashboard.limit).toBe(500);
    const { reserve, profit } = dashboard.split.earned;
    expect(Math.round((reserve + profit) * 100)).toBe(Math.round(dashboard.total.ourFees * 100));
    const sectionJobs = Object.values(dashboard.sections).reduce((n, t) => n + t.jobs, 0);
    expect(sectionJobs).toBe(dashboard.total.jobs);
    const insights = await ownerInsights(portal);
    expect(insights.churnModel.state).toBe("PLANNED");
  });
});
