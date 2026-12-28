import { randomUUID } from "node:crypto";
import { recordAuditStrict } from "./audit";
import { PLAIN_SHELF, type ProductScope } from "./products";
import type { Actor, StepResult } from "./members";
import type { PrismaClient } from "./generated/prisma/index";

/**
 * The owner's steps on stores (threat model OC-7): adding a store with its
 * owner's sign-in, and letting customers see it or hiding it. Used by the
 * portal's Server Actions and run as `ride_portal` in the integration suite.
 *
 * One business has one login. A second shop for somebody who already has one is
 * a real case, but only when the admin says so (`sameOwner`): otherwise a typed
 * number that happens to exist would hand one shop's orders to another's owner.
 */

type Db = Pick<PrismaClient, "$transaction">;

/**
 * The customer app's store tiles (`CATEGORIES` in `app/(tabs)/stores.tsx`, held
 * to this list by `store-form.test.ts`). A store is under a tile when one of its
 * shelves carries that word, so a store's kind is the name of its first shelf.
 */
export const STORE_KINDS = ["Food", "Grocery", "Pharmacy", "Fashion", "Hardware"] as const;
export type StoreKind = (typeof STORE_KINDS)[number];

/** The tiles a store is under, matched as `GET /api/stores?category=` matches them. */
export function storeKinds(shelves: { name: string }[]): StoreKind[] {
  return STORE_KINDS.filter((kind) => shelves.some((s) => s.name.toLowerCase().includes(kind.toLowerCase())));
}

export interface RegisterStoreInput {
  owner: { name: string; /** +27 and nine digits. */ phone: string; sameOwner: boolean };
  name: string;
  /** Null is "Other": no tile leads to it. Never sets `isPharmacy` (ADR 0017). */
  kind: StoreKind | null;
  description: string | null;
  /** The shop's own number; the owner's when null. */
  phone: string | null;
  address: string;
  /** Null for a stand-alone shop, which then needs its own position and delivery fee. */
  complexId: string | null;
  /** Null takes the complex's position. */
  position: { lat: number; lng: number } | null;
  /** Rands as a string. Null in a complex, which sets the fee for its stores. */
  deliveryFee: string | null;
  minimumOrder: string;
  hours: { open: string; close: string } | null;
}

export async function registerStore(
  db: Db,
  input: RegisterStoreInput,
  actor: Actor,
  ip: string | null = null
): Promise<StepResult<{ storeId: string; newOwner: boolean }>> {
  return db.$transaction(async (tx): Promise<StepResult<{ storeId: string; newOwner: boolean }>> => {
    // A double click, or two admins, must not add the owner or the store twice.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ride.register_store:${input.owner.phone}`}))`;

    const complex = input.complexId
      ? await tx.complex.findFirst({ where: { id: input.complexId, isActive: true }, select: { id: true, lat: true, lng: true } })
      : null;
    if (input.complexId && !complex) return { ok: false, error: "That complex is not active any more. Choose another." };
    const position = input.position ?? (complex ? { lat: complex.lat, lng: complex.lng } : null);
    if (!position) return { ok: false, error: "A shop outside a complex needs its latitude and longitude." };

    const person = await tx.user.findUnique({
      where: { phone: input.owner.phone },
      select: { role: true, isActive: true, merchantProfile: { select: { id: true, stores: { select: { name: true, isPharmacy: true } } } } },
    });
    let merchantId = person?.merchantProfile?.id;
    if (person) {
      if (person.role !== "MERCHANT" || !merchantId) {
        return { ok: false, error: "That number already has another kind of account. Use a number that belongs to the business." };
      }
      if (!person.isActive) return { ok: false, error: "That owner's account is suspended." };
      const stores = person.merchantProfile!.stores;
      // A pharmacy's login opens health data (ADR 0017), so it runs nothing else.
      if (stores.some((s) => s.isPharmacy)) return { ok: false, error: "That number is a pharmacy's login. A pharmacy always has its own." };
      if (!input.owner.sameOwner) {
        return { ok: false, error: "That number already runs a store. If this is the same owner's second shop, tick the box and save again." };
      }
      if (stores.some((s) => s.name.toLowerCase() === input.name.toLowerCase())) {
        return { ok: false, error: "This owner already has a store with that name." };
      }
    } else {
      // Never quietly make a new login when the admin meant an existing one.
      if (input.owner.sameOwner) return { ok: false, error: "No store owner has that number yet. Check it, or untick the box to add a new owner." };
      merchantId = randomUUID();
      await tx.$executeRaw`SELECT ride.register_store_owner(${randomUUID()}, ${merchantId}, ${input.owner.phone}, ${input.owner.name})`;
    }

    const store = await tx.store.create({
      data: {
        merchantId: merchantId!,
        complexId: complex?.id ?? null,
        name: input.name,
        description: input.description,
        phone: input.phone ?? input.owner.phone,
        address: input.address,
        ...position,
        isOpen: false,
        isApproved: false,
        openTime: input.hours?.open ?? null,
        closeTime: input.hours?.close ?? null,
        ...(input.deliveryFee === null ? {} : { deliveryFee: input.deliveryFee }),
        minimumOrder: input.minimumOrder,
        ...(input.kind ? { categories: { create: { name: input.kind } } } : {}),
      },
      select: { id: true },
    });
    await recordAuditStrict(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "store.register",
      entityType: "Store",
      entityId: store.id,
      ip,
      detail: { channel: "portal", merchantId, newOwner: !person, complexId: complex?.id ?? null, kind: input.kind },
    });
    return { ok: true, value: { storeId: store.id, newOwner: !person } };
  });
}

/** What the store page lists: on sale, and on a shelf (`GET /api/stores/:id` reads products by shelf). */
export const SEEN_BY_CUSTOMERS = { isAvailable: true, categoryId: { not: null } } as const;

/**
 * Sets a store's kind, or corrects a wrong one by renaming its shelf, so its
 * products move with it. A store under two tiles is left alone: which shelf is
 * wrong is not something to guess.
 */
export async function setStoreKind(
  db: Db,
  input: { storeId: string; kind: StoreKind },
  actor: Actor,
  ip: string | null = null
): Promise<StepResult<null>> {
  return db.$transaction(async (tx): Promise<StepResult<null>> => {
    // Two saves at once must not add two shelves.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ride.store_kind:${input.storeId}`}))`;
    const store = await tx.store.findUnique({
      where: { id: input.storeId },
      select: { isPharmacy: true, categories: { select: { id: true, name: true } } },
    });
    if (!store) return { ok: false, error: "Store not found" };
    if (store.isPharmacy) return { ok: false, error: "The partner pharmacy has its own place in the app, not a tile." };
    const from = storeKinds(store.categories);
    if (from.includes(input.kind)) return { ok: false, error: `This store is already under ${input.kind}.` };
    if (from.length > 1) return { ok: false, error: `This store is under ${from.join(" and ")}. Its shelves decide that.` };
    // A store marked Other keeps its products on a plain shelf, which becomes the kind's.
    const shelf = store.categories.find((c) => c.name.toLowerCase() === (from[0] ?? PLAIN_SHELF).toLowerCase());
    if (from.length === 1 && !shelf) return { ok: false, error: `This store is under ${from[0]}. Its shelves decide that.` };
    if (shelf) await tx.storeCategory.updateMany({ where: { id: shelf.id }, data: { name: input.kind } });
    else await tx.storeCategory.create({ data: { storeId: input.storeId, name: input.kind }, select: { id: true } });
    await recordAuditStrict(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "store.set_kind",
      entityType: "Store",
      entityId: input.storeId,
      ip,
      detail: { channel: "portal", from: from[0] ?? null, to: input.kind },
    });
    return { ok: true, value: null };
  });
}

/** What a store's own page may correct. Never its name, phone, owner or complex. */
export interface StoreDetails {
  description: string | null;
  address: string;
  position: { lat: number; lng: number };
  minimumOrder: string;
  hours: { open: string; close: string } | null;
  /** Rands as a string. Null leaves it alone; only an admin may send one. */
  deliveryFee: string | null;
}

/**
 * Corrects a store's details (threat model OC-11). A store owner changes their
 * own store; an admin any store. The delivery fee is an admin's alone: the
 * rider's pay and our share come out of it, so a shop must not set it to zero.
 * Orders already placed keep the fee and total they were placed with.
 */
export async function editStore(
  db: Db,
  scope: ProductScope,
  input: StoreDetails & { storeId: string },
  actor: Actor,
  ip: string | null = null
): Promise<StepResult<null>> {
  return db.$transaction(async (tx): Promise<StepResult<null>> => {
    const mine = { id: input.storeId, ...("merchantId" in scope ? { merchantId: scope.merchantId } : {}) };
    const before = await tx.store.findFirst({
      where: mine,
      select: { complexId: true, description: true, address: true, lat: true, lng: true, minimumOrder: true, openTime: true, closeTime: true, deliveryFee: true, updatedAt: true },
    });
    if (!before) return { ok: false, error: "Store not found" };
    if (input.deliveryFee !== null) {
      if ("merchantId" in scope) return { ok: false, error: "We set the delivery fee, because the rider is paid from it. Ask us to change it." };
      if (before.complexId) return { ok: false, error: "The complex sets the delivery fee for its stores. Change it under Complexes." };
    }

    const after = {
      description: input.description,
      address: input.address,
      ...input.position,
      minimumOrder: input.minimumOrder,
      openTime: input.hours?.open ?? null,
      closeTime: input.hours?.close ?? null,
      ...(input.deliveryFee === null ? {} : { deliveryFee: input.deliveryFee }),
    };
    const money = new Set(["minimumOrder", "deliveryFee"]);
    const changed = (Object.keys(after) as (keyof typeof after)[]).filter((k) =>
      money.has(k) ? Number(before[k]) !== Number(after[k]) : before[k] !== after[k]
    );
    if (changed.length === 0) return { ok: true, value: null };

    const { count } = await tx.store.updateMany({ where: { ...mine, updatedAt: before.updatedAt }, data: after });
    if (count === 0) return { ok: false, error: "This store changed at the same moment. Refresh the page and try again." };
    await recordAuditStrict(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "store.edit",
      entityType: "Store",
      entityId: input.storeId,
      ip,
      detail: {
        channel: "portal",
        changed,
        ...(changed.includes("lat") || changed.includes("lng") ? { position: { from: [before.lat, before.lng], to: [after.lat, after.lng] } } : {}),
        ...(changed.includes("deliveryFee") ? { deliveryFee: { from: before.deliveryFee.toFixed(2), to: input.deliveryFee } } : {}),
      },
    });
    return { ok: true, value: null };
  });
}

/**
 * Shows a store to customers, or hides it. Conditional on the state the admin
 * saw. An empty shop is never shown: a customer who opens one does not come
 * back, and a product on no shelf is not shown to them. The partner pharmacy sells nothing from a shelf (ADR 0017). Hiding
 * stops new orders; orders already placed carry on.
 */
export async function setStoreApproval(
  db: Db,
  input: { storeId: string; approved: boolean },
  actor: Actor,
  ip: string | null = null
): Promise<StepResult<null>> {
  return db.$transaction(async (tx): Promise<StepResult<null>> => {
    if (input.approved) {
      const store = await tx.store.findUnique({
        where: { id: input.storeId },
        select: { isPharmacy: true, _count: { select: { products: { where: SEEN_BY_CUSTOMERS } } } },
      });
      if (store && !store.isPharmacy && store._count.products === 0) {
        return { ok: false, error: "It has nothing on sale yet, so customers would find an empty shop." };
      }
    }
    const { count } = await tx.store.updateMany({
      where: { id: input.storeId, isApproved: !input.approved },
      data: { isApproved: input.approved },
    });
    if (count === 0) return { ok: false, error: "This store has already changed. Refresh the page." };
    await recordAuditStrict(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: input.approved ? "store.approve" : "store.hide",
      entityType: "Store",
      entityId: input.storeId,
      ip,
      detail: { channel: "portal" },
    });
    return { ok: true, value: null };
  });
}
