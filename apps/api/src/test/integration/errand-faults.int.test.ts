import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";
import { readFileSync } from "node:fs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { LocalDiskPhotoStore } from "@ride/db/photo-store";
import { closeErrand, confirmDeposit, customerNumberForCall, quotePharmacyErrand, requireCall, sealPharmacyErrand } from "@ride/db/errand-ops";
import { recordOperatorEntry } from "@ride/db/members";
import { ownerDashboard } from "@ride/db/owner";
import { POST as createErrand } from "@/app/api/errands/route";
import { POST as quote } from "@/app/api/errands/quote/route";
import { GET as getErrand } from "@/app/api/errands/[id]/route";
import { POST as accept } from "@/app/api/errands/[id]/accept/route";
import { POST as deposit } from "@/app/api/errands/[id]/deposit/route";
import { POST as balance } from "@/app/api/errands/[id]/balance/route";
import { POST as cancel } from "@/app/api/errands/[id]/cancel/route";
import { PATCH as item } from "@/app/api/errands/[id]/items/[itemId]/route";
import { POST as slip } from "@/app/api/errands/[id]/slips/route";
import { POST as pack } from "@/app/api/errands/[id]/pack/route";
import { GET as readMessages } from "@/app/api/errands/[id]/messages/route";
import { POST as acceptDelivery } from "@/app/api/deliveries/[id]/accept/route";
import { PATCH as moveDelivery } from "@/app/api/deliveries/[id]/status/route";
import { PATCH as moveOrder } from "@/app/api/orders/[id]/status/route";
import { GET as statement } from "@/app/api/operators/me/statement/route";
import { setPhotoStoreForTests } from "@/lib/photo-store";
import type { Prisma } from "@ride/db";
import { ACTIVE_STATUSES, ownOrders } from "../../../../merchant-portal/src/lib/store-orders";
import { sentPushes } from "./fakes/notifications";
import { ACCOUNT, APPROVED, createPharmacy, HERE, knownCustomer, PNG, portalClient, shopper, twoStoreComplex } from "./errand-helpers";
import { auditRows, call, createOrder, createRider, createUser, data, prisma, request, type TestUser } from "./helpers";

/**
 * The faults found in review of the errands pull request (22 December 2026): each test here
 * failed on the code as it was. The routes run as `ride_api`, the portal's steps as
 * `ride_portal`.
 */

const root = mkdtempSync(path.join(tmpdir(), "ride-errand-faults-it-"));
const portalPrisma = portalClient();

beforeAll(() => setPhotoStoreForTests(new LocalDiskPhotoStore(root, { NODE_ENV: "test" })));
beforeEach(() => {
  sentPushes.length = 0;
});
afterAll(async () => {
  setPhotoStoreForTests(undefined);
  rmSync(root, { recursive: true, force: true });
  await portalPrisma.$disconnect();
  await prisma.$disconnect();
});

const post = (handler: Parameters<typeof call>[0], user: TestUser, id: string, body?: unknown) =>
  call(handler, request("POST", "/x", { user, body }), { id });
const patchItem = (user: TestUser, id: string, itemId: string, body: unknown) =>
  call(item, request("PATCH", "/x", { user, body }), { id, itemId });
const view = async (user: TestUser, id: string) => data(await call(getErrand, request("GET", "/x", { user }), { id }));
const move = (rider: TestUser, id: string, body: unknown) => call(moveDelivery, request("PATCH", "/x", { user: rider, body }), { id });

let tokens = 0;
async function withToken<T extends TestUser>(user: T): Promise<T & { token: string }> {
  const token = `ExponentPushToken[test-${Date.now()}-${tokens++}]`;
  await prisma.user.update({ where: { id: user.userId }, data: { pushToken: token } });
  return { ...user, token };
}
const pushesTo = (token: string) => sentPushes.filter((p) => p.tokens.includes(token));

async function agentWithAccount() {
  const agent = await withToken(await shopper());
  await prisma.payeeAccount.create({ data: { userId: agent.userId, detailsEnc: (await import("@ride/db/crypto")).encryptField(JSON.stringify(ACCOUNT)), last4: "3456" } });
  return agent;
}

/** A list of one item nobody has priced, the usual case at launch. */
async function unpricedList(names = ["Test rice"]) {
  const { complexId, a } = await twoStoreComplex();
  const customer = await withToken(await knownCustomer());
  const items = names.map((name) => ({ storeId: a, name, quantity: 1 }));
  const res = await call(createErrand, request("POST", "/x", { user: customer, body: { kind: "SHOPPER", complexId, items, ...HERE } }));
  expect(res.status).toBe(201);
  const id = data(res).id as string;
  const lines = await prisma.errandItem.findMany({ where: { errandId: id }, orderBy: { position: "asc" }, select: { id: true } });
  return { id, customer, complexId, storeId: a, items: lines.map((l) => l.id) };
}

/** Taken, priced at R100 by the agent, and the R50 deposit confirmed. */
async function shoppingErrand() {
  const list = await unpricedList();
  const agent = await agentWithAccount();
  expect((await post(accept, agent, list.id)).status).toBe(200);
  expect((await patchItem(agent, list.id, list.items[0], { action: "PRICE", price: 100 })).status).toBe(200);
  expect((await post(deposit, agent, list.id)).status).toBe(200);
  return { ...list, agent };
}

async function packedErrand() {
  const errand = await shoppingErrand();
  expect((await patchItem(errand.agent, errand.id, errand.items[0], { action: "FOUND", pricePaid: 95 })).status).toBe(200);
  expect((await post(slip, errand.agent, errand.id, { storeId: errand.storeId, image: PNG })).status).toBe(200);
  expect((await post(pack, errand.agent, errand.id)).status).toBe(200);
  const delivery = await prisma.delivery.findFirstOrThrow({ where: { order: { errandId: errand.id } } });
  return { ...errand, deliveryId: delivery.id, orderId: delivery.orderId };
}

async function deliver(errand: { id: string; customer: TestUser; deliveryId: string }) {
  const rider = await createRider();
  expect((await post(acceptDelivery, rider, errand.deliveryId)).status).toBe(200);
  for (const status of ["PICKED_UP", "EN_ROUTE"]) expect((await move(rider, errand.deliveryId, { status })).status).toBe(200);
  const code = ((await view(errand.customer, errand.id)).delivery as { handoverCode: string }).handoverCode;
  expect((await move(rider, errand.deliveryId, { status: "DELIVERED", handoverCode: code })).status).toBe(200);
  return rider;
}

const admin = async () => {
  const user = await createUser("ADMIN");
  return { userId: user.userId, role: "ADMIN" };
};

describe("1. the deposit is never R0", () => {
  it("quotes no deposit while a line has no price, instead of a R0 one", async () => {
    const { complexId, a } = await twoStoreComplex();
    const q = await call(quote, request("POST", "/x", { user: await knownCustomer(), body: { complexId, items: [{ storeId: a, name: "Test rice", quantity: 1 }] } }));
    expect(data(q)).toMatchObject({ unpricedLines: [0], depositDue: null });
  });

  it("holds shopping until the agent has priced every unpriced line, then asks for half of it", async () => {
    const list = await unpricedList(["Test rice", "Test oil"]);
    const agent = await agentWithAccount();
    expect((await post(accept, agent, list.id)).status).toBe(200);

    // No price, so no deposit to pay or confirm, and no account to pay it into yet.
    expect((await post(deposit, agent, list.id)).status).toBe(409);
    expect(await view(list.customer, list.id)).toMatchObject({ status: "ACCEPTED", deposit: { due: null }, payee: null });

    expect((await patchItem(list.customer, list.id, list.items[0], { action: "PRICE", price: 60 })).status).toBe(404);
    expect((await patchItem(agent, list.id, list.items[0], { action: "PRICE", price: 0 })).status).toBe(400);
    expect((await patchItem(agent, list.id, list.items[0], { action: "PRICE", price: 60 })).status).toBe(200);
    expect((await view(list.customer, list.id)).deposit).toMatchObject({ due: null });
    expect((await patchItem(agent, list.id, list.items[1], { action: "PRICE", price: 45 })).status).toBe(200);

    const priced = await view(list.customer, list.id);
    expect(priced).toMatchObject({ deposit: { due: "60.00" }, goods: { estimate: "105.00" }, payee: { accountNumber: ACCOUNT.accountNumber } });
    expect((await post(deposit, agent, list.id)).status).toBe(200);
    // The price is the agent's estimate, not a till price: it never feeds the next customer's estimate.
    expect(await prisma.shopperPrice.count({ where: { errandItemId: { in: list.items } } })).toBe(0);
  });

  it("prices two lines sent at the same moment and still works the deposit out", async () => {
    const list = await unpricedList(["Test rice", "Test oil"]);
    const agent = await agentWithAccount();
    await post(accept, agent, list.id);
    const both = await Promise.all(list.items.map((itemId) => patchItem(agent, list.id, itemId, { action: "PRICE", price: 50 })));
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect((await view(list.customer, list.id)).deposit).toMatchObject({ due: "50.00" });
  });

  it("refuses prices past the limit and tells the customer", async () => {
    const list = await unpricedList();
    const agent = await agentWithAccount();
    await post(accept, agent, list.id);
    sentPushes.length = 0;
    expect((await patchItem(agent, list.id, list.items[0], { action: "PRICE", price: 601 })).status).toBe(400);
    expect(pushesTo(list.customer.token)).toHaveLength(1);
    expect((await post(cancel, list.customer, list.id)).status).toBe(200);
  });

  it("cannot be stored as R0, whatever the code does", async () => {
    const list = await unpricedList();
    await expect(prisma.errand.update({ where: { id: list.id }, data: { depositDue: "0" } })).rejects.toThrow();
  });
});

describe("2 and 3. an errand that is stuck", () => {
  it("is closed by an admin after a failed delivery, and the customer can send another", async () => {
    const errand = await packedErrand();
    const rider = await createRider();
    await post(acceptDelivery, rider, errand.deliveryId);
    await move(rider, errand.deliveryId, { status: "PICKED_UP" });
    expect((await move(rider, errand.deliveryId, { status: "FAILED", failReason: "Nobody home" })).status).toBe(200);
    expect((await post(cancel, errand.customer, errand.id)).status).toBe(409);

    const by = await admin();
    expect(await closeErrand(portalPrisma, by, errand.id, "DELIVERY_FAILED")).toEqual({ ok: true, value: { depositReturnDue: true } });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: errand.orderId } })).status).toBe("CANCELLED");
    const closed = await view(errand.customer, errand.id);
    expect(closed).toMatchObject({ status: "CANCELLED", closed: { reason: "DELIVERY_FAILED", depositReturnDue: true, deposit: "50.00" }, payee: null });
    // We never held it, so nothing says it was refunded.
    expect(JSON.stringify(closed)).not.toMatch(/refunded/i);
    expect((await auditRows(errand.id)).find((r) => r.action === "errand.close")).toMatchObject({
      actorUserId: by.userId,
      detail: { from: "PACKED", reason: "DELIVERY_FAILED", depositReturnDue: true },
    });
    expect(await prisma.ledgerEntry.count({ where: { sourceType: "ERRAND", sourceId: errand.id } })).toBe(0);

    const again = await call(createErrand, request("POST", "/x", {
      user: errand.customer,
      body: { kind: "SHOPPER", complexId: errand.complexId, items: [{ storeId: errand.storeId, name: "Test tea", quantity: 1 }], ...HERE },
    }));
    expect(again.status).toBe(201);
  });

  it("is closed by an admin when the agent goes quiet after the deposit", async () => {
    const errand = await shoppingErrand();
    expect((await post(cancel, errand.customer, errand.id)).status).toBe(409);
    expect((await closeErrand(portalPrisma, await admin(), errand.id, "NO_REPLY")).ok).toBe(true);
    // The agent is told to return it, and cannot carry on.
    expect(await view(errand.agent, errand.id)).toMatchObject({ status: "CANCELLED", closed: { depositReturnDue: true } });
    expect((await patchItem(errand.agent, errand.id, errand.items[0], { action: "FOUND", pricePaid: 90 })).status).toBe(409);
  });

  it("frees a rider who holds the bags, and nobody can deliver it afterwards", async () => {
    const errand = await packedErrand();
    const rider = await createRider();
    await post(acceptDelivery, rider, errand.deliveryId);
    expect((await closeErrand(portalPrisma, await admin(), errand.id, "NO_REPLY")).ok).toBe(true);
    expect((await prisma.delivery.findUniqueOrThrow({ where: { id: errand.deliveryId } })).status).toBe("FAILED");
    expect((await move(rider, errand.deliveryId, { status: "PICKED_UP" })).status).toBe(409);
    const other = await packedErrand();
    expect((await post(acceptDelivery, rider, other.deliveryId)).status).toBe(200);
  });

  it("closes only with a listed reason, only for an admin, and never one already finished", async () => {
    const errand = await shoppingErrand();
    expect((await closeErrand(portalPrisma, await admin(), errand.id, "because")).ok).toBe(false);
    expect((await closeErrand(portalPrisma, { userId: errand.agent.userId, role: "ERRAND_AGENT" }, errand.id, "NO_REPLY")).ok).toBe(false);
    expect((await closeErrand(portalPrisma, { userId: errand.customer.userId, role: "ADMIN" }, errand.id, "NO_REPLY")).ok).toBe(false);
    expect((await closeErrand(portalPrisma, await admin(), errand.id, "NO_REPLY")).ok).toBe(true);
    expect((await closeErrand(portalPrisma, await admin(), errand.id, "NO_REPLY")).ok).toBe(false);
  });

  it("does not touch a delivery whose errand is still open, whoever calls the function", async () => {
    const errand = await packedErrand();
    await expect(portalPrisma.$executeRaw`SELECT ride.close_errand_delivery(${errand.id})`).rejects.toThrow();
  });
});

describe("4. one open errand per customer", () => {
  it("holds against lists sent at the same moment", async () => {
    const { complexId, a } = await twoStoreComplex();
    const customer = await knownCustomer();
    const body = { kind: "SHOPPER", complexId, items: [{ storeId: a, name: "Test milk", quantity: 1 }], ...HERE };
    const all = await Promise.all(Array.from({ length: 6 }, () => call(createErrand, request("POST", "/x", { user: customer, body }))));
    expect(all.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409, 409]);
    expect(await prisma.errand.count({ where: { customerId: customer.userId } })).toBe(1);
  });
});

describe("5 and 6. what an agent owes", () => {
  const owe = (operatorUserId: string, amount: string) =>
    prisma.ledgerEntry.create({ data: { operatorUserId, kind: "FEE_DUE", amount, sourceType: "ERRAND", sourceId: `test-${operatorUserId}` } });

  it("keeps an agent over the limit from taking a list until a payment is recorded", async () => {
    const list = await unpricedList();
    const agent = await agentWithAccount();
    await owe(agent.userId, "900.00");
    const refused = await post(accept, agent, list.id);
    expect(refused.status).toBe(403);
    expect(refused.text).toMatch(/R500/);
    expect((await call(statement, request("GET", "/x", { user: agent }))).text).toContain('"paused":true');

    const paid = await recordOperatorEntry(portalPrisma, { kind: "FEE_PAID", operatorUserId: agent.userId, amount: "900.00", note: "TEST EFT", entryKey: `key-${agent.userId}` }, await admin());
    expect(paid.ok).toBe(true);
    expect((await post(accept, agent, list.id)).status).toBe(200);
  });

  it("records the pharmacy's payment, and nobody else's who owes no fees", async () => {
    const { pharmacist } = await createPharmacy(portalPrisma);
    await owe(pharmacist.userId, "3.00");
    const by = await admin();
    const entry = (operatorUserId: string) => ({ kind: "FEE_PAID" as const, operatorUserId, amount: "3.00", note: "TEST EFT", entryKey: `key-${operatorUserId}` });
    expect((await recordOperatorEntry(portalPrisma, entry(pharmacist.userId), by)).ok).toBe(true);
    // The same form sent twice is recorded once.
    expect((await recordOperatorEntry(portalPrisma, entry(pharmacist.userId), by)).ok).toBe(true);
    expect(await prisma.ledgerEntry.count({ where: { operatorUserId: pharmacist.userId, kind: "FEE_PAID" } })).toBe(1);
    expect((await recordOperatorEntry(portalPrisma, entry((await createUser("MERCHANT")).userId), by)).ok).toBe(false);
    expect((await recordOperatorEntry(portalPrisma, entry((await createUser()).userId), by)).ok).toBe(false);
  });
});

describe("7. the owner's dashboard", () => {
  it("counts errand fees: the job, our 30%, and the agent and pharmacy among the members", async () => {
    const before = await ownerDashboard(portalPrisma, "day");
    const errand = await packedErrand();
    await deliver(errand);
    const after = await ownerDashboard(portalPrisma, "day");
    const fees = (d: typeof before) => d.sections.ERRAND_SHOPPING?.ourFees ?? 0;
    expect(Math.round((fees(after) - fees(before)) * 100)).toBe(300);
    // The shopping fee's R3 and the delivery fee's 30% of R18.
    expect(Math.round((after.total.ourFees - before.total.ourFees) * 100)).toBe(840);
    expect(after.members.find((m) => m.userId === errand.agent.userId)).toMatchObject({ kind: "ERRAND_AGENT", jobs: 1, ourFees: 3, owed: 3, approved: true });
    const { pharmacist } = await createPharmacy(portalPrisma);
    expect((await ownerDashboard(portalPrisma, "day")).members.find((m) => m.userId === pharmacist.userId)).toMatchObject({ kind: "PHARMACY" });
  });
});

describe("8. an alert when the next step starts", () => {
  it("reaches the right person at each step of a list, with no item, amount paid or account in it", async () => {
    const agent = await agentWithAccount();
    const list = await unpricedList(["Test secret rice"]);
    expect(pushesTo(agent.token)).toHaveLength(1); // a new list is waiting

    const step = async (run: () => Promise<{ status: number }>, to: string) => {
      sentPushes.length = 0;
      expect((await run()).status).toBe(200);
      expect(pushesTo(to)).toHaveLength(1);
    };
    const all: typeof sentPushes = [];
    const keep = () => all.push(...sentPushes);
    await step(() => post(accept, agent, list.id), list.customer.token); keep();
    await step(() => patchItem(agent, list.id, list.items[0], { action: "PRICE", price: 100 }), list.customer.token); keep();
    await step(() => post(deposit, agent, list.id), list.customer.token); keep();
    await step(() => patchItem(agent, list.id, list.items[0], { action: "ASK", question: "Take the other secret rice?" }), list.customer.token); keep();
    await step(() => patchItem(list.customer, list.id, list.items[0], { action: "ANSWER", answer: "Yes" }), agent.token); keep();
    await patchItem(agent, list.id, list.items[0], { action: "FOUND", pricePaid: 95 });
    await post(slip, agent, list.id, { storeId: list.storeId, image: PNG });
    const rider = await withToken(await createRider());
    await step(() => post(pack, agent, list.id), rider.token); keep();
    expect(pushesTo(list.customer.token)).toHaveLength(1);

    const deliveryId = (await prisma.delivery.findFirstOrThrow({ where: { order: { errandId: list.id } } })).id;
    await post(acceptDelivery, rider, deliveryId);
    for (const status of ["PICKED_UP", "EN_ROUTE"]) await move(rider, deliveryId, { status });
    const code = ((await view(list.customer, list.id)).delivery as { handoverCode: string }).handoverCode;
    await step(() => move(rider, deliveryId, { status: "DELIVERED", handoverCode: code }), agent.token); keep();
    expect(pushesTo(list.customer.token)).toHaveLength(1);
    expect(pushesTo(list.customer.token)[0].data).toMatchObject({ errandId: list.id, screen: "errand" });

    const text = JSON.stringify(all.map((p) => [p.title, p.body]));
    // "R95", not "95": the store's name in the riders' alert ends in random hex.
    expect(text).not.toMatch(/secret|rice|R95|0000123456|Test Bank/i);
  });

  it("reaches riders when the pharmacy seals, and never says pharmacy or medicine to anyone", async () => {
    const { errandAlert } = await import("@ride/db/errand-alerts");
    const { sendPushToMany, sendPushToUser } = await import("@/lib/notifications");
    const push = { toUser: sendPushToUser, toMany: sendPushToMany };
    const { pharmacist, storeId } = await createPharmacy(portalPrisma);
    const store = await prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { name: true } });
    const customer = await withToken(await createUser());
    const rider = await withToken(await createRider());
    const made = await call(createErrand, request("POST", "/x", { user: customer, body: { kind: "PHARMACY", request: "Test syrup", ...HERE } }));
    const id = data(made).id as string;
    expect((await quotePharmacyErrand(portalPrisma, pharmacist, id, 80, APPROVED)).ok).toBe(true);
    await errandAlert(portalPrisma, push, id, "APPROVED");
    expect((await confirmDeposit(portalPrisma, pharmacist, id)).ok).toBe(true);
    await errandAlert(portalPrisma, push, id, "DEPOSIT_CONFIRMED");
    expect((await sealPharmacyErrand(portalPrisma, pharmacist, id)).ok).toBe(true);
    await errandAlert(portalPrisma, push, id, "PACKED");
    expect(pushesTo(customer.token)).toHaveLength(3);
    expect(pushesTo(rider.token)).toHaveLength(1);
    const text = JSON.stringify(sentPushes.map((p) => [p.title, p.body]));
    expect(text).not.toMatch(/pharm|medicine|script|syrup/i);
    expect(text).not.toContain(store.name);
  });
});

describe("9. the payee's account", () => {
  it("stays until the rest is recorded as paid, and no longer", async () => {
    const errand = await packedErrand();
    await deliver(errand);
    expect(await view(errand.customer, errand.id)).toMatchObject({ status: "DELIVERED", payee: { accountNumber: ACCOUNT.accountNumber } });
    expect((await post(balance, errand.agent, errand.id)).status).toBe(200);
    expect((await view(errand.customer, errand.id)).payee).toBeNull();
  });

  it("matches what a pharmacy order's status line tells the customer to do", async () => {
    const { pharmacist } = await createPharmacy(portalPrisma);
    const customer = await createUser();
    const id = data(await call(createErrand, request("POST", "/x", { user: customer, body: { kind: "PHARMACY", request: "Test syrup", ...HERE } }))).id as string;
    await quotePharmacyErrand(portalPrisma, pharmacist, id, 80, APPROVED);
    await confirmDeposit(portalPrisma, pharmacist, id);
    await sealPharmacyErrand(portalPrisma, pharmacist, id);
    const deliveryId = (await prisma.delivery.findFirstOrThrow({ where: { order: { errandId: id } } })).id;
    await deliver({ id, customer, deliveryId });
    const owing = await view(customer, id);
    expect(owing.statusLine).toMatch(/Pay the rest/);
    expect(owing.payee).not.toBeNull();
    await prisma.errand.update({ where: { id }, data: { balanceConfirmedAt: new Date() } });
    const settled = await view(customer, id);
    expect(settled.statusLine).not.toMatch(/Pay the rest/);
    expect(settled.payee).toBeNull();
    expect(data(await call(readMessages, request("GET", "/x", { user: customer }), { id })).statusLine).toBe(settled.statusLine);
  });
});

describe("11. the customer's number", () => {
  it("is given to the pharmacist only while the call they asked for is waiting, and audited", async () => {
    const { pharmacist } = await createPharmacy(portalPrisma);
    const customer = await createUser();
    const id = data(await call(createErrand, request("POST", "/x", { user: customer, body: { kind: "PHARMACY", request: "Test syrup", ...HERE } }))).id as string;
    expect((await customerNumberForCall(portalPrisma, pharmacist, id)).ok).toBe(false);
    await requireCall(portalPrisma, pharmacist, id);
    expect(await customerNumberForCall(portalPrisma, pharmacist, id)).toEqual({ ok: true, value: { phone: customer.phone } });
    expect((await customerNumberForCall(portalPrisma, { userId: (await createUser("MERCHANT")).userId, role: "MERCHANT" }, id)).ok).toBe(false);
    const rows = await auditRows(id);
    expect(rows.filter((r) => r.action === "errand.pharmacy.call_dial")).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(customer.phone);
  });
});

describe("the store an errand is collected from", () => {
  it("never counts, lists or moves the errand's order as its own sale", async () => {
    const errand = await packedErrand();
    const { merchant } = await prisma.store.findUniqueOrThrow({ where: { id: errand.storeId }, select: { merchant: { select: { id: true, userId: true, user: { select: { phone: true } } } } } });
    const sale = await createOrder((await createUser()).userId, errand.storeId, { status: "DELIVERED" });
    await prisma.order.update({ where: { id: sale.id }, data: { deliveredAt: new Date() } });
    const mine = ownOrders(merchant.id);
    const ids = async (where: Prisma.OrderWhereInput) => (await portalPrisma.order.findMany({ where, select: { id: true } })).map((o) => o.id);

    // Every shape the store's pages add on top: a status, a day, one store, a count per store.
    expect(await ids(mine)).toEqual([sale.id]);
    expect(await ids(ownOrders(merchant.id, errand.storeId))).toEqual([sale.id]);
    expect(await ids({ ...mine, status: { in: [...ACTIVE_STATUSES] } })).toEqual([]);
    expect(await ids({ ...mine, createdAt: { gte: new Date(Date.now() - 86_400_000) } })).toEqual([sale.id]);
    const perStore = await portalPrisma.store.findUniqueOrThrow({ where: { id: errand.storeId }, select: { _count: { select: { orders: { where: mine } } } } });
    expect(perStore._count.orders).toBe(1);

    // The order buttons find it through the same rule, and the API refuses it outright.
    expect(await portalPrisma.order.findFirst({ where: { ...mine, id: errand.orderId } })).toBeNull();
    const asMerchant = { userId: merchant.userId, phone: merchant.user.phone, role: "MERCHANT" as const, name: "Test" };
    for (const status of ["CANCELLED", "PREPARING"]) {
      const res = await call(moveOrder, request("PATCH", "/x", { user: asMerchant, body: { status, cancelReason: "test" } }), { id: errand.orderId });
      expect(res.status).toBe(409);
    }
    expect((await prisma.order.findUniqueOrThrow({ where: { id: errand.orderId } })).status).toBe("READY_FOR_PICKUP");

    // Delivered, it is still not a sale.
    await deliver(errand);
    expect(await ids({ ...mine, status: "DELIVERED", deliveredAt: { gte: new Date(Date.now() - 86_400_000) } })).toEqual([sale.id]);
  });
});

describe("what the portal's pages say", () => {
  const page = (name: string) => readFileSync(path.join(__dirname, "../../../../merchant-portal/src/app/dashboard", name, "page.tsx"), "utf8");

  it("10. gives our share of both fees as the percentage the code takes", () => {
    expect(page("errands")).not.toMatch(/whole service fee/i);
  });

  it("11. prints no phone number on the pharmacy page", () => {
    expect(page("pharmacy")).not.toMatch(/phone/i);
  });

  it("12. calls no decided fee a placeholder in the migration", () => {
    const sql = readFileSync(path.join(__dirname, "../../../../../packages/db/prisma/migrations/9k_errands/migration.sql"), "utf8");
    expect(sql).not.toMatch(/placeholder/i);
  });
});
