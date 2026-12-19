import { afterAll, afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import { POST as bookRide } from "@/app/api/rides/route";
import { POST as quoteRide } from "@/app/api/rides/quote/route";
import { GET as getRide, PATCH as patchRide } from "@/app/api/rides/[id]/route";
import { GET as availableRides } from "@/app/api/rides/available/route";
import { POST as reverseGeocode } from "@/app/api/maps/reverse-geocode/route";
import { calculateFare, fareForPassengers, loadPricingPolicy } from "@/lib/fare";
import { __resetGeocodeCache } from "@/lib/maps";
// The same modules the routes get (see moduleNameMapper in jest.integration.config.mjs).
import { etaCalls, NAMED_POINT, reverseGeocodeCalls } from "./fakes/maps-service";
import { sentPushes } from "./fakes/notifications";
import {
  call,
  createDriver,
  createRide,
  createUser,
  data,
  eventually,
  prisma,
  request,
  type TestUser,
} from "./helpers";

/**
 * R1 and R2 of the owner's requests (docs/backlog/2026-12-17-owner-requests.md):
 * travelling with others, and "use my current location" for the pickup.
 *
 * The Maps package is the offline fake (fakes/maps-service.ts): the route is
 * always 9.4 km and 18 minutes, and only NAMED_POINT has a name.
 */

const KEY = "fake-key-for-the-offline-fake";

beforeEach(() => {
  process.env.GOOGLE_MAPS_SERVER_KEY = KEY;
  __resetGeocodeCache();
});

afterEach(() => {
  delete process.env.GOOGLE_MAPS_SERVER_KEY;
});

afterAll(async () => {
  await prisma.$disconnect();
});

const trip = {
  pickupAddress: "1 A St, Testville",
  pickupLat: -26.2,
  pickupLng: 28,
  dropoffAddress: "2 B St, Elsewhere",
  dropoffLat: -26.3,
  dropoffLng: 28.1,
};

const book = (user: TestUser, body: Record<string, unknown>) =>
  call(bookRide, request("POST", "/api/rides", { user, body: { ...trip, ...body } }));

const patch = (id: string, user: TestUser, body: unknown) =>
  call(patchRide, request("PATCH", `/api/rides/${id}`, { user, body }), { id });

const read = (id: string, user: TestUser) => call(getRide, request("GET", `/api/rides/${id}`, { user }), { id });

/** What the server charges one person in a sedan for the fake's route, at the policy in force. */
async function sedanFareFor(passengers: number): Promise<number> {
  const policy = await loadPricingPolicy();
  return fareForPassengers(calculateFare("SEDAN", 9.4, 18, policy), passengers, policy).total;
}

/** Runs a ride to completion as `driver`, accepting it first unless `accept` is null. */
async function driveToCompletion(rideId: string, driver: TestUser, accept: Record<string, unknown> | null) {
  if (accept) expect((await patch(rideId, driver, { status: "ACCEPTED", ...accept })).status).toBe(200);
  for (const status of ["DRIVER_ARRIVED", "IN_PROGRESS", "COMPLETED"]) {
    expect((await patch(rideId, driver, { status })).status).toBe(200);
  }
  return prisma.ride.findUniqueOrThrow({ where: { id: rideId } });
}

describe("R1: booking for more than one person", () => {
  it("charges each person the one-person fare, priced by the server from a count the client sent", async () => {
    const customer = await createUser();

    // A price in the body is stripped by the schema, as before: the count is all the client says.
    const res = await book(customer, { passengers: 2, fareEstimate: 1 });

    expect(res.status).toBe(201);
    const ride = data(res);
    expect(ride.passengers).toBe(2);
    expect(Number(ride.fareEstimate)).toBe(await sedanFareFor(2));
    expect(Number(ride.fareEstimate)).toBe(Math.round((await sedanFareFor(1)) * 2 * 100) / 100);
    expect(ride.amountDue).toMatchObject({ discountPercent: 0, discount: 0, payable: Number(ride.fareEstimate) });
  });

  it("books one person when the app says nothing, as every older build does", async () => {
    const customer = await createUser();
    const res = await book(customer, {});
    expect(res.status).toBe(201);
    expect(data(res).passengers).toBe(1);
    expect(Number(data(res).fareEstimate)).toBe(await sedanFareFor(1));
  });

  it("refuses more people than the vehicle type has seats, before any billed call, and creates nothing", async () => {
    const customer = await createUser();
    const before = etaCalls.length;

    const sedan = await book(customer, { passengers: 5, vehicleType: "SEDAN" });
    const scooter = await book(customer, { passengers: 2, vehicleType: "SCOOTER" });

    expect(sedan.status).toBe(400);
    expect(sedan.body.error).toBe("This vehicle carries up to 4 people");
    expect(scooter.status).toBe(400);
    expect(etaCalls.length).toBe(before);
    expect(await prisma.ride.count({ where: { customerId: customer.userId } })).toBe(0);
  });

  it("quotes every type for the group, says which ones fit, and what the discount would make it", async () => {
    const customer = await createUser();
    const res = await call(
      quoteRide,
      request("POST", "/api/rides/quote", {
        user: customer,
        body: { origin: { lat: -26.2, lng: 28 }, destination: { lat: -26.3, lng: 28.1 }, passengers: 3 },
      })
    );

    expect(res.status).toBe(200);
    const quote = data(res) as {
      passengers: number;
      groupDiscountPercent: number;
      quotes: { vehicleType: string; total: number; perPerson: number; fits: boolean; maxPassengers: number; withGroupDiscount: number | null }[];
    };
    expect(quote.passengers).toBe(3);
    const sedan = quote.quotes.find((q) => q.vehicleType === "SEDAN")!;
    const bakkie = quote.quotes.find((q) => q.vehicleType === "BAKKIE")!;
    expect(sedan.total).toBe(await sedanFareFor(3));
    expect(sedan.fits).toBe(true);
    expect(bakkie).toMatchObject({ fits: false, maxPassengers: 2 });
    const expected = Math.round(sedan.total * (100 - quote.groupDiscountPercent)) / 100;
    expect(sedan.withGroupDiscount).toBeCloseTo(expected, 2);
    // One billed call prices every count the type carries, for the people counter.
    const counts = (sedan as unknown as { byPassengers: { passengers: number; total: number; withGroupDiscount: number | null }[] }).byPassengers;
    expect(counts.map((c) => c.passengers)).toEqual([1, 2, 3, 4]);
    expect(counts[0].withGroupDiscount).toBeNull();
    expect(counts[2]).toMatchObject({ total: sedan.total, withGroupDiscount: sedan.withGroupDiscount });
  });
});

describe("R1: the driver's group discount", () => {
  it("is shown to the customer as soon as the ride is accepted, and our fee is on what is paid", async () => {
    const customer = await createUser();
    const driver = await createDriver();
    await prisma.user.update({ where: { id: customer.userId }, data: { pushToken: "ExponentPushToken[test-group]" } });
    const ride = await createRide(customer.userId, { passengers: 2, fareEstimate: "100.00" });
    const policy = await loadPricingPolicy();

    const accepted = await patch(ride.id, driver, { status: "ACCEPTED", groupDiscount: true });
    expect(accepted.status).toBe(200);

    // The "driver is on the way" screen reads this.
    const seen = data(await read(ride.id, customer));
    const discount = policy.groupDiscountPercent;
    expect(seen.amountDue).toEqual({
      fare: 100,
      discountPercent: discount,
      discount,
      payable: 100 - discount,
    });
    await eventually(() => sentPushes.some((p) => p.data?.rideId === ride.id && p.body.includes("You pay")));
    const push = sentPushes.find((p) => p.data?.rideId === ride.id && p.body.includes("You pay"));
    expect(push?.body).toContain(`R${(100 - discount).toFixed(2)} for 2 people (${discount}% group discount)`);

    const done = await driveToCompletion(ride.id, driver, null);
    expect(Number(done.fareActual)).toBe(100 - discount);
    const fee = await prisma.ledgerEntry.findFirstOrThrow({ where: { kind: "FEE_DUE", sourceType: "RIDE", sourceId: ride.id } });
    // The owner's example at the seeded settings: R100 → R70, and our 30% of it is R21.
    expect(Number(fee.amount)).toBe(Math.round((100 - discount) * policy.platformFeePercent) / 100);
    expect(fee.operatorUserId).toBe(driver.userId);
  });

  it("charges the whole fare when the driver accepts without it", async () => {
    const customer = await createUser();
    const driver = await createDriver();
    const ride = await createRide(customer.userId, { passengers: 2, fareEstimate: "100.00" });
    const policy = await loadPricingPolicy();

    const done = await driveToCompletion(ride.id, driver, { groupDiscount: false });

    expect(done.groupDiscountPercent).toBe(0);
    expect(Number(done.fareActual)).toBe(100);
    const fee = await prisma.ledgerEntry.findFirstOrThrow({ where: { kind: "FEE_DUE", sourceId: ride.id } });
    expect(Number(fee.amount)).toBe(policy.platformFeePercent);
  });

  it("takes its size from the setting in force when given, and keeps it if the setting changes later", async () => {
    const config = await prisma.pricingConfig.upsert({
      where: { name: "Standard Ride" },
      update: {},
      create: { name: "Standard Ride", baseFare: "15", perKmRate: "8", perMinuteRate: "1.5", minimumFare: "25", isActive: true },
    });
    const original = config.groupDiscountPercent;
    try {
      await prisma.pricingConfig.update({ where: { id: config.id }, data: { groupDiscountPercent: 20, isActive: true } });
      const customer = await createUser();
      const driver = await createDriver();
      const ride = await createRide(customer.userId, { passengers: 3, fareEstimate: "150.00" });

      expect((await patch(ride.id, driver, { status: "ACCEPTED", groupDiscount: true })).status).toBe(200);
      await prisma.pricingConfig.update({ where: { id: config.id }, data: { groupDiscountPercent: 50 } });

      expect(data(await read(ride.id, customer)).amountDue).toMatchObject({ discountPercent: 20, payable: 120 });
      await driveToCompletion(ride.id, driver, null);
      expect(Number((await prisma.ride.findUniqueOrThrow({ where: { id: ride.id } })).fareActual)).toBe(120);
    } finally {
      await prisma.pricingConfig.update({ where: { id: config.id }, data: { groupDiscountPercent: original } });
    }
  });

  it("refuses the discount on a ride for one person, and leaves the ride waiting", async () => {
    const customer = await createUser();
    const driver = await createDriver();
    const ride = await createRide(customer.userId);

    const res = await patch(ride.id, driver, { status: "ACCEPTED", groupDiscount: true });

    expect(res.status).toBe(400);
    const after = await prisma.ride.findUniqueOrThrow({ where: { id: ride.id } });
    expect(after.status).toBe("REQUESTED");
    expect(after.driverId).toBeNull();
  });

  it("refuses the discount anywhere but on accepting, so it cannot be added mid-trip", async () => {
    const customer = await createUser();
    const driver = await createDriver();
    const ride = await createRide(customer.userId, { passengers: 2, status: "ACCEPTED", driverId: driver.driverId });

    const res = await patch(ride.id, driver, { status: "DRIVER_ARRIVED", groupDiscount: true });

    expect(res.status).toBe(400);
    expect((await prisma.ride.findUniqueOrThrow({ where: { id: ride.id } })).groupDiscountPercent).toBe(0);
  });

  it("does not let the customer give themselves the discount", async () => {
    const customer = await createUser();
    const ride = await createRide(customer.userId, { passengers: 2 });

    const res = await patch(ride.id, customer, { status: "ACCEPTED", groupDiscount: true });

    expect([403, 404, 409]).toContain(res.status);
    expect((await prisma.ride.findUniqueOrThrow({ where: { id: ride.id } })).groupDiscountPercent).toBe(0);
  });
});

describe("R1: seats on accepting", () => {
  it("refuses a driver whose vehicle has fewer seats than the ride has people", async () => {
    const customer = await createUser();
    const driver = await createDriver(); // a sedan: four seats
    const ride = await createRide(customer.userId, { passengers: 6, vehicleType: "MINIVAN" });

    const res = await patch(ride.id, driver, { status: "ACCEPTED" });

    expect(res.status).toBe(409);
    expect(res.body.error).toContain("This ride is for 6 people");
    expect((await prisma.ride.findUniqueOrThrow({ where: { id: ride.id } })).status).toBe("REQUESTED");
  });

  it("tells drivers how many people a waiting ride is for", async () => {
    // The list shows the 30 oldest waiting rides; earlier suites leave plenty in this database.
    await prisma.ride.updateMany({ where: { status: "REQUESTED" }, data: { status: "CANCELLED", cancelledAt: new Date() } });
    const customer = await createUser();
    const driver = await createDriver();
    const ride = await createRide(customer.userId, { passengers: 3, pickupNote: "Blue gate next to the spaza" });

    const res = await call(availableRides, request("GET", "/api/rides/available", { user: driver }));

    expect(res.status).toBe(200);
    // A plain list, not a page.
    const mine = (res.body.data as Record<string, unknown>[]).find((r) => r.id === ride.id);
    expect(mine?.passengers).toBe(3);
    // The note says where someone lives, like the address: not before a driver accepts.
    expect(res.text).not.toContain("Blue gate");
  });
});

describe("R2: a pickup at the phone's position", () => {
  const name = (user: TestUser | undefined, body: unknown) =>
    call(reverseGeocode, request("POST", "/api/maps/reverse-geocode", { user, body }));

  it("names the point after the nearest place", async () => {
    const customer = await createUser();
    const res = await name(customer, { lat: NAMED_POINT.lat, lng: NAMED_POINT.lng });

    expect(res.status).toBe(200);
    expect(data(res)).toEqual({ lat: NAMED_POINT.lat, lng: NAMED_POINT.lng, formatted: NAMED_POINT.formatted, named: true });
  });

  it("never refuses a point with no name: it keeps the point and says so", async () => {
    const customer = await createUser();
    const res = await name(customer, { lat: -26.3001, lng: 27.9002 });

    expect(res.status).toBe(200);
    expect(data(res)).toEqual({ lat: -26.3001, lng: 27.9002, formatted: "Pinned point -26.30010, 27.90020", named: false });
  });

  it("does not look up a point outside South Africa", async () => {
    const customer = await createUser();
    const before = reverseGeocodeCalls.length;

    const res = await name(customer, { lat: 51.5, lng: -0.12 });

    expect(res.status).toBe(200);
    expect(data(res).named).toBe(false);
    expect(reverseGeocodeCalls.length).toBe(before);
  });

  it("asks Maps once for the same spot, then answers from the cache", async () => {
    const customer = await createUser();
    const before = reverseGeocodeCalls.length;
    await name(customer, { lat: NAMED_POINT.lat, lng: NAMED_POINT.lng });
    await name(customer, { lat: NAMED_POINT.lat, lng: NAMED_POINT.lng });
    expect(reverseGeocodeCalls.length).toBe(before + 1);
  });

  it("answers 401 without a token, and 503 without Maps, like every other Maps route", async () => {
    expect((await name(undefined, { lat: -26.2, lng: 28 })).status).toBe(401);
    delete process.env.GOOGLE_MAPS_SERVER_KEY;
    const customer = await createUser();
    expect((await name(customer, { lat: -26.2, lng: 28 })).status).toBe(503);
  });

  it("counts against the account's Maps limit (RD-13)", async () => {
    const customer = await createUser();
    const statuses: number[] = [];
    for (let i = 0; i <= 20; i++) statuses.push((await name(customer, { lat: -26.3 - i / 1000, lng: 27.9 })).status);
    expect(statuses.slice(0, 20).every((s) => s === 200)).toBe(true);
    expect(statuses[20]).toBe(429);
  });

  it("books from the unnamed point with the customer's note, shown to the customer and the driver who accepts", async () => {
    const customer = await createUser();
    const driver = await createDriver();

    const res = await book(customer, {
      pickupAddress: "Pinned point -26.30010, 27.90020",
      pickupLat: -26.3001,
      pickupLng: 27.9002,
      pickupNote: "  Blue gate next to the spaza  ",
    });
    expect(res.status).toBe(201);
    const id = data(res).id as string;
    expect(data(res).pickupNote).toBe("Blue gate next to the spaza");

    expect((await patch(id, driver, { status: "ACCEPTED" })).status).toBe(200);
    expect(data(await read(id, driver)).pickupNote).toBe("Blue gate next to the spaza");
  });

  it("refuses a note longer than a driver can read at a glance", async () => {
    const customer = await createUser();
    const res = await book(customer, { pickupNote: "x".repeat(141) });
    expect(res.status).toBe(400);
  });
});
