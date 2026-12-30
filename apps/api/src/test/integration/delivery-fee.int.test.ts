import { afterAll, afterEach, describe, expect, it } from "@jest/globals";
import { decryptField } from "@ride/db/crypto";
import { saveDistanceSteps } from "@ride/db/delivery-distance";
import { POST as sendErrand } from "@/app/api/errands/route";
import { POST as quoteList } from "@/app/api/errands/quote/route";
import { POST as placeOrder } from "@/app/api/orders/route";
import { GET as quoteFee, POST as quoteTo } from "@/app/api/stores/[id]/delivery-fee/route";
import { PATCH as patchDelivery } from "@/app/api/deliveries/[id]/status/route";
import {
  auditRows,
  call,
  createProduct,
  createRider,
  createStore,
  createUser,
  data,
  prisma,
  request,
  type TestUser,
} from "./helpers";
import { knownCustomer, portalClient, twoStoreComplex } from "./errand-helpers";
import { prisma as apiPrisma } from "@/lib/prisma";

/**
 * Backlog R4: the delivery fee grows with the number of items, at a falling rate.
 * fee = the store's fee × items × (1 − discount); 40% off for two items, 5% more
 * for each further item, up to 60%. The steps are settings on the "Delivery"
 * pricing row; with no row, the owner's approved defaults apply.
 */

const portal = portalClient();

afterAll(async () => {
  await Promise.all([prisma.$disconnect(), portal.$disconnect()]);
});

// A test that writes the Delivery row removes it, so the next test sees the defaults.
afterEach(async () => {
  await prisma.pricingConfig.deleteMany({ where: { id: "test-pricing-delivery" } });
});

const ADDRESS = "12 Test Street, Testville";
// Inside the test complex, which is centred on -26.2, 28.04.
const NEAR = { deliveryLat: -26.201, deliveryLng: 28.041 };

const order = (user: TestUser, body: unknown) => call(placeOrder, request("POST", "/api/orders", { user, body }));
const quote = (storeId: string, query: string) =>
  call(quoteFee, request("GET", `/api/stores/${storeId}/delivery-fee${query}`), { id: storeId });

describe("backlog R4: placing an order", () => {
  it("charges the store's fee × items × (1 − discount), counting each unit, and keeps the sum", async () => {
    const customer = await createUser();
    const { storeId } = await createStore({ complex: { fee: "18.00" } });
    const plate = await createProduct(storeId, { price: "40.00" });
    const drink = await createProduct(storeId, { price: "12.00" });

    // Two of one plate and one drink: three items, 45% off.
    const res = await order(customer, {
      storeId,
      deliveryAddress: ADDRESS,
      ...NEAR,
      items: [
        { productId: plate.id, quantity: 2 },
        { productId: drink.id, quantity: 1 },
      ],
    });

    expect(res.status).toBe(201);
    expect(data(res)).toMatchObject({
      subtotal: "92",
      deliveryFee: "29.7",
      deliveryBaseFee: "18",
      deliveryItemCount: 3,
      deliveryDiscountPercent: 45,
      total: "121.7",
    });
    const saved = await prisma.order.findUniqueOrThrow({ where: { id: data(res).id as string } });
    expect(saved.deliveryFee.toFixed(2)).toBe("29.70");
    expect(saved.total.toFixed(2)).toBe("121.70");
    const [audit] = (await auditRows(saved.id)).filter((a) => a.action === "order.create");
    expect(audit.detail).toMatchObject({ deliveryFee: "29.70", deliveryDiscountPercent: 45 });
  });

  it("matches the owner's table at a R18 base, from one item to six", async () => {
    const customer = await createUser();
    const { storeId } = await createStore({ complex: { fee: "18.00" } });
    const plate = await createProduct(storeId);
    const expected = ["18.00", "21.60", "29.70", "36.00", "40.50", "43.20"];

    for (let quantity = 1; quantity <= 6; quantity++) {
      const res = await order(customer, { storeId, deliveryAddress: ADDRESS, ...NEAR, items: [{ productId: plate.id, quantity }] });
      expect(res.status).toBe(201);
      const saved = await prisma.order.findUniqueOrThrow({ where: { id: data(res).id as string } });
      expect(saved.deliveryFee.toFixed(2)).toBe(expected[quantity - 1]);
    }
  });

  it("takes no fee from the client", async () => {
    const customer = await createUser();
    const { storeId } = await createStore();
    const plate = await createProduct(storeId);

    const res = await order(customer, {
      storeId,
      deliveryAddress: ADDRESS,
      ...NEAR,
      items: [{ productId: plate.id, quantity: 2 }],
      deliveryFee: "0.01",
      deliveryDiscountPercent: 100,
    });

    expect(res.status).toBe(201);
    // The stand-alone store's R15, two items at 40% off.
    expect(data(res)).toMatchObject({ deliveryFee: "18", deliveryDiscountPercent: 40, deliveryItemCount: 2 });
  });

  it("reads the discount steps from the active Delivery pricing row", async () => {
    await prisma.pricingConfig.create({
      data: {
        id: "test-pricing-delivery",
        name: "Delivery",
        baseFare: "20",
        perKmRate: "6",
        perMinuteRate: "1",
        minimumFare: "35",
        itemDiscountTwoPercent: 30,
        itemDiscountStepPercent: 10,
        itemDiscountMaxPercent: 50,
        isActive: true,
      },
    });
    const customer = await createUser();
    const { storeId } = await createStore();
    const plate = await createProduct(storeId);

    const res = await order(customer, { storeId, deliveryAddress: ADDRESS, ...NEAR, items: [{ productId: plate.id, quantity: 4 }] });

    // 30% + 10% + 10% = 50%, the most: R15 × 4 × 0.5.
    expect(data(res)).toMatchObject({ deliveryFee: "30", deliveryDiscountPercent: 50 });
  });

  it("takes our 30% from the new delivery fee when it is delivered", async () => {
    const customer = await createUser();
    const rider = await createRider();
    const { storeId } = await createStore();
    const plate = await createProduct(storeId);
    const res = await order(customer, { storeId, deliveryAddress: ADDRESS, ...NEAR, items: [{ productId: plate.id, quantity: 2 }] });
    const orderId = data(res).id as string;

    // Assigned directly, as deliveries.int.test.ts does: dispatch has its own suite.
    await prisma.order.update({ where: { id: orderId }, data: { status: "READY_FOR_PICKUP" } });
    const delivery = await prisma.delivery.update({
      where: { orderId },
      data: { riderId: rider.riderId, status: "ASSIGNED", assignedAt: new Date() },
    });
    const code = decryptField(delivery.handoverCodeEnc as string);
    const move = (body: unknown) =>
      call(patchDelivery, request("PATCH", `/api/deliveries/${delivery.id}/status`, { user: rider, body }), { id: delivery.id });
    expect((await move({ status: "PICKED_UP" })).status).toBe(200);
    expect((await move({ status: "EN_ROUTE" })).status).toBe(200);
    expect((await move({ status: "DELIVERED", handoverCode: code })).status).toBe(200);

    const owed = await prisma.ledgerEntry.findMany({ where: { sourceType: "DELIVERY", sourceId: delivery.id } });
    expect(owed).toHaveLength(1);
    // 30% of R18.00 (R15 × 2 at 40% off), not of the store's R15.
    expect(owed[0].amount.toFixed(2)).toBe("5.40");
  });
});

describe("backlog R4: the checkout quote", () => {
  it("gives the base, the discount and the fee for a number of items", async () => {
    const { storeId } = await createStore({ complex: { fee: "18.00" } });

    const res = await quote(storeId, "?items=3");

    expect(res.status).toBe(200);
    expect(data(res)).toEqual({
      baseFee: "18.00", items: 3, discountPercent: 45, distanceFee: "0.00", fee: "29.70",
      distance: null, rule: { freeKm: 3, feePerKm: "5.00", maxKm: 6 },
    });
  });

  it("refuses a count that is not a cart, and a store that is not approved", async () => {
    const { storeId } = await createStore();
    expect((await quote(storeId, "?items=0")).status).toBe(400);
    expect((await quote(storeId, "?items=abc")).status).toBe(400);
    expect((await quote(storeId, "")).status).toBe(400);

    const hidden = await createStore({ approved: false });
    expect((await quote(hidden.storeId, "?items=2")).status).toBe(404);
  });
});

describe("past 3 km, a delivery costs more, up to 6 km", () => {
  const STEPS = { freeKm: 3, feePerKm: "5.00", maxKm: 6 };
  const at = (km: number) => ({ lat: -26.2 - km / 111.195, lng: 28.04 });
  const to = (km: number) => ({ deliveryAddress: ADDRESS, deliveryLat: at(km).lat, deliveryLng: 28.04 });
  const quoteAt = (storeId: string, items: number, km: number) =>
    call(quoteTo, request("POST", `/api/stores/${storeId}/delivery-fee`, { body: { items, ...at(km) } }), { id: storeId });

  afterEach(async () => {
    await prisma.deliveryDistance.update({ where: { id: "default" }, data: STEPS });
  });

  it("charges what checkout quoted, keeps the part for distance, and adds it once", async () => {
    const customer = await createUser();
    const { storeId } = await createStore({ complex: { fee: "10.00", radiusKm: 6 } });
    const kota = await createProduct(storeId);
    const quoted = data(await quoteAt(storeId, 2, 4.5));
    expect(quoted).toMatchObject({ fee: "22.00", distanceFee: "10.00", distance: { km: 4.5, fee: "10.00", refusal: null } });

    const res = await order(customer, { storeId, ...to(4.5), items: [{ productId: kota.id, quantity: 2 }], shownDeliveryFee: "22.00" });

    expect(res.status).toBe(201);
    expect(data(res)).toMatchObject({ deliveryFee: "22", deliveryDistanceFee: "10", deliveryBaseFee: "10" });
  });

  it("refuses a fee the customer was not shown, and leaves no order or stock taken", async () => {
    const customer = await createUser();
    const { storeId } = await createStore();
    const kota = await createProduct(storeId, { stock: 5 });
    const body = { storeId, ...to(4.5), items: [{ productId: kota.id, quantity: 1 }] };

    const old = await order(customer, body);
    const stale = await order(customer, { ...body, shownDeliveryFee: "15.00" });

    expect([old.status, stale.status]).toEqual([409, 409]);
    expect(old.text).toContain("costs R25.00. Update the app");
    expect(await prisma.order.count({ where: { customerId: customer.userId } })).toBe(0);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: kota.id } })).stock).toBe(5);
  });

  it("goes no further than 6 km, for a store on its own too", async () => {
    const customer = await createUser();
    const { storeId } = await createStore();
    const kota = await createProduct(storeId);
    expect(data(await quoteAt(storeId, 1, 6.5))).toMatchObject({ distance: { refusal: expect.stringContaining("up to 6 km") } });
    const res = await order(customer, { storeId, ...to(6.5), items: [{ productId: kota.id, quantity: 1 }], shownDeliveryFee: "35.00" });
    expect(res.status).toBe(400);
    expect(res.text).toContain("up to 6 km");
  });

  it("is in an Errand Agent list's delivery fee, quoted and charged", async () => {
    const customer = await knownCustomer();
    const { complexId, a } = await twoStoreComplex();
    const list = { complexId, items: [{ storeId: a, name: "bread", quantity: 1 }] };
    const quoted = data(await call(quoteList, request("POST", "/api/errands/quote", { user: customer, body: { ...list, ...at(3.5) } })));
    expect(quoted).toMatchObject({ deliveryFee: "23.00", distance: { fee: "5.00" } });
    const send = (body: object) => call(sendErrand, request("POST", "/api/errands", { user: customer, body: { kind: "SHOPPER", ...list, ...to(3.5), ...body } }));

    expect((await send({})).status).toBe(409);
    const sent = await send({ shownDeliveryFee: "23.00" });

    expect(sent.status).toBe(201);
    expect((await prisma.errand.findFirstOrThrow({ where: { customerId: customer.userId } })).deliveryFee.toFixed(2)).toBe("23.00");
  });

  it("follows the settings an admin saves, with the old and new values in the audit row", async () => {
    const admin = await createUser("ADMIN");
    const { storeId } = await createStore();
    const before = (await auditRows("default")).length;
    await portal.$transaction((tx) => saveDistanceSteps(tx, { freeKm: 1, feePerKm: "2.50", maxKm: 10 }, { userId: admin.userId, role: "ADMIN" }));
    expect(data(await quoteAt(storeId, 1, 6.5))).toMatchObject({ fee: "30.00", distance: { fee: "15.00", refusal: null } });
    const rows = (await auditRows("default")).filter((r) => r.action === "delivery.distance.update");
    expect((await auditRows("default")).length).toBe(before + 1);
    expect(rows.at(-1)?.detail).toEqual({ from: STEPS, to: { freeKm: 1, feePerKm: "2.50", maxKm: 10 } });
  });

  it("cannot be changed by the API", async () => {
    await expect(apiPrisma.deliveryDistance.updateMany({ data: { feePerKm: "0" } })).rejects.toThrow(/denied/i);
  });
});
