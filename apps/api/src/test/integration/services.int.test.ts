import { afterAll, afterEach, describe, expect, it } from "@jest/globals";
import { servicesOn, setService, type Service } from "@ride/db/services";
import { GET as services } from "@/app/api/services/route";
import { POST as bookRide } from "@/app/api/rides/route";
import { POST as quoteRide } from "@/app/api/rides/quote/route";
import { PATCH as patchRide } from "@/app/api/rides/[id]/route";
import { GET as listEvents } from "@/app/api/events/route";
import { POST as askForSeat } from "@/app/api/events/[slug]/trip-requests/route";
import { GET as forYou } from "@/app/api/suggestions/for-you/route";
import { prisma as apiPrisma } from "@/lib/prisma";
import { portalClient } from "./errand-helpers";
import { auditRows, call, createDriver, createEvent, createPickupPoint, createRide, createUser, data, prisma, request } from "./helpers";

/** Rides and event trips each behind a switch the owner turns (ADR 0024). The suite starts with both on. */

const portal = portalClient();
const put = (service: Service, isOn: boolean) => prisma.serviceSwitch.update({ where: { service }, data: { isOn } });

afterEach(async () => {
  await prisma.serviceSwitch.updateMany({ data: { isOn: true } });
});
afterAll(async () => {
  await Promise.all([prisma.$disconnect(), portal.$disconnect()]);
});

const TRIP = {
  pickupAddress: "1 Test Street", pickupLat: -26.2, pickupLng: 28.04,
  dropoffAddress: "2 Test Street", dropoffLat: -26.21, dropoffLng: 28.05, vehicleType: "SEDAN",
};

describe("rides switched off", () => {
  it("refuses a booking and a quote before spending a Maps call, and leaves no ride", async () => {
    await put("RIDES", false);
    const user = await createUser();
    const booked = await call(bookRide, request("POST", "/api/rides", { user, body: TRIP }));
    const quoted = await call(quoteRide, request("POST", "/api/rides/quote", { user, body: {
      origin: { lat: -26.2, lng: 28.04 }, destination: { lat: -26.21, lng: 28.05 },
    } }));
    for (const res of [booked, quoted]) {
      expect(res.status).toBe(409);
      expect(res.text).toContain("Rides are not open yet");
    }
    expect(await prisma.ride.count({ where: { customerId: user.userId } })).toBe(0);
    // `chargeMaps` counts per account.
    expect(await prisma.rateCounter.count({ where: { key: { contains: user.userId } } })).toBe(0);
  });

  it("gets past the switch when it is on", async () => {
    const user = await createUser();
    const res = await call(bookRide, request("POST", "/api/rides", { user, body: TRIP }));
    expect(res.text).not.toContain("not open yet");
  });

  it("lets a ride already running finish", async () => {
    const driver = await createDriver();
    const customer = await createUser();
    const ride = await createRide(customer.userId, { status: "IN_PROGRESS", driverId: driver.driverId });
    await put("RIDES", false);
    const res = await call(patchRide, request("PATCH", `/api/rides/${ride.id}`, { user: driver, body: { status: "COMPLETED" } }), { id: ride.id });
    expect(res.status).toBe(200);
  });

  it("offers no ride to work", async () => {
    await put("RIDES", false);
    const user = await createUser();
    await prisma.user.update({ where: { id: user.userId }, data: { marketingConsentAt: new Date() } });
    expect(data(await call(forYou, request("GET", "/api/suggestions/for-you", { user })))).toMatchObject({ marketingConsent: true, rideToWork: null });
  });
});

describe("event trips switched off", () => {
  it("lists no event and refuses a seat", async () => {
    const event = await createEvent();
    const point = await createPickupPoint();
    const user = await createUser();
    expect((await call(listEvents, request("GET", "/api/events"))).text).toContain(event.slug);
    await put("EVENT_TRIPS", false);
    expect((await call(listEvents, request("GET", "/api/events"))).text).not.toContain(event.slug);
    const res = await call(askForSeat, request("POST", `/api/events/${event.slug}/trip-requests`, {
      user, body: { pickupPointId: point.id, seats: 1, pricePerSeat: 200, direction: "TO_EVENT" },
    }), { slug: event.slug });
    expect(res.status).toBe(409);
    expect(res.text).toContain("Event trips are not open yet");
    expect(await prisma.tripRequest.count({ where: { customerId: user.userId } })).toBe(0);
  });
});

describe("the switch itself", () => {
  it("is told to anyone, signed in or not", async () => {
    await put("RIDES", false);
    expect(data(await call(services, request("GET", "/api/services")))).toEqual({ rides: false, eventTrips: true });
  });

  it("is off when its row is missing", async () => {
    await expect(servicesOn({ serviceSwitch: { findMany: async () => [] } } as never)).resolves.toEqual({ RIDES: false, EVENT_TRIPS: false });
  });

  it("is turned by an admin through the portal, with one audit row for a real change", async () => {
    const admin = await createUser("ADMIN");
    const actor = { userId: admin.userId, role: "ADMIN" };
    const before = (await auditRows("RIDES")).length;
    expect(await portal.$transaction((tx) => setService(tx, "RIDES", false, actor))).toBe(true);
    expect(await portal.$transaction((tx) => setService(tx, "RIDES", false, actor))).toBe(false);
    expect((await servicesOn(apiPrisma)).RIDES).toBe(false);
    expect((await auditRows("RIDES")).length).toBe(before + 1);
  });

  it("cannot be turned by the API, or gain a row from either service", async () => {
    await expect(apiPrisma.serviceSwitch.updateMany({ data: { isOn: true } })).rejects.toThrow(/denied/i);
    await expect(portal.serviceSwitch.createMany({ data: [{ service: "RIDES" }] })).rejects.toThrow(/denied/i);
  });
});
