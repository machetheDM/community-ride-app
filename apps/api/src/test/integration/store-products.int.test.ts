import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import { createPrismaClient } from "@ride/db";
import { approveMember, recordMemberPayment, registerMember } from "@ride/db/members";
import { PLAIN_SHELF, addProduct, editProduct, setProductOnSale, type ProductScope } from "@ride/db/products";
import { TERMS_VERSION } from "@ride/db/terms";
import { registerStore, setStoreApproval, setStoreKind, type StoreKind } from "@ride/db/stores";
import { GET as listStores } from "@/app/api/stores/route";
import { GET as storePage } from "@/app/api/stores/[id]/route";
import { POST as placeOrder } from "@/app/api/orders/route";
import { GET as readOrder } from "@/app/api/orders/[id]/route";
import { PATCH as moveOrder } from "@/app/api/orders/[id]/status/route";
import { POST as agreeTerms } from "@/app/api/terms/route";
import { PATCH as patchRider } from "@/app/api/riders/me/route";
import { GET as availableJobs } from "@/app/api/deliveries/available/route";
import { POST as acceptJob } from "@/app/api/deliveries/[id]/accept/route";
import { PATCH as moveDelivery } from "@/app/api/deliveries/[id]/status/route";
import { auditRows, call, createProduct, createStore, createUser, fakePhone, prisma, request, type TestUser } from "./helpers";
import { throwawayDatabaseUrl } from "./guard";

/**
 * What a store sells (threat model OC-10), with the portal's steps run as
 * `ride_portal`, so the grants of migration 9s_store_products are proved.
 *
 * The first test makes nothing by hand: fixtures and seeded products hid, until
 * 27 December 2026, that no screen could add one.
 */

const asPortal = new URL(throwawayDatabaseUrl());
asPortal.searchParams.set("options", "-c role=ride_portal");
const portal = createPrismaClient({ connectionString: asPortal.toString() });

const ANY: ProductScope = { anyStore: true };
const KOTA = { name: "Test Kota", description: "Chips, polony and atchar", price: "35.00", stock: null };

let admin: TestUser;
const actor = () => ({ userId: admin.userId, role: "ADMIN" });

function must<T>(result: { ok: true; value: T } | { ok: false; error: string }): T {
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

async function newStore(kind: StoreKind | null = "Food") {
  const phone = fakePhone();
  const { storeId } = must(
    await registerStore(
      portal,
      {
        owner: { name: "Test Owner", phone, sameOwner: false },
        name: `Test Kota Shop ${randomUUID().slice(0, 6)}`,
        kind,
        description: null,
        phone: null,
        address: "Shop 2, 1 Test Road, Fakecity",
        complexId: null,
        position: { lat: -26.2, lng: 28.04 },
        deliveryFee: "20.00",
        minimumOrder: "0",
        hours: null,
      },
      actor()
    )
  );
  const { merchant, name } = await prisma.store.findUniqueOrThrow({
    where: { id: storeId },
    select: { name: true, merchant: { select: { id: true, userId: true } } },
  });
  const owner: TestUser = { userId: merchant.userId, phone, role: "MERCHANT", name: "Test Owner" };
  return { storeId, name, owner, scope: { merchantId: merchant.id } satisfies ProductScope };
}

type Menu = { categories: { products: { id: string; name: string; price: unknown }[] }[] };
async function menu(storeId: string) {
  const { status, body } = await call(storePage, request("GET", `/api/stores/${storeId}`), { id: storeId });
  return status === 200 ? (body.data as Menu).categories.flatMap((c) => c.products) : null;
}

beforeAll(async () => {
  admin = await createUser("ADMIN");
});

afterAll(async () => {
  await portal.$disconnect();
  await prisma.$disconnect();
});

describe("a store's first sale, using only what the screens offer", () => {
  it("goes from a new store and a new rider to a delivered order", async () => {
    const shop = await newStore();
    const asOwner = { userId: shop.owner.userId, role: "MERCHANT" };
    expect(await setStoreApproval(portal, { storeId: shop.storeId, approved: true }, actor())).toMatchObject({ ok: false });
    must(await addProduct(portal, shop.scope, { storeId: shop.storeId, ...KOTA }, asOwner));
    must(await setStoreApproval(portal, { storeId: shop.storeId, approved: true }, actor()));
    // My Store's switch (`toggleStoreOpen`), the same write under the same role.
    expect((await portal.store.updateMany({ where: { id: shop.storeId, ...shop.scope }, data: { isOpen: true } })).count).toBe(1);

    // Members: the scooter rider joins, is approved and pays; in the app, agrees to the terms and goes online.
    const riderPhone = fakePhone();
    const plate = `T${randomUUID().slice(0, 6).toUpperCase()}`;
    const { userId } = must(
      await registerMember(
        portal,
        {
          kind: "RIDER",
          name: "Test Rider",
          phone: riderPhone,
          licenseNumber: null,
          idNumber: null,
          vehicle: { type: "SCOOTER", make: "Testmake", model: "Testmodel", year: 2022, color: "Red", licensePlate: plate, seats: null },
          documents: [],
        },
        actor()
      )
    );
    const rider: TestUser = { userId, phone: riderPhone, role: "RIDER", name: "Test Rider" };
    const { terms } = must(await approveMember(portal, userId, actor()));
    must(
      await recordMemberPayment(
        portal,
        { userId, towards: "JOINING", amount: terms!.joiningFee.toFixed(2), method: "CASH", reference: "Test", entryKey: randomUUID() },
        actor()
      )
    );
    const agreed = await call(agreeTerms, request("POST", "/api/terms", { user: rider, body: { version: TERMS_VERSION, app: "driver" } }));
    expect(agreed.status).toBe(200);
    const online = await call(patchRider, request("PATCH", "/api/riders/me", { user: rider, body: { isOnline: true, currentLat: -26.203, currentLng: 28.043 } }));
    expect(online.status).toBe(200);

    // The customer finds the store by its tile's list, opens it and orders.
    const customer = await createUser();
    const found = await call(listStores, request("GET", `/api/stores?search=${encodeURIComponent(shop.name)}`));
    expect((found.body.data as { id: string }[]).map((s) => s.id)).toEqual([shop.storeId]);
    const [kota] = (await menu(shop.storeId))!;
    expect(kota).toMatchObject({ name: KOTA.name });
    const placed = await call(
      placeOrder,
      request("POST", "/api/orders", {
        user: customer,
        body: { storeId: shop.storeId, items: [{ productId: kota.id, quantity: 2 }], deliveryAddress: "12 Test Street, Testville", deliveryLat: -26.21, deliveryLng: 28.05 },
      })
    );
    expect(placed.status).toBe(201);
    const orderId = (placed.body.data as { id: string }).id;
    expect(Number((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).subtotal)).toBe(70);

    for (const status of ["CONFIRMED", "PREPARING", "READY_FOR_PICKUP"]) {
      expect((await call(moveOrder, request("PATCH", `/api/orders/${orderId}/status`, { user: shop.owner, body: { status } }), { id: orderId })).status).toBe(200);
    }

    const jobs = await call(availableJobs, request("GET", "/api/deliveries/available", { user: rider }));
    expect(jobs.status).toBe(200);
    const { id: deliveryId } = await prisma.delivery.findUniqueOrThrow({ where: { orderId }, select: { id: true } });
    expect(JSON.stringify(jobs.body.data)).toContain(deliveryId);
    expect((await call(acceptJob, request("POST", `/api/deliveries/${deliveryId}/accept`, { user: rider }), { id: deliveryId })).status).toBe(200);
    const step = (body: unknown) => call(moveDelivery, request("PATCH", `/api/deliveries/${deliveryId}/status`, { user: rider, body }), { id: deliveryId });
    expect((await step({ status: "PICKED_UP" })).status).toBe(200);
    expect((await step({ status: "EN_ROUTE" })).status).toBe(200);

    // The code is read off the customer's screen, as the rider would hear it at the door.
    const seen = await call(readOrder, request("GET", `/api/orders/${orderId}`, { user: customer }), { id: orderId });
    const handoverCode = /"handoverCode":"(\d{4})"/.exec(JSON.stringify(seen.body.data))?.[1];
    expect(handoverCode).toBeDefined();
    expect((await step({ status: "DELIVERED", handoverCode })).status).toBe(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("DELIVERED");
  });
});

describe("adding a product", () => {
  it("puts it on sale on the store's shelf, and audits it", async () => {
    const { storeId, scope, owner } = await newStore();
    const { productId } = must(await addProduct(portal, scope, { storeId, ...KOTA, stock: 4 }, { userId: owner.userId, role: "MERCHANT" }));
    const row = await prisma.product.findUniqueOrThrow({ where: { id: productId }, include: { category: true } });
    expect(row).toMatchObject({ isAvailable: true, stock: 4, imageUrl: null, category: { name: "Food" } });
    expect(await auditRows(productId)).toEqual([expect.objectContaining({ action: "product.add", actorUserId: owner.userId })]);
  });

  it("gives a store marked Other one plain shelf, which its kind then takes over", async () => {
    const { storeId, scope } = await newStore(null);
    must(await addProduct(portal, scope, { storeId, ...KOTA }, actor()));
    must(await addProduct(portal, scope, { storeId, ...KOTA, name: "Test Drink" }, actor()));
    must(await setStoreApproval(portal, { storeId, approved: true }, actor()));
    const shelves = () => prisma.storeCategory.findMany({ where: { storeId }, select: { name: true } });
    expect(await shelves()).toEqual([{ name: PLAIN_SHELF }]);
    expect(await menu(storeId)).toHaveLength(2);
    must(await setStoreKind(portal, { storeId, kind: "Food" }, actor()));
    expect(await shelves()).toEqual([{ name: "Food" }]);
    expect(await menu(storeId)).toHaveLength(2);
  });

  it("adds one when the form is sent three times at once, whatever the letters' case", async () => {
    const { storeId, scope } = await newStore();
    const names = ["Test Kota", "test kota", "TEST KOTA"];
    const results = await Promise.all(names.map((name) => addProduct(portal, scope, { storeId, ...KOTA, name }, actor())));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await prisma.product.count({ where: { storeId } })).toBe(1);
  });
});

describe("changing a product", () => {
  it("changes the price customers pay, and records both prices", async () => {
    const { storeId, scope } = await newStore();
    const { productId } = must(await addProduct(portal, scope, { storeId, ...KOTA }, actor()));
    must(await setStoreApproval(portal, { storeId, approved: true }, actor()));
    must(await editProduct(portal, scope, { productId, ...KOTA, name: "Test Big Kota", price: "42.50", stockSeen: null }, actor()));
    expect((await menu(storeId))![0]).toMatchObject({ name: "Test Big Kota" });
    expect(Number((await prisma.product.findUniqueOrThrow({ where: { id: productId } })).price)).toBe(42.5);
    expect((await auditRows(productId)).find((r) => r.action === "product.edit")?.detail).toMatchObject({ price: { from: "35.00", to: "42.50" } });
  });

  it("never puts back stock that an order took while the form was open", async () => {
    const { storeId, scope } = await newStore();
    const { productId } = must(await addProduct(portal, scope, { storeId, ...KOTA, stock: 5 }, actor()));
    await prisma.product.update({ where: { id: productId }, data: { stock: { decrement: 2 } } });
    const edit = (stock: number | null, stockSeen: number | null) => editProduct(portal, scope, { productId, ...KOTA, price: "36.00", stock, stockSeen }, actor());
    const now = () => prisma.product.findUniqueOrThrow({ where: { id: productId }, select: { stock: true, price: true } });

    // The count was not touched, so the new price is saved and the stock left alone.
    expect(await edit(5, 5)).toMatchObject({ ok: true });
    expect(await now()).toMatchObject({ stock: 3 });
    // It was changed from a count that is no longer true.
    expect(await edit(10, 5)).toMatchObject({ ok: false });
    expect(await now()).toMatchObject({ stock: 3 });
    expect(await edit(10, 3)).toMatchObject({ ok: true });
    expect(await edit(null, 10)).toMatchObject({ ok: true });
    expect(await now()).toMatchObject({ stock: null });
  });

  it("takes it off the menu and puts it back, once each", async () => {
    const { storeId, scope } = await newStore();
    const { productId } = must(await addProduct(portal, scope, { storeId, ...KOTA }, actor()));
    must(await setStoreApproval(portal, { storeId, approved: true }, actor()));
    const set = (onSale: boolean) => setProductOnSale(portal, scope, { productId, onSale }, actor());
    expect(await set(true)).toMatchObject({ ok: false });
    expect(await set(false)).toMatchObject({ ok: true });
    expect(await menu(storeId)).toEqual([]);
    expect(await set(true)).toMatchObject({ ok: true });
    expect(await menu(storeId)).toHaveLength(1);
  });

  it("refuses another product's name", async () => {
    const { storeId, scope } = await newStore();
    must(await addProduct(portal, scope, { storeId, ...KOTA }, actor()));
    const { productId } = must(await addProduct(portal, scope, { storeId, ...KOTA, name: "Test Drink" }, actor()));
    expect(await editProduct(portal, scope, { productId, ...KOTA, stockSeen: null }, actor())).toMatchObject({ ok: false });
  });
});

describe("whose products they are", () => {
  it("lets a store touch only its own, and an admin any", async () => {
    const mine = await newStore();
    const theirs = await createStore();
    const product = await createProduct(theirs.storeId);
    const tries = (scope: ProductScope) => [
      () => addProduct(portal, scope, { storeId: theirs.storeId, ...KOTA }, actor()),
      () => editProduct(portal, scope, { productId: product.id, ...KOTA, name: "Test Other", stockSeen: null }, actor()),
      () => setProductOnSale(portal, scope, { productId: product.id, onSale: false }, actor()),
    ];
    for (const attempt of tries(mine.scope)) expect(await attempt()).toMatchObject({ ok: false });
    expect(await prisma.product.findMany({ where: { storeId: theirs.storeId } })).toEqual([product]);
    for (const attempt of tries(ANY)) expect(await attempt()).toMatchObject({ ok: true });
  });

  it("leaves the partner pharmacy without a shelf, an admin's hand included", async () => {
    const { storeId } = await createStore();
    await prisma.store.update({ where: { id: storeId }, data: { isPharmacy: true, isApproved: false } });
    expect(await addProduct(portal, ANY, { storeId, ...KOTA }, actor())).toMatchObject({ ok: false });
  });
});
