import { afterAll, beforeEach, describe, expect, it } from "@jest/globals";
import { alertOrderStep, cancelOrder } from "@ride/db/order-moves";
import { POST as acceptDelivery } from "@/app/api/deliveries/[id]/accept/route";
import { PATCH as patchDelivery } from "@/app/api/deliveries/[id]/status/route";
import { PATCH as patchOrder } from "@/app/api/orders/[id]/status/route";
import { PATCH as patchRider } from "@/app/api/riders/me/route";
import { __resetRiderNear } from "@/lib/rider-near";
import { sentPushes } from "./fakes/notifications";
import { auditRows, call, createOrder, createRider, createStore, createUser, prisma, request, type TestUser } from "./helpers";

/** An alert at every step of a delivery, and what a cancel does to a rider already on the way. */

afterAll(async () => {
  await prisma.$disconnect();
});
beforeEach(() => {
  sentPushes.length = 0;
  __resetRiderNear();
});

const setOrder = (id: string, user: TestUser, status: string, cancelReason?: string) =>
  call(patchOrder, request("PATCH", `/api/orders/${id}/status`, { user, body: { status, ...(cancelReason ? { cancelReason } : {}) } }), { id });
const setDelivery = (id: string, user: TestUser, body: unknown) =>
  call(patchDelivery, request("PATCH", `/api/deliveries/${id}/status`, { user, body }), { id });
const at = (user: TestUser, lat: number, lng: number) =>
  call(patchRider, request("PATCH", "/api/riders/me", { user, body: { currentLat: lat, currentLng: lng } }), {});

async function eventually(check: () => boolean): Promise<void> {
  for (let i = 0; i < 40 && !check(); i++) await new Promise((r) => setTimeout(r, 25));
  expect(check()).toBe(true);
}

let n = 0;
async function withToken(user: TestUser): Promise<string> {
  const token = `ExponentPushToken[step-${Date.now()}-${n++}]`;
  await prisma.user.update({ where: { id: user.userId }, data: { pushToken: token } });
  return token;
}
const titlesTo = (token: string) => sentPushes.filter((p) => p.tokens.includes(token)).map((p) => p.title);

async function takenOrder(status: "CONFIRMED" | "PREPARING" | "READY_FOR_PICKUP") {
  const customer = await createUser();
  const rider = await createRider();
  const store = await createStore();
  const placed = await createOrder(customer.userId, store.storeId, { status, riderId: rider.riderId });
  const tokens = { customer: await withToken(customer), rider: await withToken(rider) };
  return { customer, rider, store, tokens, orderId: placed.id, deliveryId: placed.delivery!.id };
}

describe("cancelling an order a rider has taken", () => {
  it("ends the delivery, tells the rider, and leaves them free to take another job", async () => {
    const { rider, store, tokens, orderId, deliveryId } = await takenOrder("PREPARING");

    expect((await setOrder(orderId, store.merchant, "CANCELLED", "Out of stock")).status).toBe(200);

    const delivery = await prisma.delivery.findUniqueOrThrow({ where: { id: deliveryId } });
    expect(delivery.status).toBe("FAILED");
    expect(delivery.failReason).toBe("The order was cancelled");
    expect(titlesTo(tokens.rider)).toEqual(["Delivery cancelled"]);
    expect(titlesTo(tokens.customer)).toEqual(["Order cancelled"]);
    expect((await auditRows(orderId)).map((a) => a.action)).toContain("order.cancel");

    // The fault this fixes: the rider was refused every job after this.
    const other = await createOrder((await createUser()).userId, (await createStore()).storeId, { status: "CONFIRMED" });
    const next = other.delivery!.id;
    expect((await call(acceptDelivery, request("POST", `/api/deliveries/${next}/accept`, { user: rider }), { id: next })).status).toBe(200);
  });

  it("tells a rider who has the goods to speak to our team", async () => {
    const { rider, tokens, orderId, deliveryId } = await takenOrder("READY_FOR_PICKUP");
    const admin = await createUser("ADMIN");
    expect((await setDelivery(deliveryId, rider, { status: "PICKED_UP" })).status).toBe(200);
    sentPushes.length = 0;

    expect((await setOrder(orderId, admin, "CANCELLED", "Asked by the customer")).status).toBe(200);

    expect(sentPushes.find((p) => p.tokens.includes(tokens.rider))?.body).toContain("Speak to our team");
  });

  it("gives the stock back once, however many cancels arrive together, and only to counted products", async () => {
    const { store, orderId } = await takenOrder("CONFIRMED");
    const [item] = await prisma.orderItem.findMany({ where: { orderId } });
    await prisma.product.update({ where: { id: item.productId }, data: { stock: 5 } });

    const all = await Promise.all([1, 2, 3].map(() => setOrder(orderId, store.merchant, "CANCELLED", "Out of stock")));

    expect(all.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: item.productId } })).stock).toBe(5 + item.quantity);
  });

  it("is refused for a finished order, a status that has moved on, and leaves both as they were", async () => {
    const { orderId, deliveryId } = await takenOrder("PREPARING");
    expect(await cancelOrder(prisma, { id: orderId, from: "CONFIRMED", by: "MERCHANT" })).toBe(false);
    expect((await prisma.delivery.findUniqueOrThrow({ where: { id: deliveryId } })).status).toBe("ASSIGNED");

    await prisma.order.update({ where: { id: orderId }, data: { status: "DELIVERED" } });
    expect(await cancelOrder(prisma, { id: orderId, from: "DELIVERED", by: "ADMIN" })).toBe(false);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("DELIVERED");
  });

  it("never leaves a cancelled order with a rider when both happen at once", async () => {
    const customer = await createUser();
    const store = await createStore();
    const riders = await Promise.all([1, 2, 3, 4].map(() => createRider()));
    for (const rider of riders) {
      const placed = await createOrder(customer.userId, store.storeId, { status: "CONFIRMED" });
      const id = placed.delivery!.id;
      await Promise.all([
        call(acceptDelivery, request("POST", `/api/deliveries/${id}/accept`, { user: rider }), { id }),
        setOrder(placed.id, store.merchant, "CANCELLED", "Closed early"),
      ]);
      const after = await prisma.order.findUniqueOrThrow({ where: { id: placed.id }, include: { delivery: true } });
      expect([after.status, after.delivery?.status]).toEqual(["CANCELLED", "FAILED"]);
    }
  });
});

describe("the rider hears the store", () => {
  it("is told when the order is ready, and the customer hears that a rider has it", async () => {
    const { store, tokens, orderId, deliveryId } = await takenOrder("PREPARING");

    expect((await setOrder(orderId, store.merchant, "READY_FOR_PICKUP")).status).toBe(200);

    expect(titlesTo(tokens.rider)).toEqual(["Ready to collect"]);
    expect(sentPushes.find((p) => p.tokens.includes(tokens.rider))?.data).toEqual({ orderId, deliveryId, screen: "delivery" });
    expect(sentPushes.find((p) => p.tokens.includes(tokens.customer))?.body).toBe("Your rider can collect it now.");
  });

  it("says nothing about an errand's order, which has its own alerts", async () => {
    const { orderId } = await takenOrder("PREPARING");
    const seen: string[] = [];
    const push = { toUser: async () => seen.push("user"), toMany: async () => seen.push("many") };
    const db = { ...prisma, order: { findUnique: async () => ({ errandId: "errand-1" }) }, rider: prisma.rider };
    await alertOrderStep(db as never, push, orderId, "READY_FOR_PICKUP", "MERCHANT");
    expect(seen).toEqual([]);
  });
});

describe("where the rider is", () => {
  it("tells the customer once at the store and once near the door, and not in between", async () => {
    const { rider, tokens, orderId, deliveryId } = await takenOrder("READY_FOR_PICKUP");
    const { store, deliveryLat, deliveryLng } = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { store: true } });

    await at(rider, store.lat + 0.01, store.lng); // about 1.1 km away
    await at(rider, store.lat + 0.0005, store.lng); // about 55 m
    await eventually(() => titlesTo(tokens.customer).length === 1);
    await at(rider, store.lat, store.lng);
    expect(titlesTo(tokens.customer)).toEqual(["Your rider is there to collect"]);

    await setDelivery(deliveryId, rider, { status: "PICKED_UP" });
    await setDelivery(deliveryId, rider, { status: "EN_ROUTE" });
    await at(rider, deliveryLat + 0.01, deliveryLng);
    await at(rider, deliveryLat + 0.002, deliveryLng); // about 220 m
    await eventually(() => titlesTo(tokens.customer).includes("Your rider is almost there"));
    await at(rider, deliveryLat, deliveryLng);
    expect(titlesTo(tokens.customer)).toEqual([
      "Your rider is there to collect",
      "Your order is collected",
      "Your order is on the way",
      "Your rider is almost there",
    ]);
  });
});
