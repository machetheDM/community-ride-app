import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import { createPrismaClient } from "@ride/db";
import { ownerAnalytics, type OwnerAnalytics } from "@ride/db/analytics";
import { REVIEW_PREFIX } from "@ride/db/review";
import { createDriver, createUser, prisma } from "./helpers";
import { throwawayDatabaseUrl } from "./guard";

/**
 * The owner's analytics page reads, as `ride_portal`, which is how the portal runs them (ADR 0012).
 * Everything happens in 2031, so no other suite's rows fall in the window.
 */

const url = new URL(throwawayDatabaseUrl());
url.searchParams.set("options", "-c role=ride_portal");
const portal = createPrismaClient({ connectionString: url.toString() });

afterAll(async () => {
  await portal.$disconnect();
  await prisma.$disconnect();
});

const NOW = new Date("2031-06-11T10:00:00Z"); // a Wednesday
const DAY = 86_400_000;
const HOUR = 3_600_000;
const daysAgo = (days: number, hourUtc = 16) => new Date(Math.floor(NOW.getTime() / DAY) * DAY - days * DAY + hourUtc * HOUR);

let rides: OwnerAnalytics;
let deliveries: OwnerAnalytics;

beforeAll(async () => {
  // The page asks when online times were first recorded at all, and files run in any order.
  await prisma.onlinePeriod.deleteMany();
  const driver = await createDriver({ online: false });
  const driverRow = await prisma.driver.findUniqueOrThrow({ where: { userId: driver.userId } });
  const customer = await createUser("CUSTOMER");
  const reviewer = await createUser("CUSTOMER");
  await prisma.user.update({ where: { id: reviewer.userId }, data: { phone: `${REVIEW_PREFIX}000031` } });
  const place = { pickupLat: 10, pickupLng: 10, pickupAddress: "a", dropoffLat: 10.1, dropoffLng: 10.1, dropoffAddress: "b", fareEstimate: 50 };
  await prisma.complex.create({ data: { name: "Test Mall 2031", slug: "test-mall-2031", address: "a", lat: 10.005, lng: 10 } });

  // Two rides every day for ten weeks: one taken, one that nobody took.
  for (let d = 70; d >= 1; d--) {
    const at = daysAgo(d);
    const done = await prisma.ride.create({
      data: { ...place, customerId: customer.userId, driverId: driverRow.id, status: "COMPLETED", createdAt: at, acceptedAt: at, completedAt: new Date(at.getTime() + HOUR), fareActual: 50 },
    });
    await prisma.ledgerEntry.create({ data: { operatorUserId: driver.userId, kind: "FEE_DUE", amount: 15, sourceType: "RIDE", sourceId: done.id, createdAt: at } });
    await prisma.ride.create({ data: { ...place, customerId: customer.userId, status: "CANCELLED", cancelledBy: "CUSTOMER", createdAt: at, cancelledAt: at } });
  }
  // A store reviewer's rides are not demand.
  await prisma.ride.createMany({ data: Array.from({ length: 5 }, () => ({ ...place, customerId: reviewer.userId, status: "COMPLETED" as const, createdAt: daysAgo(2), completedAt: daysAgo(2) })) });
  // Online for the last 20 days, from 16:00 to 18:00 UTC.
  await prisma.onlinePeriod.createMany({
    data: Array.from({ length: 20 }, (_, i) => ({ id: `an2031-${i}`, userId: driver.userId, kind: "DRIVER" as const, startedAt: daysAgo(i + 1), lastSeenAt: daysAgo(i + 1, 18), endedAt: daysAgo(i + 1, 18) })),
  });

  const merchantUser = await createUser("MERCHANT");
  const merchant = await prisma.merchant.upsert({ where: { userId: merchantUser.userId }, update: {}, create: { userId: merchantUser.userId } });
  const store = await prisma.store.create({ data: { merchantId: merchant.id, name: "Shop 2031", phone: "0", address: "a", lat: 10, lng: 10 } });
  const order = { customerId: customer.userId, storeId: store.id, subtotal: 100, deliveryFee: 20, total: 120, deliveryAddress: "a", deliveryLat: 10, deliveryLng: 10 };
  await prisma.order.create({ data: { ...order, status: "CANCELLED", cancelledBy: "MERCHANT", createdAt: daysAgo(3), cancelledAt: daysAgo(3) } });
  // A pharmacy order is health information: never counted.
  const errand = await prisma.errand.create({
    data: { kind: "PHARMACY", customerId: customer.userId, pickupStoreId: store.id, deliveryAddress: "a", deliveryLat: 10, deliveryLng: 10, deliveryFee: 20, orderLimit: 600, depositPercent: 50 },
  });
  await prisma.order.create({ data: { ...order, errandId: errand.id, status: "DELIVERED", createdAt: daysAgo(2), deliveredAt: daysAgo(2) } });

  rides = await ownerAnalytics(portal, "rides", NOW);
  deliveries = await ownerAnalytics(portal, "deliveries", NOW);
});

describe("the owner's analytics, read as the portal's role", () => {
  it("count the last eight weeks, without reviewers", () => {
    expect(rides.figures).toEqual({ requests: 112, unanswered: 56, done: 56, ourShare: 56 * 15 });
    expect(rides.enough).toBe(true);
    // 14 days fall before the window: 28 requests, enough to compare with.
    expect(rides.before).toMatchObject({ requests: 28, unanswered: 14 });
  });

  it("say when in South African time, where and why", () => {
    // 16:00 UTC is 18:00 here.
    expect(rides.grid[0]![18]).toEqual({ requests: 16, unanswered: 8 });
    expect(rides.grid[0]![16]).toEqual({ requests: 0, unanswered: 0 });
    expect(rides.areas).toMatchObject([{ area: "Test Mall 2031", requests: 112, unanswered: 56 }]);
    expect(rides.reasons).toEqual([{ outcome: "NOBODY", count: 56 }]);
  });

  it("forecast from full days only, and give our share as a range", () => {
    // The first day is not a full one, and today is not over: 69 days, nine full weeks.
    if (!rides.forecast.ready) throw new Error("not ready");
    expect(rides.recent).toHaveLength(28);
    expect(rides.recent.at(-1)).toEqual({ day: "2031-06-10", count: 2 });
    expect(rides.forecast.days[0]!.day).toBe("2031-06-11");
    expect(rides.forecast.days[0]!.expected).toBeCloseTo(2, 0);
    expect(rides.share!.middle).toBeGreaterThan(14 * 15 * 0.7);
    expect(rides.share!.middle).toBeLessThan(14 * 15 * 1.3);
  });

  it("set the people on the road beside the requests", () => {
    if (!rides.onRoad.ready) throw new Error("not ready");
    expect(rides.onRoad.grid[0]![18]).toBe(1);
    expect(rides.onRoad.grid[0]![19]).toBe(1);
    expect(rides.onRoad.grid[0]![21]).toBe(0);
  });

  it("wait for two weeks of online times", async () => {
    // Before anything was recorded.
    expect((await ownerAnalytics(portal, "rides", new Date("2026-01-01T00:00:00Z"))).onRoad).toEqual({ ready: false, days: 0 });
  });

  it("never count a pharmacy order", () => {
    expect(deliveries.figures.requests).toBe(1);
    expect(deliveries.enough).toBe(false);
    expect(deliveries.forecast).toMatchObject({ ready: false });
    expect(deliveries.areas).toEqual([]);
  });
});
