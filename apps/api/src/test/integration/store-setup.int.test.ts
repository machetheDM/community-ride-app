import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import { createPrismaClient } from "@ride/db";
import { registerStore, setStoreApproval, type RegisterStoreInput } from "@ride/db/stores";
import { GET as listStores } from "@/app/api/stores/route";
import { auditRows, call, createDriver, createProduct, createStore, createUser, fakePhone, prisma, request, type TestUser } from "./helpers";
import { throwawayDatabaseUrl } from "./guard";

/**
 * Adding a store and its owner (threat model OC-7), with the portal's steps run
 * as `ride_portal`, so the grants of migration 9m_register_stores are proved.
 */

const asPortal = new URL(throwawayDatabaseUrl());
asPortal.searchParams.set("options", "-c role=ride_portal");
const portal = createPrismaClient({ connectionString: asPortal.toString() });

let admin: TestUser;
const actor = () => ({ userId: admin.userId, role: "ADMIN" });

function input(over: Partial<RegisterStoreInput> = {}, owner: Partial<RegisterStoreInput["owner"]> = {}): RegisterStoreInput {
  return {
    owner: { name: "Test Owner", phone: fakePhone(), sameOwner: false, ...owner },
    name: `Test Shop ${randomUUID().slice(0, 6)}`,
    description: null,
    phone: null,
    address: "Shop 9, 1 Test Road, Fakecity",
    complexId: null,
    position: { lat: -26.2, lng: 28.04 },
    deliveryFee: "18.00",
    minimumOrder: "0",
    hours: { open: "08:00", close: "18:00" },
    ...over,
  };
}

async function add(value: RegisterStoreInput) {
  const result = await registerStore(portal, value, actor());
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

async function seenByCustomers(storeId: string) {
  const { name } = await prisma.store.findUniqueOrThrow({ where: { id: storeId }, select: { name: true } });
  const { body } = await call(listStores, request("GET", `/api/stores?search=${encodeURIComponent(name)}`));
  return (body.data as { id: string }[]).some((s) => s.id === storeId);
}

beforeAll(async () => {
  admin = await createUser("ADMIN");
});

afterAll(async () => {
  await portal.$disconnect();
});

describe("adding a store", () => {
  it("makes the owner's login and a closed, hidden store, and audits it without the number", async () => {
    const value = input();
    const { storeId, newOwner } = await add(value);
    expect(newOwner).toBe(true);
    const store = await prisma.store.findUniqueOrThrow({ where: { id: storeId }, include: { merchant: { include: { user: true } } } });
    expect(store).toMatchObject({ isOpen: false, isApproved: false, isPharmacy: false, phone: value.owner.phone, openTime: "08:00" });
    expect(store.merchant.user).toMatchObject({ role: "MERCHANT", phone: value.owner.phone, isActive: true });
    const audit = await auditRows(storeId);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: "store.register", actorUserId: admin.userId });
    expect(JSON.stringify(audit)).not.toContain(value.owner.phone.slice(3));
    expect(await seenByCustomers(storeId)).toBe(false);
  });

  it("takes the complex's position when none is given, and refuses a closed complex", async () => {
    const { storeId } = await createStore({ complex: {} });
    const { complexId } = await prisma.store.findUniqueOrThrow({ where: { id: storeId } });
    const added = await add(input({ complexId, position: null, deliveryFee: null }));
    expect(await prisma.store.findUniqueOrThrow({ where: { id: added.storeId } })).toMatchObject({ complexId, lat: -26.2, lng: 28.04 });
    await prisma.complex.update({ where: { id: complexId! }, data: { isActive: false } });
    expect(await registerStore(portal, input({ complexId }), actor())).toMatchObject({ ok: false });
  });

  it("adds a second shop to an owner only when the admin says so", async () => {
    const first = input();
    const { storeId } = await add(first);
    expect(await registerStore(portal, input({}, { phone: first.owner.phone }), actor())).toMatchObject({ ok: false });
    const second = await add(input({}, { phone: first.owner.phone, sameOwner: true }));
    expect(second.newOwner).toBe(false);
    const [a, b] = await Promise.all([storeId, second.storeId].map((id) => prisma.store.findUniqueOrThrow({ where: { id } })));
    expect(b.merchantId).toBe(a.merchantId);
    // The same shop twice, and a ticked box for somebody unknown.
    expect(await registerStore(portal, input({ name: first.name.toUpperCase() }, { phone: first.owner.phone, sameOwner: true }), actor())).toMatchObject({ ok: false });
    expect(await registerStore(portal, input({}, { sameOwner: true }), actor())).toMatchObject({ ok: false });
  });

  it("refuses a number with another kind of account, a suspended owner and a pharmacy's login", async () => {
    const refuse = async (phone: string) =>
      expect(await registerStore(portal, input({}, { phone, sameOwner: true }), actor())).toMatchObject({ ok: false });
    await refuse((await createUser()).phone);
    await refuse((await createDriver()).phone);
    await refuse(admin.phone);
    const suspended = await createStore();
    await prisma.user.update({ where: { id: suspended.merchant.userId }, data: { isActive: false } });
    await refuse(suspended.merchant.phone);
    const pharmacy = await createStore();
    await prisma.store.update({ where: { id: pharmacy.storeId }, data: { isPharmacy: true, isApproved: false } });
    await refuse(pharmacy.merchant.phone);
  });

  it("adds one store when the form is sent three times at once", async () => {
    const value = input();
    const results = await Promise.all([1, 2, 3].map(() => registerStore(portal, value, actor())));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await prisma.store.count({ where: { name: value.name } })).toBe(1);
    expect(await prisma.user.count({ where: { phone: value.owner.phone } })).toBe(1);
  });
});

describe("showing a store to customers", () => {
  it("refuses an empty shop, then shows and hides it, audited, and only once each", async () => {
    const { storeId } = await add(input());
    const set = (approved: boolean) => setStoreApproval(portal, { storeId, approved }, actor());
    expect(await set(true)).toMatchObject({ ok: false });
    await createProduct(storeId, { available: false });
    expect(await set(true)).toMatchObject({ ok: false });
    await createProduct(storeId);
    expect(await set(true)).toMatchObject({ ok: true });
    expect(await seenByCustomers(storeId)).toBe(true);
    expect(await set(true)).toMatchObject({ ok: false });
    expect(await set(false)).toMatchObject({ ok: true });
    expect(await seenByCustomers(storeId)).toBe(false);
    expect((await auditRows(storeId)).map((r) => r.action).sort()).toEqual(["store.approve", "store.hide", "store.register"]);
  });
});
