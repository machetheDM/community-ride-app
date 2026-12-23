import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";
import { decryptField, encryptField } from "@ride/db/crypto";
import { customerNumberForCall, pharmacistReply, requireCall } from "@ride/db/errand-ops";
import { reportPharmacyCustomer } from "@ride/db/report-ops";
import { TERMS_VERSION, acceptTerms, hasAcceptedTerms } from "@ride/db/terms";
import { GET as myBlocks, POST as block } from "@/app/api/blocks/route";
import { POST as endBlock } from "@/app/api/blocks/[id]/end/route";
import { POST as acceptDelivery } from "@/app/api/deliveries/[id]/accept/route";
import { GET as deliveries } from "@/app/api/deliveries/available/route";
import { POST as acceptErrand } from "@/app/api/errands/[id]/accept/route";
import { PATCH as item } from "@/app/api/errands/[id]/items/[itemId]/route";
import { GET as readMessages, POST as sendMessage } from "@/app/api/errands/[id]/messages/route";
import { POST as reportErrand } from "@/app/api/errands/[id]/report/route";
import { GET as getErrand } from "@/app/api/errands/[id]/route";
import { GET as lists } from "@/app/api/errands/available/route";
import { POST as createErrand } from "@/app/api/errands/route";
import { POST as requestSeats } from "@/app/api/events/[slug]/trip-requests/route";
import { POST as reportOrder } from "@/app/api/orders/[id]/report/route";
import { GET as getOrder } from "@/app/api/orders/[id]/route";
import { POST as createOrderRoute } from "@/app/api/orders/route";
import { GET as myReports } from "@/app/api/reports/mine/route";
import { POST as reportRide } from "@/app/api/rides/[id]/report/route";
import { GET as getRide, PATCH as moveRide } from "@/app/api/rides/[id]/route";
import { GET as rides } from "@/app/api/rides/available/route";
import { POST as createRideRoute } from "@/app/api/rides/route";
import { GET as terms, POST as agree } from "@/app/api/terms/route";
import { __resetRateLimitStore } from "@/lib/rate-limit";
import {
  auditRows, call, createDriver, createEvent, createOrder, createPickupPoint, createRide, createRider, createStore, createUser,
  data, prisma, request, type TestUser,
} from "./helpers";
import { createPharmacy, HERE, portalClient, shopper } from "./errand-helpers";

/**
 * Reports and blocks wherever people write to each other, and terms accepted first (ADR 0021,
 * threat model MS-1 to MS-8). The routes run as `ride_api`, the pharmacist's steps as `ride_portal`.
 */

const portal = portalClient();
const WORDS = "Zanzibar syrup for your rash";
const NOTE = "They kept writing things I did not ask for.";
let pharmacy: Awaited<ReturnType<typeof createPharmacy>>;

beforeAll(async () => {
  pharmacy = await createPharmacy(portal);
});
beforeEach(() => __resetRateLimitStore());
afterAll(async () => {
  await portal.$disconnect();
  await prisma.$disconnect();
});

type Handler = Parameters<typeof call>[0];
const get = (h: Handler, user: TestUser, params: Record<string, string> = {}) => call(h, request("GET", "/x", { user }), params);
const post = (h: Handler, user: TestUser, body: unknown, params: Record<string, string> = {}) => call(h, request("POST", "/x", { user, body }), params);
const patch = (h: Handler, user: TestUser, body: unknown, params: Record<string, string>) => call(h, request("PATCH", "/x", { user, body }), params);
const blockOn = (user: TestUser, job: string, id: string, about?: string) => post(block, user, { job, id, ...(about ? { about } : {}) });
const holdOver = (reporterUserId: string, reportedUserId: string, rideId: string) =>
  prisma.tripReport.create({
    data: { reporterUserId, reportedUserId, rideId, side: "OPERATOR", about: "CUSTOMER", category: "HARASSMENT", noteEnc: encryptField(NOTE), holdsOperator: true },
  });

/** A pharmacy order with one message from each side. */
async function pharmacyOrder() {
  const customer = await createUser();
  const errand = await prisma.errand.create({
    data: {
      kind: "PHARMACY", customerId: customer.userId, payeeUserId: pharmacy.pharmacist.userId, pickupStoreId: pharmacy.storeId,
      requestEnc: encryptField("Test syrup"), deliveryFee: "15.00", serviceFee: "10.00", orderLimit: "600.00", depositPercent: 50, ...HERE,
    },
  });
  const message = await prisma.errandMessage.create({
    data: { errandId: errand.id, author: "PHARMACY", authorUserId: pharmacy.pharmacist.userId, bodyEnc: encryptField(WORDS) },
  });
  const own = await prisma.errandMessage.create({
    data: { errandId: errand.id, author: "CUSTOMER", authorUserId: customer.userId, bodyEnc: encryptField("Is it safe?") },
  });
  return { customer, id: errand.id, messageId: message.id, ownMessageId: own.id };
}

/** A list an Errand Agent is shopping, its deposit paid. */
async function runningList() {
  const customer = await createUser();
  const agent = await shopper();
  await prisma.payeeAccount.create({ data: { userId: agent.userId, detailsEnc: encryptField("{}"), last4: "0000" } });
  const { storeId } = await createStore();
  const errand = await prisma.errand.create({
    data: {
      kind: "SHOPPER", customerId: customer.userId, payeeUserId: agent.userId, pickupStoreId: storeId, status: "DEPOSIT_CONFIRMED",
      deliveryFee: "15.00", shopperFee: "10.00", orderLimit: "600.00", depositPercent: 50, ...HERE,
      items: { create: { storeId, name: "Test bread", quantity: 1, position: 0, estimate: "20.00" } },
    },
    include: { items: true },
  });
  return { customer, agent, id: errand.id, itemId: errand.items[0].id, storeId };
}

describe("MS-1: a report about a pharmacist's message", () => {
  const report = (user: TestUser, id: string, body: Record<string, unknown>) =>
    post(reportErrand, user, { about: "PAYEE", category: "OFFENSIVE_MESSAGE", note: NOTE, ...body }, { id });

  it("carries no words unless the customer ticked to send them, and none reach the audit row or the answer", async () => {
    const { customer, id, messageId } = await pharmacyOrder();
    const sent = await report(customer, id, { messageId });
    expect(sent.status).toBe(201);
    expect(sent.text).not.toContain("syrup");
    const row = await prisma.tripReport.findFirstOrThrow({ where: { errandId: id } });
    expect(row).toMatchObject({ about: "PHARMACY", reportedUserId: pharmacy.pharmacist.userId, contentEnc: null, holdsOperator: false });
    expect(row.contentAt).not.toBeNull();
    expect(JSON.stringify(await auditRows(row.id))).not.toMatch(/syrup|did not ask/);
    expect((await report(customer, id, { messageId })).status).toBe(409);
  });

  it("carries the message, encrypted, when they did", async () => {
    const { customer, id, messageId } = await pharmacyOrder();
    expect((await report(customer, id, { messageId, shareMessage: true })).status).toBe(201);
    const row = await prisma.tripReport.findFirstOrThrow({ where: { errandId: id } });
    expect(row.contentEnc).not.toContain("syrup");
    expect(decryptField(row.contentEnc as string)).toBe(WORDS);
    expect(JSON.stringify(await auditRows(row.id))).not.toContain("syrup");
    expect((await get(myReports, customer)).text).not.toContain("syrup");
  });

  it("never copies words without a message chosen, and refuses the customer's own message or another order's", async () => {
    const a = await pharmacyOrder();
    const b = await pharmacyOrder();
    expect((await report(a.customer, a.id, { messageId: a.ownMessageId, shareMessage: true })).status).toBe(400);
    expect((await report(a.customer, a.id, { messageId: b.messageId, shareMessage: true })).status).toBe(400);
    expect((await report(a.customer, a.id, { shareMessage: true })).status).toBe(201);
    expect((await prisma.tripReport.findFirstOrThrow({ where: { errandId: a.id } })).contentEnc).toBeNull();
  });

  it("lets the pharmacist report the customer without their words, as the portal's role, and only on their own order", async () => {
    const { customer, id } = await pharmacyOrder();
    const input = { category: "HARASSMENT", note: NOTE };
    expect(await reportPharmacyCustomer(portal, { userId: (await createUser("MERCHANT")).userId, role: "MERCHANT" }, id, input)).toMatchObject({ ok: false });
    expect(await reportPharmacyCustomer(portal, pharmacy.pharmacist, id, input)).toEqual({ ok: true });
    const row = await prisma.tripReport.findFirstOrThrow({ where: { errandId: id } });
    expect(row).toMatchObject({ about: "CUSTOMER", reportedUserId: customer.userId, contentEnc: null, holdsOperator: false });
    // Filing changes nothing for the customer (MS-7).
    expect((await post(sendMessage, customer, { message: "Still here" }, { id })).status).toBe(201);
  });
});

describe("reports on a ride, an order and a list", () => {
  it("copies what the other person wrote for an offensive message, and nothing for any other reason", async () => {
    const customer = await createUser();
    const driver = await createDriver();
    const file = async (category: string) => {
      const ride = await createRide(customer.userId, { status: "ACCEPTED", driverId: driver.driverId, pickupNote: "Rude test words" });
      expect((await post(reportRide, driver, { category, note: NOTE }, { id: ride.id })).status).toBe(201);
      return prisma.tripReport.findFirstOrThrow({ where: { rideId: ride.id } });
    };
    expect(decryptField((await file("OFFENSIVE_MESSAGE")).contentEnc as string)).toBe("Rude test words");
    expect((await file("HARASSMENT")).contentEnc).toBeNull();
  });

  it("lets a customer report the shop and the rider of one order, once each, with a reason that fits", async () => {
    const customer = await createUser();
    const { storeId, merchant } = await createStore();
    const rider = await createRider();
    const order = await createOrder(customer.userId, storeId, { riderId: rider.riderId, status: "READY_FOR_PICKUP" });
    const file = (about: string, category = "HARASSMENT") => post(reportOrder, customer, { about, category, note: NOTE }, { id: order.id });
    expect((await file("STORE")).status).toBe(201);
    expect((await file("RIDER")).status).toBe(201);
    expect((await file("RIDER")).status).toBe(409);
    expect((await file("PAYEE")).status).toBe(400);
    expect((await prisma.tripReport.findMany({ where: { orderId: order.id }, orderBy: { about: "asc" } })).map((r) => r.reportedUserId).sort())
      .toEqual([merchant.userId, rider.userId].sort());
    expect((await post(reportOrder, rider, { about: "CUSTOMER", category: "HARASSMENT", note: NOTE }, { id: order.id })).status).toBe(201);
  });
});

describe("MS-2: only the other person on the caller's own job", () => {
  it("answers a stranger as it answers a missing job, for a report and a block, and audits both", async () => {
    const { id } = await runningList();
    const stranger = await createUser();
    const ride = await createRide((await createUser()).userId, { status: "ACCEPTED", driverId: (await createDriver()).driverId });
    const body = { about: "PAYEE", category: "HARASSMENT", note: NOTE };
    const [seen, missing] = [await post(reportErrand, stranger, body, { id }), await post(reportErrand, stranger, body, { id: "none" })];
    expect([seen.status, missing.status]).toEqual([404, 404]);
    expect(seen.body.error).toBe(missing.body.error);
    expect((await blockOn(stranger, "RIDE", ride.id)).status).toBe(404);
    expect((await blockOn(stranger, "ERRAND", id, "PAYEE")).status).toBe(404);
    const actions = [...(await auditRows(id)), ...(await auditRows(ride.id))].map((a) => a.action);
    expect(actions.filter((a) => a === "report.file.refused")).toHaveLength(1);
    expect(actions.filter((a) => a === "block.create.refused")).toHaveLength(2);
    expect(await prisma.userBlock.count({ where: { blockerUserId: stranger.userId } })).toBe(0);
  });

  it("ends only the caller's own block, and lists only what they blocked", async () => {
    const customer = await createUser();
    const driver = await createDriver();
    const ride = await createRide(customer.userId, { status: "COMPLETED", driverId: driver.driverId });
    const made = data(await blockOn(customer, "RIDE", ride.id));
    // Blocking twice answers with the block that stands.
    expect(data(await blockOn(customer, "RIDE", ride.id)).id).toBe(made.id);
    expect((await get(myBlocks, customer)).body.data).toHaveLength(1);
    expect((await get(myBlocks, driver)).body.data).toEqual([]);
    const id = made.id as string;
    expect((await post(endBlock, driver, {}, { id })).status).toBe(404);
    expect((await post(endBlock, customer, {}, { id })).status).toBe(200);
    expect((await get(myBlocks, customer)).body.data).toEqual([]);
    // It can be made again: the ended one stays as a record.
    expect((await blockOn(customer, "RIDE", ride.id)).status).toBe(201);
  });
});

describe("MS-3 to MS-5: a block between two people", () => {
  it("keeps a driver off that customer's rides only, whoever blocked, in the words of a lost race", async () => {
    for (const byDriver of [false, true]) {
      const customer = await createUser();
      const driver = await createDriver();
      const past = await createRide(customer.userId, { status: "COMPLETED", driverId: driver.driverId });
      expect((await blockOn(byDriver ? driver : customer, "RIDE", past.id)).status).toBe(201);
      const theirs = await createRide(customer.userId);
      const other = await createRide((await createUser()).userId);
      const seen = (await get(rides, driver)).text;
      expect(seen).not.toContain(theirs.id);
      const refused = await patch(moveRide, driver, { status: "ACCEPTED" }, { id: theirs.id });
      expect(refused.status).toBe(409);
      expect(refused.body.error).toBe("This ride is no longer available");
      expect(refused.text).not.toMatch(/block/i);
      expect((await patch(moveRide, driver, { status: "ACCEPTED" }, { id: other.id })).status).toBe(200);
    }
  });

  it("keeps a rider off that customer's deliveries, and withholds the number on a running one", async () => {
    const customer = await createUser();
    const rider = await createRider();
    const { storeId } = await createStore();
    const running = await createOrder(customer.userId, storeId, { riderId: rider.riderId, status: "READY_FOR_PICKUP" });
    expect((await get(getOrder, rider, { id: running.id })).text).toContain(customer.phone);
    expect((await blockOn(customer, "ORDER", running.id, "RIDER")).status).toBe(201);
    const after = await get(getOrder, rider, { id: running.id });
    expect(after.status).toBe(200);
    expect(after.text).not.toContain(customer.phone);
    expect(after.text).not.toMatch(/block/i);

    await prisma.delivery.updateMany({ where: { orderId: running.id }, data: { status: "DELIVERED" } });
    const next = await createOrder(customer.userId, storeId, { status: "CONFIRMED" });
    const deliveryId = next.delivery?.id as string;
    expect((await get(deliveries, rider)).text).not.toContain(deliveryId);
    const refused = await post(acceptDelivery, rider, {}, { id: deliveryId });
    expect(refused.status).toBe(409);
    expect(refused.body.error).toBe("Another rider has already taken this delivery");
  });

  it("withholds the driver's and the customer's number from each other on a running ride", async () => {
    const customer = await createUser();
    const driver = await createDriver();
    const ride = await createRide(customer.userId, { status: "ACCEPTED", driverId: driver.driverId });
    expect((await get(getRide, customer, { id: ride.id })).text).toContain(driver.phone);
    await blockOn(driver, "RIDE", ride.id);
    expect((await get(getRide, customer, { id: ride.id })).text).not.toContain(driver.phone);
    expect((await get(getRide, driver, { id: ride.id })).text).not.toContain(customer.phone);
    // MS-6: the ride goes on by its buttons.
    expect((await patch(moveRide, driver, { status: "DRIVER_ARRIVED" }, { id: ride.id })).status).toBe(200);
  });

  it("hides a waiting list from a blocked Errand Agent, and refuses it as already taken", async () => {
    const { customer, agent, id, storeId } = await runningList();
    await blockOn(customer, "ERRAND", id, "PAYEE");
    await prisma.errand.update({ where: { id }, data: { status: "DELIVERED" } });
    const waiting = await prisma.errand.create({
      data: { kind: "SHOPPER", customerId: customer.userId, pickupStoreId: storeId, deliveryFee: "15.00", orderLimit: "600.00", depositPercent: 50, ...HERE },
    });
    expect((await get(lists, agent)).text).not.toContain(waiting.id);
    expect((await get(getErrand, agent, { id: waiting.id })).status).toBe(404);
    const refused = await post(acceptErrand, agent, {}, { id: waiting.id });
    expect(refused.status).toBe(409);
    expect(refused.body.error).toBe("Another shopper took this list, or it was cancelled");
  });

  it("does not change who is on an event trip", async () => {
    const customer = await createUser();
    const driver = await createDriver();
    const past = await createRide(customer.userId, { status: "COMPLETED", driverId: driver.driverId });
    await blockOn(customer, "RIDE", past.id);
    const event = await createEvent();
    const point = await createPickupPoint();
    expect((await post(requestSeats, customer, { pickupPointId: point.id, seats: 1, pricePerSeat: 30 }, { slug: event.slug })).status).toBe(201);
  });

  it("refuses to block a shop, and the pharmacy's portal has no way to block", async () => {
    const customer = await createUser();
    const { storeId } = await createStore();
    const order = await createOrder(customer.userId, storeId);
    expect((await blockOn(customer, "ORDER", order.id, "STORE")).status).toBe(409);
    const p = await pharmacyOrder();
    await expect(
      portal.userBlock.create({ data: { blockerUserId: pharmacy.pharmacist.userId, blockedUserId: p.customer.userId, about: "CUSTOMER" } })
    ).rejects.toThrow(/permission denied/);
  });
});

describe("MS-6: a block never strands a running job", () => {
  it("ends typed questions on a list, withdraws the open one, and lets the shopping go on", async () => {
    const { customer, agent, id, itemId } = await runningList();
    const on = { id, itemId };
    expect((await patch(item, agent, { action: "ASK", question: "Brown or white?" }, on)).status).toBe(200);
    expect((await blockOn(customer, "ERRAND", id, "PAYEE")).status).toBe(201);
    expect(await prisma.errandItem.findUniqueOrThrow({ where: { id: itemId } })).toMatchObject({ status: "PENDING", question: null });
    expect((await patch(item, agent, { action: "ASK", question: "Brown or white?" }, on)).status).toBe(409);
    const seen = await get(getErrand, agent, { id });
    expect(data(seen)).toMatchObject({ contactClosed: true });
    expect(seen.text).not.toMatch(/blocked/i);
    expect((await patch(item, agent, { action: "FOUND", pricePaid: 20 }, on)).status).toBe(200);
  });

  it("closes the pharmacy's messages and calls both ways, keeps the history, and takes no new order until it ends", async () => {
    const { customer, id } = await pharmacyOrder();
    const made = data(await blockOn(customer, "ERRAND", id, "PAYEE")).id as string;
    expect((await post(sendMessage, customer, { message: "Hello" }, { id })).status).toBe(409);
    const history = await get(readMessages, customer, { id });
    expect(data(history)).toMatchObject({ closed: true });
    expect(data(history).messages).toHaveLength(2);
    const replied = await pharmacistReply(portal, pharmacy.pharmacist, id, "A reply");
    expect(replied.ok).toBe(false);
    expect(JSON.stringify(replied)).not.toMatch(/block/i);
    expect((await requireCall(portal, pharmacy.pharmacist, id)).ok).toBe(false);
    expect((await customerNumberForCall(portal, pharmacy.pharmacist, id)).ok).toBe(false);

    await prisma.errand.update({ where: { id }, data: { status: "DECLINED" } });
    const order = { kind: "PHARMACY", request: "Test syrup", needsPrescription: false, ...HERE };
    const refused = await post(createErrand, customer, order);
    expect(refused.status).toBe(409);
    expect(refused.body.error).toContain("Unblock it in Profile");
    await post(endBlock, customer, {}, { id: made });
    expect((await post(createErrand, customer, order)).status).toBe(201);
  });
});

describe("MS-7: only an admin's hold stops a customer", () => {
  it("lets a reported customer carry on, and stops a held one from starting anything new", async () => {
    const customer = await createUser();
    const driver = await createDriver();
    const ride = await createRide(customer.userId, { status: "ACCEPTED", driverId: driver.driverId });
    const { storeId } = await createStore();
    const event = await createEvent();
    const point = await createPickupPoint();
    const product = await prisma.product.findFirst({ where: { storeId } });
    const starts = () => Promise.all([
      post(createRideRoute, customer, { pickupAddress: "1 Test Street", pickupLat: -26.2, pickupLng: 28.04, dropoffAddress: "2 Test Street", dropoffLat: -26.25, dropoffLng: 28.1, vehicleType: "SEDAN" }),
      post(createOrderRoute, customer, { storeId, items: [{ productId: product?.id ?? "x", quantity: 1 }], ...HERE }),
      post(requestSeats, customer, { pickupPointId: point.id, seats: 1, pricePerSeat: 30 }, { slug: event.slug }),
      post(createErrand, customer, { kind: "PHARMACY", request: "Test syrup", needsPrescription: false, ...HERE }),
    ]);

    expect((await post(reportRide, driver, { category: "HARASSMENT", note: NOTE }, { id: ride.id })).status).toBe(201);
    expect((await starts()).map((r) => r.status)).not.toContain(403);

    const second = await createRide(customer.userId, { status: "COMPLETED", driverId: driver.driverId });
    await holdOver(driver.userId, customer.userId, second.id);
    const held = await starts();
    expect(held.map((r) => r.status)).toEqual([403, 403, 403, 403]);
    expect(held[0].body.error).toContain("paused while our team reviews");
    // The running ride is not touched.
    expect((await patch(moveRide, customer, { status: "CANCELLED", cancelReason: "Changed plans" }, { id: ride.id })).status).toBe(200);
  });
});

describe("MS-8: terms first", () => {
  it("refuses anyone who has not accepted, on the server, and lets a running job be finished", async () => {
    const fresh = await createUser("CUSTOMER", "Test New", { terms: false });
    const refused = await post(createErrand, fresh, { kind: "PHARMACY", request: "Test syrup", needsPrescription: false, ...HERE });
    expect(refused.status).toBe(403);
    expect(refused.text).toContain("TERMS_REQUIRED");
    const p = await pharmacyOrder();
    await prisma.termsAcceptance.deleteMany({ where: { userId: p.customer.userId } });
    expect((await post(sendMessage, p.customer, { message: "Hello" }, { id: p.id })).status).toBe(403);

    const driver = await createDriver();
    await prisma.termsAcceptance.deleteMany({ where: { userId: driver.userId } });
    const waiting = await createRide((await createUser()).userId);
    expect((await patch(moveRide, driver, { status: "ACCEPTED" }, { id: waiting.id })).status).toBe(403);
    const running = await createRide((await createUser()).userId, { status: "ACCEPTED", driverId: driver.driverId });
    expect((await patch(moveRide, driver, { status: "DRIVER_ARRIVED" }, { id: running.id })).status).toBe(200);
  });

  it("records one acceptance of the version shown, audited, that no app role can change or delete", async () => {
    const fresh = await createUser("CUSTOMER", "Test New", { terms: false });
    expect(data(await get(terms, fresh))).toMatchObject({ version: TERMS_VERSION, accepted: false, before: false });
    expect((await post(agree, fresh, { version: "2020-01-01", app: "customer" })).status).toBe(409);
    for (let i = 0; i < 2; i++) expect(data(await post(agree, fresh, { version: TERMS_VERSION, app: "customer" }))).toMatchObject({ accepted: true });
    expect(await prisma.termsAcceptance.count({ where: { userId: fresh.userId } })).toBe(1);
    expect((await auditRows(fresh.userId)).filter((a) => a.action === "terms.accept")).toHaveLength(1);
    await expect(portal.termsAcceptance.deleteMany({ where: { userId: fresh.userId } })).rejects.toThrow(/permission denied/);
    await expect(portal.termsAcceptance.updateMany({ where: { userId: fresh.userId }, data: { version: "x" } })).rejects.toThrow(/permission denied/);
  });

  it("offers Later only to someone who accepted an earlier version", async () => {
    const earlier = await createUser("CUSTOMER", "Test Earlier", { terms: false });
    await prisma.termsAcceptance.create({ data: { userId: earlier.userId, version: "2026-01-01", app: "customer" } });
    expect(data(await get(terms, earlier))).toMatchObject({ accepted: false, before: true });
  });

  it("holds the pharmacist to it before a first reply, in the portal", async () => {
    const { id } = await pharmacyOrder();
    await prisma.termsAcceptance.deleteMany({ where: { userId: pharmacy.pharmacist.userId } });
    expect((await pharmacistReply(portal, pharmacy.pharmacist, id, "A reply")).ok).toBe(false);
    expect(await acceptTerms(portal, pharmacy.pharmacist, TERMS_VERSION, "portal")).toEqual({ ok: true });
    expect(await hasAcceptedTerms(portal, pharmacy.pharmacist.userId)).toBe(true);
    expect((await pharmacistReply(portal, pharmacy.pharmacist, id, "A reply")).ok).toBe(true);
  });
});
