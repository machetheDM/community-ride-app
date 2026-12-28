import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";
import { randomInt } from "node:crypto";
import { setReviewAccounts } from "@ride/db/review-accounts";
import { jobsBetween } from "@ride/db/owner";
import { TERMS_VERSION } from "@ride/db/terms";
import { POST as requestOtp } from "@/app/api/auth/request-otp/route";
import { POST as verifyOtpRoute } from "@/app/api/auth/verify-otp/route";
import { POST as deleteAccount } from "@/app/api/account/delete/route";
import { GET as availableRides } from "@/app/api/rides/available/route";
import { PATCH as patchRide } from "@/app/api/rides/[id]/route";
import { POST as placeOrder } from "@/app/api/orders/route";
import { POST as sendErrand } from "@/app/api/errands/route";
import { POST as askForSeats } from "@/app/api/events/[slug]/trip-requests/route";
import { GET as openTrips } from "@/app/api/group-trips/available/route";
import { call, createDriver, createEvent, createPickupPoint, createProduct, createRide, createStore, createUser, data, prisma, request, type TestUser } from "./helpers";

/**
 * Google's app reviewers against the real routes, as `ride_api` (ADR 0022, threat model RV-1 to
 * RV-6): they get in with a fixed code, finish a ride between their own two accounts, and never
 * meet a real customer, driver, shop or passenger.
 */

const CODE = "705526";
const env = process.env as Record<string, string | undefined>;
const number = () => `099${String(randomInt(0, 1_000_000)).padStart(6, "0")}`;
let typed: { customer: string; driver: string };
let customer: TestUser;
let driver: TestUser;

const setting = () => `${typed.customer},${typed.driver}`;

async function account(typedNumber: string, role: "CUSTOMER" | "DRIVER"): Promise<TestUser> {
  const user = await prisma.user.findUniqueOrThrow({ where: { phone: `+27${typedNumber}` } });
  await prisma.termsAcceptance.createMany({ data: [{ userId: user.id, version: TERMS_VERSION, app: "customer" }], skipDuplicates: true });
  return { userId: user.id, phone: user.phone, role, name: user.name };
}

/** A signed-out request from an address of its own, so these tests never meet the per-address limit. */
function post(path: string, body: unknown) {
  const req = request("POST", path, { body });
  req.headers.set("x-forwarded-for", `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`);
  return req;
}
const send = (phone: string) => call(requestOtp, post("/api/auth/request-otp", { phone }));
const verify = (phone: string, code = CODE) => call(verifyOtpRoute, post("/api/auth/verify-otp", { phone, code }));
async function waiting(as: TestUser): Promise<string[]> {
  const res = await call(availableRides, request("GET", "/api/rides/available", { user: as }));
  expect(res.status).toBe(200);
  return (res.body.data as { id: string }[]).map((r) => r.id);
}
const move = (id: string, user: TestUser, status: string) => call(patchRide, request("PATCH", `/api/rides/${id}`, { user, body: { status } }), { id });
const goOnline = () => prisma.driver.update({ where: { userId: driver.userId }, data: { isOnline: true, currentLat: -26.2, currentLng: 28.04 } });

beforeAll(async () => {
  typed = { customer: number(), driver: number() };
  expect(await setReviewAccounts(prisma, setting().replace(",", "/"))).toMatchObject({ ok: true });
  customer = await account(typed.customer, "CUSTOMER");
  driver = await account(typed.driver, "DRIVER");
});

beforeEach(() => {
  env.REVIEW_SIGN_IN = `${setting()}:${CODE}`;
});

afterAll(async () => {
  delete env.REVIEW_SIGN_IN;
  await prisma.$disconnect();
});

describe("signing in", () => {
  it("lets a reviewer in with the fixed code, with no SMS counted", async () => {
    const sent = async () => (await prisma.smsDailyCount.aggregate({ _sum: { sent: true } }))._sum.sent ?? 0;
    const before = await sent();
    expect((await send(typed.driver)).status).toBe(200);
    const res = await verify(typed.driver);
    expect(res.status).toBe(200);
    expect(data(res).user).toMatchObject({ id: driver.userId, role: "DRIVER" });
    expect(await sent()).toBe(before);
  });

  it("never says the code in its answer", async () => {
    expect((await send(typed.customer)).text).not.toContain(CODE);
  });

  it("refuses the same number and code once the switch is off, even with a code waiting", async () => {
    await send(typed.customer);
    delete env.REVIEW_SIGN_IN;
    expect((await send(typed.customer)).status).toBe(400);
    expect((await verify(typed.customer)).status).toBe(400);
  });
});

describe("a world of their own (RV-3)", () => {
  it("shows a review ride to the review driver and to no real driver, and the other way round", async () => {
    await goOnline();
    const realDriver = await createDriver();
    const realCustomer = await createUser();
    const reviewRide = await createRide(customer.userId);
    const realRide = await createRide(realCustomer.userId);
    // The list is the thirty that waited longest, and other files leave rides waiting in this database.
    await prisma.ride.updateMany({ where: { id: { in: [reviewRide.id, realRide.id] } }, data: { createdAt: new Date(0) } });

    const reviewerSees = await waiting(driver);
    expect(reviewerSees).toContain(reviewRide.id);
    expect(reviewerSees).not.toContain(realRide.id);
    const driverSees = await waiting(realDriver);
    expect(driverSees).toContain(realRide.id);
    expect(driverSees).not.toContain(reviewRide.id);
    // Asking for rides is what records that a driver is online. A reviewer is not one of ours.
    expect(await prisma.onlinePeriod.count({ where: { userId: realDriver.userId } })).toBe(1);
    expect(await prisma.onlinePeriod.count({ where: { userId: driver.userId } })).toBe(0);

    // Knowing the id is no way round it.
    expect((await move(realRide.id, driver, "ACCEPTED")).status).toBe(409);
    expect((await move(reviewRide.id, realDriver, "ACCEPTED")).status).toBe(409);
    await prisma.ride.updateMany({ where: { id: { in: [reviewRide.id, realRide.id] } }, data: { status: "CANCELLED" } });
  });

  it("runs a whole ride, with no fee owed and nothing in the owner's figures", async () => {
    await goOnline();
    const ride = await createRide(customer.userId);
    for (const step of ["ACCEPTED", "DRIVER_ARRIVED", "IN_PROGRESS", "COMPLETED"]) {
      expect((await move(ride.id, driver, step)).status).toBe(200);
    }
    expect(await prisma.ledgerEntry.count({ where: { operatorUserId: driver.userId } })).toBe(0);
    const jobs = await jobsBetween(prisma, new Date(Date.now() - 60_000), new Date(Date.now() + 60_000));
    expect(jobs.map((j) => j.id)).not.toContain(ride.id);
  });
});

describe("nothing reaches a real shop or passenger (RV-4)", () => {
  it("stops an order, a pharmacy order and a seat on a trip", async () => {
    const store = await createStore();
    const product = await createProduct(store.storeId);
    const event = await createEvent();
    const point = await createPickupPoint();
    const { slug } = await prisma.event.findFirstOrThrow({ where: { id: event.id }, select: { slug: true } });
    const place = { deliveryAddress: "12 Test Street", deliveryLat: -26.2, deliveryLng: 28.04 };
    const ask = (body: unknown) => request("POST", "/api/test", { user: customer, body });

    const answers = [
      await call(placeOrder, ask({ storeId: store.storeId, items: [{ productId: product.id, quantity: 1 }], paymentMethod: "CASH", ...place })),
      await call(sendErrand, ask({ kind: "PHARMACY", request: "Test plasters", needsPrescription: false, ...place })),
      await call(askForSeats, ask({ direction: "TO_EVENT", pickupPointId: point.id, seats: 1, pricePerSeat: 500 }), { slug }),
    ];
    for (const res of answers) {
      expect(res.text).toContain("This is a review account");
      expect(res.status).toBe(403);
    }
    expect(await prisma.order.count({ where: { customerId: customer.userId } })).toBe(0);
    expect(await prisma.errand.count({ where: { customerId: customer.userId } })).toBe(0);
    expect(await prisma.tripRequest.count({ where: { customerId: customer.userId } })).toBe(0);
  });

  it("shows the review driver no group trips", async () => {
    const res = await call(openTrips, request("GET", "/api/group-trips/available", { user: driver }));
    expect(data(res)).toMatchObject({ trips: [], standing: { refusal: expect.stringContaining("review account") } });
  });
});

describe("the job that opens and closes them (RV-5)", () => {
  it("refuses a real number", async () => {
    expect(await setReviewAccounts(prisma, "0821234567/0831234567")).toMatchObject({ ok: false });
  });

  it("keeps the review driver when a reviewer tries to delete it", async () => {
    // Its own numbers: the tests above have used some of the shared ones' sign-in codes.
    const old = typed;
    typed = { customer: number(), driver: number() };
    env.REVIEW_SIGN_IN = `${setting()}:${CODE}`;
    expect(await setReviewAccounts(prisma, setting().replace(",", "/"))).toMatchObject({ ok: true, closed: 2 });

    // The numbers it replaced are closed, and their sessions with them.
    const retired = await prisma.user.findMany({ where: { phone: { in: [`+27${old.customer}`, `+27${old.driver}`] } } });
    expect(retired.map((u) => u.isActive)).toEqual([false, false]);
    expect((await call(availableRides, request("GET", "/api/rides/available", { user: driver }))).status).toBe(401);

    await send(typed.driver);
    const kept = await call(deleteAccount, post("/api/account/delete", { phone: typed.driver, code: CODE }));
    expect(kept.status).toBe(409);
    expect(await prisma.user.count({ where: { phone: `+27${typed.driver}`, isActive: true } })).toBe(1);

    await send(typed.customer);
    const gone = await call(deleteAccount, post("/api/account/delete", { phone: typed.customer, code: CODE }));
    expect(gone.status).toBe(200);

    // The next reviewer still gets in: a new account is made, as for anyone.
    await send(typed.customer);
    expect((await verify(typed.customer)).status).toBe(200);
  });

  it("closes them all with \"off\"", async () => {
    expect(await setReviewAccounts(prisma, "off")).toMatchObject({ ok: true, open: [] });
    expect(await prisma.user.count({ where: { phone: { startsWith: "+27099" }, isActive: true } })).toBe(0);
  });
});
