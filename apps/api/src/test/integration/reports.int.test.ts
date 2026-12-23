import { afterAll, describe, expect, it } from "@jest/globals";
import { decryptField } from "@ride/db/crypto";
import { PLATE_WINDOW_HOURS, REPORTS_PER_DAY } from "@ride/db/reports";
import { POST as requestSeats } from "@/app/api/events/[slug]/trip-requests/route";
import { GET as myRequests } from "@/app/api/trip-requests/route";
import { POST as reportSeat } from "@/app/api/trip-requests/[id]/report/route";
import { POST as reportRide } from "@/app/api/rides/[id]/report/route";
import { GET as myReports } from "@/app/api/reports/mine/route";
import { GET as available } from "@/app/api/group-trips/available/route";
import { POST as accept } from "@/app/api/group-trips/[id]/accept/route";
import { GET as share } from "@/app/api/trips/share/[token]/route";
import {
  auditRows,
  call,
  createDriver,
  createEvent,
  createOperator,
  createPickupPoint,
  createRide,
  createUser,
  data,
  prisma,
  request,
  type TestDriver,
  type TestUser,
} from "./helpers";

/**
 * Threat model PL-4 against a real Postgres: who may report whom (decided from
 * the database), one report per trip, the daily cap, that a report alone pauses
 * nobody, and the plate shown only near departure.
 */

afterAll(async () => {
  await prisma.$disconnect();
});

const NOTE = "Drove at 140 on the R40 and would not slow down.";

const fileOnSeat = (user: TestUser, requestId: string, body: Record<string, unknown> = { category: "UNSAFE_DRIVING", note: NOTE }) =>
  call(reportSeat, request("POST", `/api/trip-requests/${requestId}/report`, { user, body }), { id: requestId });
const fileOnRide = (user: TestUser, rideId: string, body: Record<string, unknown>) =>
  call(reportRide, request("POST", `/api/rides/${rideId}/report`, { user, body }), { id: rideId });
const myList = async (user: TestUser) =>
  (await call(myRequests, request("GET", "/api/trip-requests", { user }))).body.data as Record<string, unknown>[];

/** A passenger with a seat on a trip an operator has booked, a week from now. */
async function bookedSeat() {
  const event = await createEvent();
  const point = await createPickupPoint();
  const passenger = await createUser();
  const asked = await call(
    requestSeats,
    request("POST", `/api/events/${event.slug}/trip-requests`, { user: passenger, body: { pickupPointId: point.id, seats: 1, pricePerSeat: 30 } }),
    { slug: event.slug }
  );
  expect(asked.status).toBe(201);
  const requestId = data(asked).id as string;
  const { groupTripId } = await prisma.tripRequest.findUniqueOrThrow({ where: { id: requestId } });
  const operator = await createOperator();
  const booked = await call(accept, request("POST", `/api/group-trips/${groupTripId}/accept`, { user: operator }), { id: groupTripId as string });
  expect(booked.status).toBe(200);
  return { passenger, operator, requestId, tripId: groupTripId as string };
}

describe("PL-4: the plate near departure", () => {
  it("withholds the plate until two hours before departure, on the passenger's screen and the share link alike", async () => {
    const { passenger, operator, tripId } = await bookedSeat();
    const plate = (await prisma.vehicle.findFirstOrThrow({ where: { driverId: operator.driverId } })).licensePlate;

    // Five hours out: the operator's first name and the vehicle, not its plate.
    const departAt = new Date(Date.now() + 5 * 3_600_000);
    await prisma.groupTrip.update({ where: { id: tripId }, data: { departAt } });
    const early = (await myList(passenger))[0];
    const earlyOperator = early.operator as { vehicle: { make: string; licensePlate: string | null }; plateShownFrom: string };
    expect(earlyOperator.vehicle.make).toBe("Testmake");
    expect(earlyOperator.vehicle.licensePlate).toBeNull();
    expect(new Date(earlyOperator.plateShownFrom).getTime()).toBe(departAt.getTime() - PLATE_WINDOW_HOURS * 3_600_000);

    const token = (early.sharePath as string).split("/").pop() as string;
    const sharedEarly = await call(share, request("GET", `/api/trips/share/${token}`), { token });
    expect(sharedEarly.status).toBe(200);
    expect(sharedEarly.text).not.toContain(plate);

    // Ninety minutes out: inside the window, both show it.
    await prisma.groupTrip.update({ where: { id: tripId }, data: { departAt: new Date(Date.now() + 90 * 60_000) } });
    const near = (await myList(passenger))[0];
    expect((near.operator as { vehicle: { licensePlate: string } }).vehicle.licensePlate).toBe(plate);
    const sharedNear = await call(share, request("GET", `/api/trips/share/${token}`), { token });
    expect(sharedNear.text).toContain(plate);
  });
});

describe("PL-4: who may report", () => {
  it("refuses anyone not on the trip, with the same 404 as a missing id, audits it, and stores nothing", async () => {
    const { requestId } = await bookedSeat();

    const stranger = await createUser();
    const otherOperator = await createOperator();
    expect((await fileOnSeat(stranger, requestId)).status).toBe(404);
    expect((await fileOnSeat(otherOperator, requestId, { category: "HARASSMENT", note: NOTE })).status).toBe(404);
    expect((await fileOnSeat(stranger, "no-such-request")).status).toBe(404);

    const refusals = (await auditRows(requestId)).filter((a) => a.action === "report.file.refused");
    expect(refusals).toHaveLength(2);
    expect(await prisma.tripReport.count({ where: { tripRequestId: requestId } })).toBe(0);
  });

  it("refuses a stranger on a ride, and a ride customer before any driver has accepted", async () => {
    const customer = await createUser();
    const lonely = await createRide(customer.userId);
    expect((await fileOnRide(customer, lonely.id, { category: "OTHER", note: NOTE })).status).toBe(409);

    const driver = await createDriver();
    const ride = await createRide(customer.userId, { status: "ACCEPTED", driverId: driver.driverId });
    expect((await fileOnRide(await createUser(), ride.id, { category: "OTHER", note: NOTE })).status).toBe(404);
    expect((await fileOnRide(await createDriver(), ride.id, { category: "OTHER", note: NOTE })).status).toBe(404);
  });

  it("lets a booked passenger report the operator once, with the note encrypted and kept out of the audit log", async () => {
    const { passenger, operator, requestId, tripId } = await bookedSeat();

    const res = await fileOnSeat(passenger, requestId);
    expect(res.status).toBe(201);
    expect(data(res)).toMatchObject({ category: "UNSAFE_DRIVING", status: "RECEIVED", tripRequestId: requestId });
    expect(res.text).not.toContain(operator.userId);
    expect(res.text).not.toContain(NOTE);

    const row = await prisma.tripReport.findFirstOrThrow({ where: { tripRequestId: requestId } });
    expect(row).toMatchObject({ side: "PASSENGER", reportedUserId: operator.userId, groupTripId: tripId, status: "OPEN", holdsOperator: false });
    expect(row.noteEnc).not.toContain("R40");
    expect(decryptField(row.noteEnc as string)).toBe(NOTE);

    const audit = (await auditRows(row.id)).find((a) => a.action === "report.file");
    expect(audit).toBeDefined();
    expect(JSON.stringify(audit?.detail)).not.toContain("R40");

    expect((await fileOnSeat(passenger, requestId)).status).toBe(409);
  });

  it("refuses a passenger whose trip has no operator yet", async () => {
    const event = await createEvent();
    const point = await createPickupPoint();
    const passenger = await createUser();
    const asked = await call(
      requestSeats,
      request("POST", `/api/events/${event.slug}/trip-requests`, { user: passenger, body: { pickupPointId: point.id, seats: 1, pricePerSeat: 30 } }),
      { slug: event.slug }
    );
    expect((await fileOnSeat(passenger, data(asked).id as string)).status).toBe(409);
  });

  it("lets the trip's operator report a passenger, but not with a passenger's categories", async () => {
    const { passenger, operator, requestId } = await bookedSeat();

    expect((await fileOnSeat(operator, requestId, { category: "WRONG_VEHICLE", note: NOTE })).status).toBe(400);
    const res = await fileOnSeat(operator, requestId, { category: "HARASSMENT", note: "Shouted at the other passengers all the way." });
    expect(res.status).toBe(201);
    const row = await prisma.tripReport.findFirstOrThrow({ where: { reporterUserId: operator.userId } });
    expect(row).toMatchObject({ side: "OPERATOR", reportedUserId: passenger.userId });
  });

  it("lets a ride's customer and its driver report each other", async () => {
    const customer = await createUser();
    const driver = await createDriver();
    const ride = await createRide(customer.userId, { status: "COMPLETED", driverId: driver.driverId });

    expect((await fileOnRide(customer, ride.id, { category: "PAYMENT_DISPUTE", note: "Asked for R150 on an R85 fare." })).status).toBe(201);
    expect((await fileOnRide(driver, ride.id, { category: "PAYMENT_DISPUTE", note: "Left without paying the fare." })).status).toBe(201);

    const rows = await prisma.tripReport.findMany({ where: { rideId: ride.id }, orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => [r.side, r.reportedUserId])).toEqual([
      ["PASSENGER", driver.userId],
      ["OPERATOR", customer.userId],
    ]);
  });
});

describe("PL-4: limits, and what a report does not do", () => {
  it(`caps an account at ${REPORTS_PER_DAY} reports a day, counted in the database`, async () => {
    const customer = await createUser();
    const driver = await createDriver();
    for (let i = 0; i < REPORTS_PER_DAY; i++) {
      const ride = await createRide(customer.userId, { status: "COMPLETED", driverId: driver.driverId });
      await prisma.tripReport.create({
        data: { reporterUserId: customer.userId, reportedUserId: driver.userId, side: "PASSENGER", rideId: ride.id, category: "OTHER", noteEnc: "x" },
      });
    }
    const next = await createRide(customer.userId, { status: "COMPLETED", driverId: driver.driverId });
    const res = await fileOnRide(customer, next.id, { category: "OTHER", note: NOTE });
    expect(res.status).toBe(429);
    expect(await prisma.tripReport.count({ where: { rideId: next.id } })).toBe(0);
  });

  it("does not pause the reported operator; an admin's hold does, and lifting it restores them", async () => {
    const { passenger, operator, requestId } = await bookedSeat();
    const standing = async (who: TestDriver) =>
      (data(await call(available, request("GET", "/api/group-trips/available", { user: who }))).standing as { refusal: string | null }).refusal;

    expect((await fileOnSeat(passenger, requestId)).status).toBe(201);
    expect(await standing(operator)).toBeNull();

    const report = await prisma.tripReport.findFirstOrThrow({ where: { tripRequestId: requestId } });
    await prisma.tripReport.update({ where: { id: report.id }, data: { holdsOperator: true } });
    expect(await standing(operator)).toMatch(/paused while our team reviews a report/);

    await prisma.tripReport.update({ where: { id: report.id }, data: { holdsOperator: false } });
    expect(await standing(operator)).toBeNull();
  });

  it("lists a reporter's own reports as received, without the outcome or the other person", async () => {
    const { passenger, operator, requestId } = await bookedSeat();
    await fileOnSeat(passenger, requestId);
    await prisma.tripReport.updateMany({ where: { tripRequestId: requestId }, data: { status: "UPHELD", resolutionNote: "Spoke to the operator", resolvedAt: new Date() } });

    const res = await call(myReports, request("GET", "/api/reports/mine", { user: passenger }));
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([expect.objectContaining({ tripRequestId: requestId, status: "REVIEWED" })]);
    expect(res.text).not.toContain("UPHELD");
    expect(res.text).not.toContain("Spoke to the operator");
    expect(res.text).not.toContain(operator.userId);

    // The person reported sees nothing of it.
    const theirs = await call(myReports, request("GET", "/api/reports/mine", { user: operator }));
    expect(theirs.body.data).toEqual([]);
  });
});
