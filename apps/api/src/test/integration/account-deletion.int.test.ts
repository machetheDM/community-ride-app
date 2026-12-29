import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";
import { randomInt } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { encryptField, keyedHash } from "@ride/db/crypto";
import { DELETION_BLOCKS } from "@ride/db/account-deletion";
import { raiseAdminFees } from "@ride/db/membership";
import { LocalDiskPhotoStore, newErrandPhotoKey, newProfilePhotoKey } from "@ride/db/photo-store";
import { issueRefreshFamily } from "@ride/db/refresh";
import { OWED_SIGN, owedBalance, type LedgerKindName } from "@ride/db/trips";
import { NextRequest } from "next/server";
import { GET as deletionInfo } from "@/app/api/account/deletion/route";
import { POST as deleteRoute } from "@/app/api/account/delete/route";
import { POST as verifyRoute } from "@/app/api/auth/verify-otp/route";
import { PATCH as patchDriver } from "@/app/api/drivers/me/route";
import { __resetRateLimitStore } from "@/lib/rate-limit";
import { setPhotoStoreForTests } from "@/lib/photo-store";
import { prisma as apiPrisma } from "@/lib/prisma";
import {
  auditRows, call, createDriver, createEvent, createOrder, createPickupPoint, createRide, createRider, createStore, createUser,
  data, prisma, request, type TestUser,
} from "./helpers";

/**
 * Account deletion (ADR 0019, threat model AD-1 to AD-5), through the routes as `ride_api`.
 * The main test does not list the columns that must be empty: it searches every table for
 * the person, so a column added later that holds them fails it.
 */

const root = mkdtempSync(path.join(tmpdir(), "ride-account-delete-it-"));
const store = new LocalDiskPhotoStore(root, { NODE_ENV: "test" });
const SECRET = "Zanzibarbuurt";

beforeAll(() => setPhotoStoreForTests(store));
beforeEach(async () => {
  __resetRateLimitStore();
  await prisma.rateCounter.deleteMany({});
});
afterAll(async () => {
  setPhotoStoreForTests(undefined);
  rmSync(root, { recursive: true, force: true });
  await prisma.$disconnect();
});

let address = 0;
/** Its own client address each time, so the suite's sign-ins do not meet the address limit. */
function post(handler: Parameters<typeof call>[0], body: unknown) {
  const req = request("POST", "/x", { body });
  const headers = new Headers(req.headers);
  headers.set("x-forwarded-for", `198.51.100.${(address++ % 250) + 1}`);
  return call(handler, new NextRequest(req.url, { method: "POST", headers, body: JSON.stringify(body) }));
}

/** The code the console transport would have printed. Only its hash is stored, so it is planted. */
async function codeFor(phone: string): Promise<string> {
  const code = "246810";
  await prisma.otpCode.create({ data: { phone, codeHash: keyedHash(code, "OTP_HASH_KEY"), expiresAt: new Date(Date.now() + 600_000) } });
  return code;
}
const mobile = () => `+2782${String(randomInt(0, 10_000_000)).padStart(7, "0")}`;
/** The route takes real-shaped numbers only, which `fakePhone()`'s range is not. Nothing here sends an SMS. */
async function giveMobile<T extends TestUser>(user: T): Promise<T> {
  if (user.phone.startsWith("+2700")) user.phone = (await prisma.user.update({ where: { id: user.userId }, data: { phone: mobile() } })).phone;
  return user;
}
async function remove(user: TestUser, from = "app") {
  await giveMobile(user);
  return post(deleteRoute, { phone: user.phone, code: await codeFor(user.phone), from });
}
const info = (user: TestUser) => call(deletionInfo, request("GET", "/x", { user }));
const blocksOf = async (user: TestUser) => (data(await info(user)).blocks as { code: string }[]).map((b) => b.code);

/** Every table row that still holds one of these words, as "Table". */
async function tablesHolding(words: string[]): Promise<string[]> {
  const tables = await prisma.$queryRaw<{ t: string }[]>`
    SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'ride' AND table_type = 'BASE TABLE'`;
  const found: string[] = [];
  for (const { t } of tables) {
    const rows = await prisma.$queryRawUnsafe<{ n: number }[]>(
      `SELECT count(*)::int AS n FROM ride."${t}" x WHERE EXISTS (SELECT 1 FROM unnest($1::text[]) w WHERE position(w IN x::text) > 0)`,
      words
    );
    if (rows[0].n > 0) found.push(t);
  }
  return found.sort();
}

describe("deleting an account", () => {
  it("leaves no trace of a customer who used everything", async () => {
    const customer = await createUser("CUSTOMER", `Test ${SECRET}`);
    const id = customer.userId;
    const faceKey = newProfilePhotoKey(id, "image/jpeg");
    await store.put(faceKey, Buffer.from("test"));
    await prisma.user.update({
      where: { id },
      data: { email: `${SECRET}@example.test`, avatar: faceKey, pushToken: `ExponentPushToken[${SECRET}]`, marketingConsentAt: new Date() },
    });
    const driver = await createDriver();
    const ride = await createRide(id, { status: "COMPLETED", driverId: driver.driverId, pickupAddress: `1 ${SECRET} Street`, pickupNote: SECRET });
    await prisma.ride.update({ where: { id: ride.id }, data: { dropoffAddress: SECRET, pickupLat: -26.21234, cancelReason: SECRET, cancelledBy: "CUSTOMER" } });
    await prisma.rideLocation.create({ data: { rideId: ride.id, lat: -26.21234, lng: 28.05123 } });
    await prisma.rating.create({ data: { raterId: id, rateeId: driver.userId, rideId: ride.id, score: 4, comment: SECRET } });
    const { storeId } = await createStore();
    const rider = await createRider();
    const order = await createOrder(id, storeId, { status: "DELIVERED", riderId: rider.riderId, deliveryStatus: "DELIVERED" });
    await prisma.order.update({ where: { id: order.id }, data: { deliveryAddress: SECRET, notes: SECRET } });
    await prisma.orderItem.updateMany({ where: { orderId: order.id }, data: { notes: SECRET } });
    await prisma.deliveryLocation.create({ data: { deliveryId: order.delivery!.id, lat: -26.21234, lng: 28.05123 } });

    const slipKey = newErrandPhotoKey("test-slip", "image/png");
    const scriptKey = newErrandPhotoKey("test-script", "image/png");
    for (const key of [slipKey, scriptKey]) await store.put(key, Buffer.from("test"));
    const errand = await prisma.errand.create({
      data: {
        kind: "PHARMACY", status: "DELIVERED", balanceConfirmedAt: new Date(), customerId: id, pickupStoreId: storeId,
        deliveryAddress: SECRET, deliveryLat: -26.21, deliveryLng: 28.05, addressNote: SECRET, requestEnc: encryptField(SECRET),
        scriptKey, declineReason: SECRET, closeReason: SECRET, deliveryFee: "15.00", orderLimit: "600.00", depositPercent: 50,
        items: { create: { storeId, name: SECRET, quantity: 1, position: 1, question: SECRET, answer: SECRET } },
        slips: { create: { storeId, photoKey: slipKey } },
        messages: { create: { author: "CUSTOMER", authorUserId: id, bodyEnc: encryptField(SECRET) } },
      },
    });
    await prisma.supportTicket.create({ data: { userId: id, audience: "CUSTOMER", messages: { create: { author: "USER", authorUserId: id, bodyEnc: encryptField(SECRET) } } } });
    await prisma.notification.create({ data: { userId: id, title: SECRET, body: SECRET, type: "test" } });
    await prisma.orderReminder.create({ data: { userId: id, localDate: new Date(), habitMinute: 720, matchedDays: 3, rule: "test" } });
    await issueRefreshFamily(prisma, { id, tokenVersion: 0 });
    // A closed report of a pharmacist's message, and a block each way (ADR 0021).
    const report = await prisma.tripReport.create({
      data: {
        reporterUserId: id, reportedUserId: driver.userId, side: "PASSENGER", errandId: errand.id, about: "PHARMACY", category: "OFFENSIVE_MESSAGE",
        noteEnc: encryptField(SECRET), contentEnc: encryptField(SECRET), contentAt: new Date(), status: "UPHELD", resolvedAt: new Date(),
      },
    });
    await prisma.userBlock.create({ data: { blockerUserId: id, blockedUserId: driver.userId, about: "DRIVER" } });
    await prisma.userBlock.create({ data: { blockerUserId: rider.userId, blockedUserId: id, about: "CUSTOMER" } });

    expect(await tablesHolding([SECRET])).not.toEqual([]);
    expect(await blocksOf(customer)).toEqual([]);
    const res = await remove(customer);
    expect(res).toMatchObject({ status: 200, body: { data: { deleted: true } } });

    // The number itself stays only with the sign-in codes, until the nightly prune.
    expect(await tablesHolding([SECRET, customer.phone])).toEqual(["OtpCode"]);
    // Encrypted text cannot be searched, so those are counted.
    expect(await prisma.errandMessage.count({ where: { errandId: errand.id } })).toBe(0);
    expect(await prisma.errand.findUniqueOrThrow({ where: { id: errand.id } })).toMatchObject({ requestEnc: null, scriptKey: null });
    expect(await prisma.supportTicket.count({ where: { userId: id } })).toBe(0);
    expect(await prisma.refreshTokenFamily.count({ where: { userId: id } })).toBe(0);
    expect(await prisma.userBlock.count({ where: { OR: [{ blockerUserId: id }, { blockedUserId: id }] } })).toBe(0);
    // The words of a report about medicine go with the order; that it was made, and why, stays.
    expect(await prisma.tripReport.findUniqueOrThrow({ where: { id: report.id } })).toMatchObject({ noteEnc: null, contentEnc: null, category: "OFFENSIVE_MESSAGE" });
    expect(await prisma.rideLocation.count({ where: { rideId: ride.id } })).toBe(0);
    expect(await prisma.deliveryLocation.count({ where: { deliveryId: order.delivery!.id } })).toBe(0);
    expect((await prisma.ride.findUniqueOrThrow({ where: { id: ride.id } })).pickupLat).toBe(-26.21);
    expect(await store.get(slipKey)).toBeNull();
    expect(await store.get(scriptKey)).toBeNull();
    expect(await store.get(faceKey)).toBeNull();
    expect((await prisma.user.findUniqueOrThrow({ where: { id } })).avatar).toBeNull();

    // The sale and the record of the request stay, without the person.
    expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ customerId: id, deliveryAddress: "Removed" });
    expect((await auditRows(id)).filter((a) => a.action === "account.delete")).toHaveLength(1);
    // The phone it was signed in on is refused, and the same number starts afresh.
    expect((await info(customer)).status).toBe(401);
    const again = await post(verifyRoute, { phone: customer.phone, code: await codeFor(customer.phone) });
    expect(again.status).toBe(200);
    expect((data(again).user as { id: string }).id).not.toBe(id);
  });

  it("erases a driver's papers and keeps the fee records", async () => {
    const driver = await createDriver();
    await prisma.driver.update({ where: { id: driver.driverId }, data: { licenseNumber: `LIC ${SECRET}`, idNumberEnc: SECRET, idNumberHash: SECRET, idNumberLast4: "4321" } });
    await prisma.vehicle.update({ where: { driverId: driver.driverId }, data: { licensePlate: `P ${SECRET}` } });
    await prisma.operatorDocument.create({ data: { userId: driver.userId, kind: "INSURANCE", referenceEnc: SECRET, referenceLast4: "9999" } });
    await prisma.payeeAccount.create({ data: { userId: driver.userId, detailsEnc: SECRET, last4: "1111" } });
    for (const kind of ["FEE_DUE", "FEE_PAID"] as const) {
      await prisma.ledgerEntry.create({ data: { operatorUserId: driver.userId, kind, amount: "30.00", sourceType: "TEST", sourceId: `${driver.userId}-${kind}` } });
    }
    expect((await remove(driver, "web")).status).toBe(200);

    expect(await tablesHolding([SECRET, driver.name])).toEqual([]);
    expect(await prisma.driver.findUniqueOrThrow({ where: { id: driver.driverId } })).toMatchObject({
      isOnline: false, isApproved: false, currentLat: null, idNumberEnc: null, idNumberHash: null, idNumberLast4: null,
    });
    expect(await prisma.ledgerEntry.count({ where: { operatorUserId: driver.userId } })).toBe(2);
  });

  // Two migrations meet here: 9t's copy of ride.delete_account returns the photo, 9u's trigger forgets the times.
  it("takes a driver's photo and the times they were online in one go, and nobody else's", async () => {
    const people = [await createDriver({ online: false }), await createDriver({ online: false })];
    const keys: string[] = [];
    for (const { userId } of people) {
      const key = newProfilePhotoKey(userId, "image/jpeg");
      await store.put(key, Buffer.from("test"));
      await prisma.user.update({ where: { id: userId }, data: { avatar: key, avatarForJobsAt: new Date() } });
      await prisma.profilePhotoCheck.create({ data: { userId, photoKey: key, decision: "APPROVED", checkedById: "test-admin", checkedAt: new Date() } });
      keys.push(key);
    }
    for (const user of people) {
      for (const isOnline of [true, false, true]) {
        expect((await call(patchDriver, request("PATCH", "/x", { user, body: { isOnline } }))).status).toBe(200);
      }
    }
    const [leaves, stays] = people;
    const times = (user: TestUser) => prisma.onlinePeriod.count({ where: { userId: user.userId } });
    expect([await times(leaves), await times(stays)]).toEqual([2, 2]);

    expect((await remove(leaves)).status).toBe(200);

    expect([await times(leaves), await times(stays)]).toEqual([0, 2]);
    expect(await store.get(keys[0])).toBeNull();
    expect(await store.get(keys[1])).not.toBeNull();
    expect(await prisma.user.findUniqueOrThrow({ where: { id: leaves.userId } })).toMatchObject({ avatar: null, avatarForJobsAt: null });
    // The admin's check names the file, so it goes too (9w's trigger).
    expect((await prisma.profilePhotoCheck.findMany({ where: { userId: { in: people.map((p) => p.userId) } } })).map((c) => c.userId)).toEqual([stays.userId]);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: stays.userId } })).avatar).toBe(keys[1]);
  });

  it("raises no monthly fee for a member who has left", async () => {
    const [leaves, stays] = [await createDriver(), await createDriver()];
    const customer = await createUser();
    for (const d of [leaves, stays]) {
      await prisma.membership.create({
        data: { userId: d.userId, kind: "DRIVER", joinedAt: new Date("2026-01-05"), normalJoiningFee: "300", joiningFee: "300", adminFeeFromMonth: "2026-01" },
      });
      const ride = await createRide(customer.userId, { status: "COMPLETED", driverId: d.driverId });
      await prisma.ride.update({ where: { id: ride.id }, data: { completedAt: new Date("2026-02-10T10:00:00Z") } });
    }
    await prisma.feeSchedule.create({ data: { joiningFee: "300", adminFeeMonthly: "150", effectiveFrom: new Date("2026-01-01") } });
    expect((await remove(leaves)).status).toBe(200);
    await raiseAdminFees(prisma, "2026-02");
    const fees = (userId: string) => prisma.ledgerEntry.count({ where: { operatorUserId: userId, kind: "ADMIN_FEE_DUE" } });
    expect([await fees(leaves.userId), await fees(stays.userId)]).toEqual([0, 1]);
  });
});

describe("what must be finished first", () => {
  it("waits for an open ride, on both sides of it, and changes nothing", async () => {
    const customer = await createUser();
    const driver = await createDriver();
    await createRide(customer.userId, { status: "ACCEPTED", driverId: driver.driverId });
    for (const person of [customer, driver]) {
      expect(await blocksOf(person)).toEqual(["RIDE_OPEN"]);
      const res = await remove(person);
      expect(res).toMatchObject({ status: 409, body: { blocks: [{ code: "RIDE_OPEN" }] } });
      expect(await prisma.user.findUniqueOrThrow({ where: { id: person.userId } })).toMatchObject({ phone: person.phone, deletedAt: null, isActive: true });
    }
  });

  it("waits for an order, and for the rider bringing it", async () => {
    const customer = await createUser();
    const rider = await createRider();
    const { storeId } = await createStore();
    await createOrder(customer.userId, storeId, { status: "OUT_FOR_DELIVERY", riderId: rider.riderId });
    expect(await blocksOf(customer)).toEqual(["ORDER_OPEN"]);
    expect(await blocksOf(rider)).toEqual(["DELIVERY_OPEN"]);
  });

  it("waits for an event trip to come, not for one that is over", async () => {
    const customer = await createUser();
    const event = await createEvent();
    const pickup = await createPickupPoint();
    const seat = await prisma.tripRequest.create({ data: { eventId: event.id, customerId: customer.userId, pickupPointId: pickup.id, seats: 1, pricePerSeat: "50" } });
    expect(await blocksOf(customer)).toEqual(["TRIP_OPEN"]);
    await prisma.event.update({ where: { id: event.id }, data: { startsAt: new Date(Date.now() - 3 * 86_400_000), endsAt: null } });
    expect(await blocksOf(customer)).toEqual([]);
    expect((await remove(customer)).status).toBe(200);
    expect((await prisma.tripRequest.findUniqueOrThrow({ where: { id: seat.id } })).status).toBe("CANCELLED");
  });

  it("waits until an errand is delivered and its rest is paid", async () => {
    const customer = await createUser();
    const agent = await createUser("ERRAND_AGENT");
    const { storeId } = await createStore();
    const errand = await prisma.errand.create({
      data: {
        kind: "SHOPPER", status: "DELIVERED", customerId: customer.userId, payeeUserId: agent.userId, pickupStoreId: storeId,
        deliveryAddress: "1 Test Street", deliveryLat: -26.2, deliveryLng: 28, deliveryFee: "15", orderLimit: "600", depositPercent: 50,
      },
    });
    expect(await blocksOf(customer)).toEqual(["ERRAND_OPEN"]);
    expect(await blocksOf(agent)).toEqual(["ERRAND_OPEN"]);
    await prisma.errand.update({ where: { id: errand.id }, data: { balanceConfirmedAt: new Date() } });
    expect(await blocksOf(customer)).toEqual([]);
  });

  it("counts what is owed as the ledger does, for every kind", async () => {
    for (const kind of Object.keys(OWED_SIGN) as LedgerKindName[]) {
      const driver = await createDriver();
      const entries = [{ kind, amount: "10.00" }];
      await prisma.ledgerEntry.create({ data: { operatorUserId: driver.userId, kind, amount: "10.00", sourceType: "TEST", sourceId: driver.userId } });
      expect({ kind, blocks: await blocksOf(driver) }).toEqual({ kind, blocks: owedBalance(entries) > 0 ? ["FEES_OWED"] : [] });
    }
  });

  it("does not tell a reported driver about the report, and keeps that ride whole", async () => {
    const customer = await createUser();
    const driver = await createDriver();
    const ride = await createRide(customer.userId, { status: "COMPLETED", driverId: driver.driverId });
    await prisma.rideLocation.create({ data: { rideId: ride.id, lat: -26.21, lng: 28.05 } });
    await prisma.tripReport.create({
      data: { reporterUserId: customer.userId, reportedUserId: driver.userId, side: "OPERATOR", rideId: ride.id, category: "OTHER", noteEnc: encryptField("test") },
    });
    const res = await info(driver);
    expect((data(res).blocks as { code: string }[]).map((b) => b.code)).toEqual(["TEAM_REVIEW"]);
    expect(JSON.stringify(data(res).blocks)).not.toMatch(/report/i);
    // The person who reported may go; the ride's route and places stay with the report.
    expect((await remove(customer)).status).toBe(200);
    expect(await prisma.rideLocation.count({ where: { rideId: ride.id } })).toBe(1);
    expect((await prisma.ride.findUniqueOrThrow({ where: { id: ride.id } })).pickupAddress).not.toBe("Removed");
  });

  it("sends merchants, admins and suspended accounts to our team", async () => {
    const suspended = await createUser();
    await prisma.user.update({ where: { id: suspended.userId }, data: { isActive: false } });
    for (const user of [await createUser("MERCHANT"), await createUser("ADMIN"), suspended]) {
      expect(await remove(user)).toMatchObject({ status: 409, body: { blocks: [{ code: "TEAM_REVIEW" }] } });
    }
  });
});

describe("who may delete", () => {
  it("refuses a wrong code, whoever is signed in, and records it without the number", async () => {
    const customer = await giveMobile(await createUser());
    await codeFor(customer.phone);
    const res = await post(deleteRoute, { phone: customer.phone, code: "000000" });
    expect(res).toMatchObject({ status: 401, body: { error: "Invalid or expired code" } });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: customer.userId } })).deletedAt).toBeNull();
    const row = await prisma.auditLog.findFirstOrThrow({ where: { action: "account.delete.refused" }, orderBy: { createdAt: "desc" } });
    expect(JSON.stringify(row)).not.toContain(customer.phone);
  });

  it("makes no account for a number that has none", async () => {
    const phone = mobile();
    expect((await post(deleteRoute, { phone, code: await codeFor(phone) })).status).toBe(404);
    expect(await prisma.user.count({ where: { phone } })).toBe(0);
  });

  it("cannot be done twice, and a ride sent at the same moment never outlives it", async () => {
    const customer = await giveMobile(await createUser());
    const code = await codeFor(customer.phone);
    const results = await Promise.all([
      post(deleteRoute, { phone: customer.phone, code }),
      post(deleteRoute, { phone: customer.phone, code }),
    ]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    await expect(createRide(customer.userId)).rejects.toThrow();

    // The ride is sent while the deletion holds the account, before it commits.
    const racer = await createUser();
    let ride: Promise<string> = Promise.resolve("not sent");
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT ride.delete_account(${racer.userId})`;
      ride = createRide(racer.userId).then(() => "made", () => "refused");
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(await ride).toBe("refused");
  });

  it("is not for the portal, the prune or the reminder job", async () => {
    const roles = ["ride_portal", "ride_prune", "ride_remind"];
    for (const role of roles) {
      await expect(prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`SET LOCAL ROLE ${role}`);
        await tx.$queryRaw`SELECT ride.delete_account('x')`;
      })).rejects.toThrow(/denied/i);
    }
    await expect(apiPrisma.$executeRaw`DELETE FROM ride."User" WHERE id = 'x'`).rejects.toThrow(/denied/i);
  });

  it("knows a sentence for every code the database can answer", async () => {
    const [{ src }] = await prisma.$queryRaw<{ src: string }[]>`SELECT prosrc AS src FROM pg_proc WHERE proname = 'account_deletion_blocks'`;
    const codes = [...src.matchAll(/'([A-Z_]+)'(?:::text;|\];)/g)].map((m) => m[1]);
    expect([...new Set(codes)].sort()).toEqual([...DELETION_BLOCKS].sort());
  });
});

