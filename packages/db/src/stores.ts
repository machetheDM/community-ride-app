import { randomUUID } from "node:crypto";
import { recordAuditStrict } from "./audit";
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

export interface RegisterStoreInput {
  owner: { name: string; /** +27 and nine digits. */ phone: string; sameOwner: boolean };
  name: string;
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
      detail: { channel: "portal", merchantId, newOwner: !person, complexId: complex?.id ?? null },
    });
    return { ok: true, value: { storeId: store.id, newOwner: !person } };
  });
}

/**
 * Shows a store to customers, or hides it. Conditional on the state the admin
 * saw. An empty shop is never shown: a customer who opens one does not come
 * back. The partner pharmacy sells nothing from a shelf (ADR 0017). Hiding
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
        select: { isPharmacy: true, _count: { select: { products: { where: { isAvailable: true } } } } },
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
