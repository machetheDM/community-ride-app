import { recordAuditStrict } from "./audit";
import type { Actor, StepResult } from "./members";
import type { Prisma, PrismaClient } from "./generated/prisma/index";

/**
 * What a store sells (threat model OC-10): adding a product, changing it, and
 * putting it on or off sale. Used by the portal's Server Actions and run as
 * `ride_portal` in the integration suite.
 *
 * Every step takes whose stores it may touch, and says so in its own query, so
 * another store's product id changes nothing.
 */

type Db = Pick<PrismaClient, "$transaction">;

/** One merchant's own stores, or an admin working on a store's behalf. */
export type ProductScope = { merchantId: string } | { anyStore: true };

/** The partner pharmacy sells nothing from a shelf (ADR 0017). */
function storesIn(scope: ProductScope): Prisma.StoreWhereInput {
  return "merchantId" in scope ? { merchantId: scope.merchantId, isPharmacy: false } : { isPharmacy: false };
}

/** The shelf of a store marked Other. It carries no tile's word, so the store stays under none. */
export const PLAIN_SHELF = "Products";

export interface ProductFields {
  name: string;
  description: string | null;
  /** Rands as a string, so they reach the decimal column without a float. */
  price: string;
  /** Null is not counted: the store always has it. */
  stock: number | null;
}

const NOT_FOUND = { ok: false, error: "Product not found" } as const;
const SAME_NAME = { ok: false, error: "This store already has a product with that name." } as const;

/** One change to a store's products at a time, so two saves cannot both take a name. */
async function lockProducts(tx: Prisma.TransactionClient, storeId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ride.store_products:${storeId}`}))`;
}

async function nameTaken(tx: Prisma.TransactionClient, storeId: string, name: string, except?: string): Promise<boolean> {
  const same = await tx.product.findFirst({
    where: { storeId, name: { equals: name, mode: "insensitive" }, ...(except ? { id: { not: except } } : {}) },
    select: { id: true },
  });
  return same !== null;
}

/**
 * Adds a product, on sale at once. It always goes on a shelf: customers are shown
 * a store's products by shelf, so one on none is never seen.
 */
export async function addProduct(
  db: Db,
  scope: ProductScope,
  input: ProductFields & { storeId: string },
  actor: Actor,
  ip: string | null = null
): Promise<StepResult<{ productId: string }>> {
  return db.$transaction(async (tx): Promise<StepResult<{ productId: string }>> => {
    await lockProducts(tx, input.storeId);
    const store = await tx.store.findFirst({
      where: { ...storesIn(scope), id: input.storeId },
      select: { categories: { orderBy: { createdAt: "asc" }, take: 1, select: { id: true } } },
    });
    if (!store) return { ok: false, error: "Store not found" };
    if (await nameTaken(tx, input.storeId, input.name)) return SAME_NAME;
    const shelf =
      store.categories[0] ?? (await tx.storeCategory.create({ data: { storeId: input.storeId, name: PLAIN_SHELF }, select: { id: true } }));
    const product = await tx.product.create({
      data: {
        storeId: input.storeId,
        categoryId: shelf.id,
        name: input.name,
        description: input.description,
        price: input.price,
        stock: input.stock,
      },
      select: { id: true },
    });
    await recordAuditStrict(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "product.add",
      entityType: "Product",
      entityId: product.id,
      ip,
      detail: { channel: "portal", storeId: input.storeId, name: input.name, price: input.price, stock: input.stock },
    });
    return { ok: true, value: { productId: product.id } };
  });
}

/**
 * Changes a product. Orders take stock while the form is open, so the form sends
 * the count it showed (`stockSeen`): the same count back leaves the stock alone,
 * and a new one is saved only if nothing was sold in between.
 */
export async function editProduct(
  db: Db,
  scope: ProductScope,
  input: ProductFields & { productId: string; stockSeen: number | null },
  actor: Actor,
  ip: string | null = null
): Promise<StepResult<null>> {
  return db.$transaction(async (tx): Promise<StepResult<null>> => {
    const mine = { id: input.productId, store: storesIn(scope) };
    const found = await tx.product.findFirst({ where: mine, select: { storeId: true } });
    if (!found) return NOT_FOUND;
    await lockProducts(tx, found.storeId);
    if (await nameTaken(tx, found.storeId, input.name, input.productId)) return SAME_NAME;
    const before = await tx.product.findUniqueOrThrow({ where: { id: input.productId }, select: { name: true, price: true } });
    const restocked = input.stock !== input.stockSeen;
    const { count } = await tx.product.updateMany({
      where: { ...mine, ...(restocked ? { stock: input.stockSeen } : {}) },
      data: {
        name: input.name,
        description: input.description,
        price: input.price,
        ...(restocked ? { stock: input.stock } : {}),
      },
    });
    if (count === 0) return { ok: false, error: "The stock changed while you were typing, perhaps from an order. Refresh the page and try again." };
    await recordAuditStrict(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "product.edit",
      entityType: "Product",
      entityId: input.productId,
      ip,
      detail: {
        channel: "portal",
        storeId: found.storeId,
        name: { from: before.name, to: input.name },
        price: { from: before.price.toFixed(2), to: input.price },
        ...(restocked ? { stock: { from: input.stockSeen, to: input.stock } } : {}),
      },
    });
    return { ok: true, value: null };
  });
}

/** Puts a product on sale or takes it off, from the state the page showed. */
export async function setProductOnSale(
  db: Db,
  scope: ProductScope,
  input: { productId: string; onSale: boolean },
  actor: Actor,
  ip: string | null = null
): Promise<StepResult<null>> {
  return db.$transaction(async (tx): Promise<StepResult<null>> => {
    const mine = { id: input.productId, store: storesIn(scope) };
    const found = await tx.product.findFirst({ where: mine, select: { storeId: true } });
    if (!found) return NOT_FOUND;
    const { count } = await tx.product.updateMany({ where: { ...mine, isAvailable: !input.onSale }, data: { isAvailable: input.onSale } });
    if (count === 0) return { ok: false, error: "This product has already changed. Refresh the page." };
    await recordAuditStrict(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: input.onSale ? "product.on_sale" : "product.off_sale",
      entityType: "Product",
      entityId: input.productId,
      ip,
      detail: { channel: "portal", storeId: found.storeId },
    });
    return { ok: true, value: null };
  });
}
