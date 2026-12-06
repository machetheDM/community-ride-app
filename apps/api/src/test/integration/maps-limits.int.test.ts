import { afterAll, describe, expect, it } from "@jest/globals";
import { NextRequest } from "next/server";
import { POST as geocode } from "@/app/api/maps/geocode/route";
import { POST as bookRide } from "@/app/api/rides/route";
import { mapsLimiter } from "@/lib/rate-limit";
import { call, createUser, prisma, request, type TestUser } from "./helpers";

/**
 * Threat model RD-13: one account running up the Maps bill. The suite has no
 * Maps key, so every call that gets past the limits answers 503 and nothing is
 * billed; a 429 is the limit refusing first. On the code before December 2026,
 * booking had no Maps limit and the /api/maps limits keyed on the address, so
 * every test here but the control failed.
 */

afterAll(async () => {
  await prisma.$disconnect();
});

const PER_MINUTE = 20;

/** The same signed request, from another address each time. */
function from(address: string, req: NextRequest): NextRequest {
  const headers = new Headers(req.headers);
  headers.set("x-forwarded-for", address);
  return new NextRequest(req, { headers });
}

const geocodeAs = (user: TestUser, address: string) =>
  call(geocode, from(address, request("POST", "/api/maps/geocode", { user, body: { address: "1 Main Road, Testville" } })));

const pointed = {
  pickupAddress: "1 A St, Testville",
  pickupLat: -26.2,
  pickupLng: 28,
  dropoffAddress: "2 B St, Elsewhere",
  dropoffLat: -26.3,
  dropoffLng: 28.1,
};

describe("RD-13: Maps limits key on the account", () => {
  it("holds one account to its limit however many addresses it calls from", async () => {
    const user = await createUser();

    const statuses: number[] = [];
    for (let i = 0; i <= PER_MINUTE; i++) statuses.push((await geocodeAs(user, `198.51.100.${i + 1}`)).status);

    expect(statuses.slice(0, PER_MINUTE).every((s) => s === 503)).toBe(true);
    expect(statuses[PER_MINUTE]).toBe(429);
  });

  it("does not make other accounts behind the same address share one allowance", async () => {
    // The control: many phones share a carrier address in South Africa.
    const first = await createUser();
    const second = await createUser();
    for (let i = 0; i <= PER_MINUTE; i++) await geocodeAs(first, "203.0.113.50");

    expect((await geocodeAs(first, "203.0.113.50")).status).toBe(429);
    expect((await geocodeAs(second, "203.0.113.50")).status).toBe(503);
  });
});

describe("RD-13: booking is under the Maps limit", () => {
  it("counts the route call of every booking, and refuses past the limit before calling", async () => {
    const customer = await createUser();
    const book = () => call(bookRide, request("POST", "/api/rides", { user: customer, body: pointed }));

    const statuses: number[] = [];
    for (let i = 0; i <= PER_MINUTE; i++) statuses.push((await book()).status);

    expect(statuses.slice(0, PER_MINUTE).every((s) => s === 503)).toBe(true);
    expect(statuses[PER_MINUTE]).toBe(429);
    expect(await prisma.ride.count({ where: { customerId: customer.userId } })).toBe(0);
  });

  it("counts a geocode for each end the app sent no point for", async () => {
    const customer = await createUser();
    const unpointed = { pickupAddress: "1 A St, Testville", dropoffAddress: "2 B St, Elsewhere" };
    const book = () => call(bookRide, request("POST", "/api/rides", { user: customer, body: unpointed }));

    // Three calls a booking (two geocodes and the route): six bookings make 18,
    // the seventh would make 21.
    for (let i = 0; i < 6; i++) expect((await book()).status).toBe(503);
    expect((await book()).status).toBe(429);
  });

  it("shares the account's allowance with /api/maps", async () => {
    const customer = await createUser();
    for (let i = 0; i < PER_MINUTE; i++) mapsLimiter.hit(customer.userId);

    const res = await call(bookRide, request("POST", "/api/rides", { user: customer, body: pointed }));

    expect(res.status).toBe(429);
  });
});
