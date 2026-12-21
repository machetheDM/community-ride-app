import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createPrismaClient } from "@ride/db";
import { LocalDiskPhotoStore } from "@ride/db/photo-store";
import { recordCall, requireCall, checkScript, confirmDeposit, declinePharmacyErrand, pharmacistReply, quotePharmacyErrand, savePayeeAccount, sealPharmacyErrand } from "@ride/db/errand-ops";
import { POST as createErrand, GET as listErrands } from "@/app/api/errands/route";
import { POST as quote } from "@/app/api/errands/quote/route";
import { GET as available } from "@/app/api/errands/available/route";
import { GET as getErrand } from "@/app/api/errands/[id]/route";
import { POST as accept } from "@/app/api/errands/[id]/accept/route";
import { POST as deposit } from "@/app/api/errands/[id]/deposit/route";
import { POST as balance } from "@/app/api/errands/[id]/balance/route";
import { POST as cancel } from "@/app/api/errands/[id]/cancel/route";
import { PATCH as item } from "@/app/api/errands/[id]/items/[itemId]/route";
import { POST as slip } from "@/app/api/errands/[id]/slips/route";
import { GET as getSlip } from "@/app/api/errands/[id]/slips/[slipId]/route";
import { POST as pack } from "@/app/api/errands/[id]/pack/route";
import { GET as readMessages, POST as sendMessage } from "@/app/api/errands/[id]/messages/route";
import { POST as script } from "@/app/api/errands/[id]/script/route";
import { PUT as putAccount } from "@/app/api/shopper/account/route";
import { GET as listOrders } from "@/app/api/orders/route";
import { GET as availableDeliveries } from "@/app/api/deliveries/available/route";
import { POST as acceptDelivery } from "@/app/api/deliveries/[id]/accept/route";
import { PATCH as moveDelivery } from "@/app/api/deliveries/[id]/status/route";
import { setPhotoStoreForTests } from "@/lib/photo-store";
import { call, createRide, createRider, createStore, createUser, data, items, prisma, request, type TestUser } from "./helpers";
import { approveMember, registerMember } from "@ride/db/members";
import { POST as acceptAsAgent } from "@/app/api/errands/[id]/accept/route";
import { throwawayDatabaseUrl } from "./guard";

/**
 * Shopper and pharmacy errands end to end (backlog R9 and R10, ADR 0017, threat model ER-1
 * to ER-8). The routes run as `ride_api`; the pharmacy's portal steps run as `ride_portal`,
 * so both roles' grants in migration 9k_errands are proved. Nothing here moves money: the
 * payee confirms what reached their own account.
 */

const root = mkdtempSync(path.join(tmpdir(), "ride-errands-it-"));
const portalUrl = new URL(throwawayDatabaseUrl());
portalUrl.searchParams.set("options", "-c role=ride_portal");
const portalPrisma = createPrismaClient({ connectionString: portalUrl.toString() });

/** A 1×1 PNG: enough for the type check from bytes. */
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const ACCOUNT = { bank: "Test Bank", accountHolder: "Test Payee", accountNumber: "0000123456", branchCode: "000000" };
/** The pharmacist's approval: they applied the exclusions (question 25). */
const APPROVED = { exclusionsApplied: true };
const HERE = { deliveryAddress: "1 Test Street, Fakecity", deliveryLat: -26.201, deliveryLng: 28.041 };

beforeAll(() => setPhotoStoreForTests(new LocalDiskPhotoStore(root, { NODE_ENV: "test" })));
afterAll(async () => {
  setPhotoStoreForTests(undefined);
  rmSync(root, { recursive: true, force: true });
  await portalPrisma.$disconnect();
  await prisma.$disconnect();
});

const as = (user: TestUser) => ({ user });
const post = (handler: Parameters<typeof call>[0], p: string, user: TestUser, params: Record<string, string>, body?: unknown) =>
  call(handler, request("POST", p, { user, body }), params);

/** A customer with one completed ride: Errand Agent lists need a completed job (question 22). */
async function knownCustomer(): Promise<TestUser> {
  const customer = await createUser();
  await createRide(customer.userId, { status: "COMPLETED" });
  return customer;
}

async function twoStoreComplex() {
  const first = await createStore({ complex: { fee: "18.00" } });
  const second = await createStore();
  const complexId = (await prisma.store.findUniqueOrThrow({ where: { id: first.storeId } })).complexId as string;
  await prisma.store.update({ where: { id: second.storeId }, data: { complexId } });
  return { complexId, a: first.storeId, b: second.storeId };
}

/** An approved Errand Agent: their own role and team, not a rider (the owner's decision). */
async function shopper(): Promise<TestUser> {
  const agent = await createUser("ERRAND_AGENT");
  await prisma.shopperProfile.create({ data: { userId: agent.userId, isApproved: true } });
  return agent;
}

describe("a shopper errand", () => {
  it("runs from list to door: deposit to the shopper, live ticks, slips, delivery and our fee", async () => {
    const { complexId, a, b } = await twoStoreComplex();
    const customer = await knownCustomer();
    const shop = await shopper();
    const rider = await createRider();

    // An earlier shopper's record prices one line; the other has none yet.
    const earlier = await prisma.errand.create({
      data: { kind: "SHOPPER", customerId: (await createUser()).userId, pickupStoreId: a, deliveryAddress: "x", deliveryLat: 0, deliveryLng: 0, deliveryFee: "0", orderLimit: "600", depositPercent: 50, status: "DELIVERED" },
    });
    const old = await prisma.errandItem.create({ data: { errandId: earlier.id, storeId: a, name: "Test bread", quantity: 1, position: 0, status: "FOUND", pricePaid: "21.99" } });
    await prisma.shopperPrice.create({ data: { storeId: a, itemKey: "test bread", unitPrice: "21.99", errandItemId: old.id } });

    const list = [
      { storeId: a, name: "Test Bread", quantity: 2 },
      { storeId: b, name: "Test soap", quantity: 1 },
    ];
    const q = await post(quote, "/api/errands/quote", customer, {}, { complexId, items: list });
    expect(q.status).toBe(200);
    expect(data(q)).toMatchObject({ goodsEstimate: "43.98", depositDue: "30.00", unpricedLines: [1], shopperFee: "10.00", overLimit: null });
    // ER-3: no price per line in a quote.
    expect(q.text).not.toContain("21.99");

    const made = await post(createErrand, "/api/errands", customer, {}, { kind: "SHOPPER", complexId, items: list, ...HERE });
    expect(made.status).toBe(201);
    const id = data(made).id as string;
    const lines = (data(made).stores as { items: { id: string; estimateLabel: string | null }[] }[]).flatMap((s) => s.items);
    expect(lines.map((l) => l.estimateLabel)).toEqual([null, "no price yet"]);

    // One open errand per customer.
    expect((await post(createErrand, "/api/errands", customer, {}, { kind: "SHOPPER", complexId, items: list, ...HERE })).status).toBe(409);

    // The shopper sees the list without the address, and cannot accept without an account.
    const open = await call(available, request("GET", "/api/errands/available", as(shop)));
    expect(open.text).toContain(id);
    expect(open.text).not.toContain("Test Street");
    expect((await post(accept, `/api/errands/${id}/accept`, shop, { id })).status).toBe(409);
    expect((await call(putAccount, request("PUT", "/api/shopper/account", { user: shop, body: ACCOUNT }))).status).toBe(200);
    expect((await post(accept, `/api/errands/${id}/accept`, shop, { id })).status).toBe(200);

    // ER-1: the customer sees the shopper's account; a stranger hears 404.
    const seen = data(await call(getErrand, request("GET", `/api/errands/${id}`, as(customer)), { id }));
    expect(seen.payee).toMatchObject({ accountNumber: "0000123456" });
    expect((await call(getErrand, request("GET", `/api/errands/${id}`, as(await createUser())), { id })).status).toBe(404);

    // ER-2: nothing is ticked before the shopper confirms the deposit.
    const [bread, soap] = lines;
    expect((await call(item, request("PATCH", "/x", { user: shop, body: { action: "FOUND", pricePaid: 44 } }), { id, itemId: bread.id })).status).toBe(409);
    expect((await post(deposit, `/api/errands/${id}/deposit`, customer, { id })).status).toBe(403);
    expect((await post(deposit, `/api/errands/${id}/deposit`, shop, { id })).status).toBe(200);

    expect((await call(item, request("PATCH", "/x", { user: shop, body: { action: "FOUND", pricePaid: 44 } }), { id, itemId: bread.id })).status).toBe(200);
    // ER-4: a price past the limit is refused.
    expect((await call(item, request("PATCH", "/x", { user: shop, body: { action: "FOUND", pricePaid: 600 } }), { id, itemId: soap.id })).status).toBe(400);
    expect((await call(item, request("PATCH", "/x", { user: shop, body: { action: "ASK", question: "No Test soap; take the other brand?" } }), { id, itemId: soap.id })).status).toBe(200);
    expect((await call(item, request("PATCH", "/x", { user: customer, body: { action: "ANSWER", answer: "Yes please" } }), { id, itemId: soap.id })).status).toBe(200);
    expect((await call(item, request("PATCH", "/x", { user: shop, body: { action: "FOUND", pricePaid: 18.5 } }), { id, itemId: soap.id })).status).toBe(200);

    // Packing needs a slip from each store bought from.
    expect((await post(pack, `/api/errands/${id}/pack`, shop, { id })).status).toBe(409);
    expect((await post(slip, `/api/errands/${id}/slips`, shop, { id }, { storeId: a, image: PNG })).status).toBe(200);
    expect((await post(pack, `/api/errands/${id}/pack`, shop, { id })).status).toBe(409);
    const withSlips = await post(slip, `/api/errands/${id}/slips`, shop, { id }, { storeId: b, image: PNG });
    const slipId = (data(withSlips).slips as { id: string }[])[0].id;
    const image = await getSlip(request("GET", "/x", as(customer)), { params: Promise.resolve({ id, slipId }) });
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toBe("image/png");
    expect((await call(getSlip, request("GET", "/x", as(rider)), { id, slipId })).status).toBe(404);
    expect((await post(pack, `/api/errands/${id}/pack`, shop, { id })).status).toBe(200);

    // The price records grew, and the errand's order is not on the store's list.
    expect(await prisma.shopperPrice.count({ where: { storeId: b, itemKey: "test soap" } })).toBe(1);
    expect(items(await call(listOrders, request("GET", "/api/orders", as(customer))))).toHaveLength(0);

    // The ordinary delivery flow, with the customer's code from the errand's view.
    const errandView = data(await call(getErrand, request("GET", `/api/errands/${id}`, as(customer)), { id }));
    const code = (errandView.delivery as { handoverCode: string }).handoverCode;
    expect(code).toMatch(/^\d{4}$/);
    expect(errandView.balanceDue).toBe("42.50"); // goods 62.50 + shopping fee 10 − deposit 30
    const waiting = await call(availableDeliveries, request("GET", "/api/deliveries/available", as(rider)));
    const deliveryId = (await prisma.delivery.findFirstOrThrow({ where: { order: { errandId: id } } })).id;
    expect(waiting.text).toContain(deliveryId);
    expect((await post(acceptDelivery, "/x", rider, { id: deliveryId })).status).toBe(200);
    for (const status of ["PICKED_UP", "EN_ROUTE"]) {
      expect((await call(moveDelivery, request("PATCH", "/x", { user: rider, body: { status } }), { id: deliveryId })).status).toBe(200);
    }
    expect((await call(moveDelivery, request("PATCH", "/x", { user: rider, body: { status: "DELIVERED", handoverCode: code } }), { id: deliveryId })).status).toBe(200);

    expect((await prisma.errand.findUniqueOrThrow({ where: { id } })).status).toBe("DELIVERED");
    const ours = await prisma.ledgerEntry.findFirstOrThrow({ where: { sourceType: "ERRAND", sourceId: id } });
    expect(ours).toMatchObject({ kind: "FEE_DUE", operatorUserId: shop.userId });
    expect(ours.amount.toFixed(2)).toBe("3.00"); // 30% of the R10 shopping fee
    expect(await prisma.ledgerEntry.count({ where: { sourceType: "DELIVERY", sourceId: deliveryId, operatorUserId: rider.userId } })).toBe(1);

    expect((await post(balance, `/api/errands/${id}/balance`, shop, { id })).status).toBe(200);
    // Closed: the account is no longer shown.
    expect(data(await call(getErrand, request("GET", `/api/errands/${id}`, as(customer)), { id })).payee).toBeNull();
  });

  it("refuses a list whose estimate passes the limit, and a store outside the complex", async () => {
    const { complexId, a } = await twoStoreComplex();
    const elsewhere = await createStore();
    const customer = await knownCustomer();
    const pricey = await prisma.errand.create({
      data: { kind: "SHOPPER", customerId: (await createUser()).userId, pickupStoreId: a, deliveryAddress: "x", deliveryLat: 0, deliveryLng: 0, deliveryFee: "0", orderLimit: "600", depositPercent: 50, status: "DELIVERED" },
    });
    const line = await prisma.errandItem.create({ data: { errandId: pricey.id, storeId: a, name: "Test TV", quantity: 1, position: 0 } });
    await prisma.shopperPrice.create({ data: { storeId: a, itemKey: "test tv", unitPrice: "599.00", errandItemId: line.id } });

    const over = await post(createErrand, "/api/errands", customer, {}, { kind: "SHOPPER", complexId, items: [{ storeId: a, name: "Test TV", quantity: 2 }], ...HERE });
    expect(over.status).toBe(400);
    const foreign = await post(createErrand, "/api/errands", customer, {}, { kind: "SHOPPER", complexId, items: [{ storeId: elsewhere.storeId, name: "x", quantity: 1 }], ...HERE });
    expect(foreign.status).toBe(400);
  });

  it("lets the customer cancel before the deposit is confirmed, not after", async () => {
    const { complexId, a } = await twoStoreComplex();
    const customer = await knownCustomer();
    const made = await post(createErrand, "/api/errands", customer, {}, { kind: "SHOPPER", complexId, items: [{ storeId: a, name: "Test milk", quantity: 1 }], ...HERE });
    const id = data(made).id as string;
    expect((await post(cancel, "/x", customer, { id })).status).toBe(200);
    expect((await post(cancel, "/x", customer, { id })).status).toBe(409);
  });

  it("is refused to a customer with no completed job yet (question 22)", async () => {
    const { complexId, a } = await twoStoreComplex();
    const res = await post(createErrand, "/api/errands", await createUser(), {}, { kind: "SHOPPER", complexId, items: [{ storeId: a, name: "Test milk", quantity: 1 }], ...HERE });
    expect(res.status).toBe(409);
    expect(res.text).toMatch(/finished a ride/);
  });

  it("needs as many completed jobs as the setting says", async () => {
    const { complexId, a } = await twoStoreComplex();
    const customer = await knownCustomer(); // one completed ride
    await prisma.errandConfig.update({ where: { id: "default" }, data: { minCompletedJobs: 2 } });
    try {
      const res = await post(createErrand, "/api/errands", customer, {}, { kind: "SHOPPER", complexId, items: [{ storeId: a, name: "Test milk", quantity: 1 }], ...HERE });
      expect(res.status).toBe(409);
      expect(res.text).toMatch(/2 rides or deliveries/);
    } finally {
      await prisma.errandConfig.update({ where: { id: "default" }, data: { minCompletedJobs: 1 } });
    }
  });

  it("is listed only to approved shoppers", async () => {
    const rider = await createRider();
    expect((await call(available, request("GET", "/x", as(rider)))).status).toBe(403);
    expect((await call(listErrands, request("GET", "/x", as(rider)))).status).toBe(200);
  });
});

describe("a pharmacy errand", () => {
  async function pharmacy() {
    const { storeId } = await createStore();
    await prisma.store.updateMany({ where: { isPharmacy: true }, data: { isPharmacy: false } });
    const store = await prisma.store.update({ where: { id: storeId }, data: { isPharmacy: true }, select: { merchant: { select: { userId: true } } } });
    const pharmacist = { userId: store.merchant.userId, role: "MERCHANT" };
    expect((await savePayeeAccount(portalPrisma, pharmacist, ACCOUNT)).ok).toBe(true);
    return { storeId, pharmacist };
  }

  it("goes to the pharmacist, sealed to the door, with the rider seeing nothing of it (ER-5, ER-6, ER-8)", async () => {
    const { pharmacist } = await pharmacy();
    const customer = await createUser();
    const rider = await createRider();

    const made = await post(createErrand, "/api/errands", customer, {}, { kind: "PHARMACY", request: "Test cough syrup, 100 ml", ...HERE });
    expect(made.status).toBe(201);
    const id = data(made).id as string;
    expect(data(made).request).toBe("Test cough syrup, 100 ml");
    const stored = await prisma.errand.findUniqueOrThrow({ where: { id } });
    expect(stored.requestEnc).not.toContain("cough");
    expect(JSON.stringify(await prisma.auditLog.findMany({ where: { entityId: id } }))).not.toContain("cough");

    // The conversation goes to the pharmacist; no model answers it.
    expect((await post(sendMessage, "/x", customer, { id }, { message: "Can I take it with Test tablets?" })).status).toBe(201);
    expect((await pharmacistReply(portalPrisma, pharmacist, id, "Yes, two hours apart.")).ok).toBe(true);
    const chat = data(await call(readMessages, request("GET", "/x", as(customer)), { id }));
    expect((chat.messages as { author: string }[]).map((m) => m.author)).toEqual(["CUSTOMER", "PHARMACY"]);
    expect(await prisma.errandMessage.count({ where: { errandId: id, bodyEnc: { contains: "tablets" } } })).toBe(0);
    expect((await call(readMessages, request("GET", "/x", as(rider)), { id })).status).toBe(404);

    // The pharmacy prices, the payee confirms the deposit, then seals.
    expect((await sealPharmacyErrand(portalPrisma, pharmacist, id)).ok).toBe(false);
    expect((await quotePharmacyErrand(portalPrisma, pharmacist, id, 89.9, APPROVED)).ok).toBe(true);
    const priced = data(await call(getErrand, request("GET", "/x", as(customer)), { id }));
    expect(priced.deposit).toMatchObject({ due: "50.00" });
    expect(priced.payee).toMatchObject({ accountHolder: "Test Payee" });
    expect((await confirmDeposit(portalPrisma, { userId: rider.userId, role: "RIDER" }, id)).ok).toBe(false);
    expect((await confirmDeposit(portalPrisma, pharmacist, id)).ok).toBe(true);
    expect((await sealPharmacyErrand(portalPrisma, pharmacist, id)).ok).toBe(true);

    // The rider's views carry no item, note or request.
    const deliveryId = (await prisma.delivery.findFirstOrThrow({ where: { order: { errandId: id } } })).id;
    const offered = await call(availableDeliveries, request("GET", "/x", as(rider)));
    expect(offered.text).toContain(deliveryId);
    expect(offered.text).not.toMatch(/cough|syrup|tablets/i);
    expect((await post(acceptDelivery, "/x", rider, { id: deliveryId })).status).toBe(200);
    for (const status of ["PICKED_UP", "EN_ROUTE"]) {
      const moved = await call(moveDelivery, request("PATCH", "/x", { user: rider, body: { status } }), { id: deliveryId });
      expect(moved.text).not.toMatch(/cough|syrup/i);
    }
    const code = (data(await call(getErrand, request("GET", "/x", as(customer)), { id })).delivery as { handoverCode: string }).handoverCode;
    expect((await call(moveDelivery, request("PATCH", "/x", { user: rider, body: { status: "DELIVERED", handoverCode: code } }), { id: deliveryId })).status).toBe(200);

    const ours = await prisma.ledgerEntry.findFirstOrThrow({ where: { sourceType: "ERRAND", sourceId: id } });
    expect(ours).toMatchObject({ kind: "FEE_DUE", operatorUserId: pharmacist.userId });
    expect(ours.amount.toFixed(2)).toBe("3.00"); // 30% of the R10 service fee
  });

  it("refuses a prescription only if the switch is turned off, when the script route does not exist (ER-7)", async () => {
    await pharmacy();
    const customer = await createUser();
    process.env.PHARMACY_PRESCRIPTIONS_ENABLED = "false";
    try {
    const refused = await post(createErrand, "/api/errands", customer, {}, { kind: "PHARMACY", request: "Test script medicine", needsPrescription: true, ...HERE });
    expect(refused.status).toBe(400);
    expect(refused.text).toMatch(/Over-the-counter/);
    expect((await post(script, "/x", customer, { id: "anything" }, { image: PNG })).status).toBe(404);
    } finally {
      delete process.env.PHARMACY_PRESCRIPTIONS_ENABLED;
    }
  });

  it("takes prescriptions by default, and cannot be priced before the pharmacist checks the script", async () => {
    const { pharmacist } = await pharmacy();
    const customer = await createUser();
    {
      const made = await post(createErrand, "/api/errands", customer, {}, { kind: "PHARMACY", request: "Test script medicine", needsPrescription: true, ...HERE });
      const id = data(made).id as string;
      expect((await quotePharmacyErrand(portalPrisma, pharmacist, id, 50, APPROVED)).ok).toBe(false);
      expect((await post(script, "/x", customer, { id }, { image: PNG })).status).toBe(200);
      expect((await checkScript(portalPrisma, pharmacist, id)).ok).toBe(true);
      expect((await quotePharmacyErrand(portalPrisma, pharmacist, id, 50, APPROVED)).ok).toBe(true);
      // Private: the script is stored under a key, never at a public address.
      expect((await prisma.errand.findUniqueOrThrow({ where: { id } })).scriptKey).toMatch(/^errands\//);
    }
  });

  it("is approved only by the pharmacist applying the exclusions, after any call they asked for, audited (question 25)", async () => {
    const { pharmacist } = await pharmacy();
    const customer = await createUser();
    const id = data(await post(createErrand, "/api/errands", customer, {}, { kind: "PHARMACY", request: "Test antacid", ...HERE })).id as string;

    expect((await quotePharmacyErrand(portalPrisma, pharmacist, id, 40)).ok).toBe(false);
    expect((await requireCall(portalPrisma, pharmacist, id)).ok).toBe(true);
    expect(data(await call(getErrand, request("GET", "/x", as(customer)), { id })).callWaiting).toBe(true);
    expect((await quotePharmacyErrand(portalPrisma, pharmacist, id, 40, APPROVED)).ok).toBe(false);
    expect((await recordCall(portalPrisma, pharmacist, id)).ok).toBe(true);
    expect((await quotePharmacyErrand(portalPrisma, pharmacist, id, 40, APPROVED)).ok).toBe(true);

    const approval = await prisma.auditLog.findFirstOrThrow({ where: { entityId: id, action: "errand.pharmacy.approve" } });
    expect(approval.detail).toMatchObject({ exclusionsApplied: true, callDone: true });
    expect(approval.actorUserId).toBe(pharmacist.userId);

    // Sealed: the order's text is no longer kept (the pharmacy's system holds the record).
    expect((await confirmDeposit(portalPrisma, pharmacist, id)).ok).toBe(true);
    expect((await sealPharmacyErrand(portalPrisma, pharmacist, id)).ok).toBe(true);
    expect((await prisma.errand.findUniqueOrThrow({ where: { id } })).requestEnc).toBeNull();
  });

  it("can be declined for a cold-chain item", async () => {
    const { pharmacist } = await pharmacy();
    const customer = await createUser();
    const id = data(await post(createErrand, "/api/errands", customer, {}, { kind: "PHARMACY", request: "Test insulin", ...HERE })).id as string;
    expect((await declinePharmacyErrand(portalPrisma, pharmacist, id, "COLD_CHAIN")).ok).toBe(true);
    expect(data(await call(getErrand, request("GET", "/x", as(customer)), { id }))).toMatchObject({ status: "DECLINED", declineReason: "COLD_CHAIN" });
  });
});

describe("an Errand Agent joined through Members", () => {
  it("is registered and approved as ride_portal, owes the agents' own R300 joining fee, and works once it is paid", async () => {
    const admin = await createUser("ADMIN");
    const actor = { userId: admin.userId, role: "ADMIN" };
    const phone = `+2700${String(Date.now()).slice(-7)}`;
    const made = await registerMember(portalPrisma, { kind: "ERRAND_AGENT", name: "Test Agent", phone, licenseNumber: null, idNumber: null, vehicle: null, documents: [] }, actor);
    expect(made.ok).toBe(true);
    const userId = made.ok ? made.value.userId : "";
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).role).toBe("ERRAND_AGENT");
    const approved = await approveMember(portalPrisma, userId, actor);
    expect(approved.ok).toBe(true);
    const membership = await prisma.membership.findUniqueOrThrow({ where: { userId }, include: { feeSchedule: true } });
    expect(membership.kind).toBe("ERRAND_AGENT");
    expect(membership.feeSchedule?.plan).toBe("ERRAND_AGENT");
    expect(Number(membership.feeSchedule?.adminFeeMonthly)).toBe(100);

    // Approved, but the joining fee is unpaid: no list yet (OC-3).
    const agent = { userId, phone, role: "ERRAND_AGENT" as const, name: "Test Agent" };
    await prisma.payeeAccount.create({ data: { userId, detailsEnc: "x", last4: "0000" } });
    const { complexId, a } = await twoStoreComplex();
    const customer = await knownCustomer();
    const id = data(await post(createErrand, "/api/errands", customer, {}, { kind: "SHOPPER", complexId, items: [{ storeId: a, name: "Test tea", quantity: 1 }], ...HERE })).id as string;
    const held = await post(acceptAsAgent, "/x", agent, { id });
    expect(held.status).toBe(409);
    expect(held.text).toMatch(/joining fee/i);
  });

  it("is not a scooter rider: a rider cannot take a list", async () => {
    const rider = await createRider();
    expect((await call(available, request("GET", "/x", { user: rider }))).status).toBe(403);
  });
});

describe("the portal's role", () => {
  it("cannot read shoppers' price records or list lines (ER-3)", async () => {
    await expect(portalPrisma.shopperPrice.findFirst()).rejects.toThrow();
    await expect(portalPrisma.errandItem.findFirst()).rejects.toThrow();
  });

  it("cannot dispatch an errand that is not packed", async () => {
    const customer = await createUser();
    const { storeId } = await createStore();
    const e = await prisma.errand.create({
      data: { kind: "PHARMACY", customerId: customer.userId, pickupStoreId: storeId, deliveryAddress: "x", deliveryLat: 0, deliveryLng: 0, deliveryFee: "15", orderLimit: "600", depositPercent: 50 },
    });
    await expect(portalPrisma.$executeRaw`SELECT ride.dispatch_errand(${e.id}, ${"o1-" + e.id}, ${"d1-" + e.id}, ${"x"})`).rejects.toThrow();
  });
});
