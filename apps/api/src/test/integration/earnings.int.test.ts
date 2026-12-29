import { afterAll, describe, expect, it } from "@jest/globals";
import { GET as getEarnings } from "@/app/api/operators/me/earnings/route";
import { call, createEvent, createOperator, createOrder, createPickupPoint, createRide, createRider, createStore, createUser, data, prisma, request, type TestUser } from "./helpers";

/** What an operator took, by day (GET /api/operators/me/earnings). Their own finished jobs, and nobody else's. */
afterAll(async () => {
  await prisma.$disconnect();
});

const earnings = (user?: TestUser) => call(getEarnings, request("GET", "/api/operators/me/earnings", { user }));

describe("earnings", () => {
  it("adds a rider's delivery fees, and leaves out unfinished ones and other riders'", async () => {
    const [rider, other] = [await createRider(), await createRider()];
    const { storeId } = await createStore();
    const customer = await createUser();
    const at = new Date();
    for (const [riderId, status] of [[rider.riderId, "DELIVERED"], [rider.riderId, "DELIVERED"], [rider.riderId, "FAILED"], [other.riderId, "DELIVERED"]] as const) {
      const order = await createOrder(customer.userId, storeId, { status: "OUT_FOR_DELIVERY", riderId, deliveryStatus: status });
      if (status === "DELIVERED") await prisma.delivery.update({ where: { id: order.delivery!.id }, data: { deliveredAt: at } });
    }

    const res = await earnings(rider);

    expect(res.status).toBe(200);
    expect(data(res).today).toEqual({ amount: 30, jobs: 2 });
    expect(data(res).days).toHaveLength(7);
    // Sums only: nothing about who ordered or where it went.
    expect(res.text).not.toContain(customer.name);
    expect(res.text).not.toContain("Test Street");
  });

  it("adds a driver's fares as paid, and the seats that boarded on an event trip", async () => {
    const driver = await createOperator();
    const customer = await createUser();
    const ride = await createRide(customer.userId, { status: "COMPLETED", driverId: driver.driverId, fareEstimate: "80.00" });
    // R80 with the group discount given: what the passengers paid counts, not the fare before it.
    await prisma.ride.update({ where: { id: ride.id }, data: { fareActual: "56.00", completedAt: new Date() } });
    await createRide(customer.userId, { status: "CANCELLED", driverId: driver.driverId });

    const event = await createEvent();
    const pickup = await createPickupPoint();
    const trip = await prisma.groupTrip.create({
      data: { eventId: event.id, pickupPointId: pickup.id, departAt: new Date(), status: "COMPLETED", driverId: driver.driverId, completedAt: new Date() },
    });
    for (const [status, seats] of [["COMPLETED", 2], ["NO_SHOW", 3]] as const) {
      const passenger = await createUser();
      await prisma.tripRequest.create({
        data: { eventId: event.id, customerId: passenger.userId, pickupPointId: pickup.id, seats, pricePerSeat: "40.00", status, groupTripId: trip.id },
      });
    }

    expect(data(await earnings(driver)).today).toEqual({ amount: 136, jobs: 2 });
  });

  it("is for drivers and riders only", async () => {
    expect((await earnings()).status).toBe(401);
    expect((await earnings(await createUser())).status).toBe(403);
    expect((await earnings(await createUser("ERRAND_AGENT"))).status).toBe(403);
  });
});
