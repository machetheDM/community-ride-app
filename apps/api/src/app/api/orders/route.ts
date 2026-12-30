import { NextRequest } from "next/server";
import { Prisma, recordAuditStrict } from "@ride/db";
import { loadDistanceSteps } from "@ride/db/delivery-distance";
import { prisma } from "@/lib/prisma";
import { requireMayStart } from "@/lib/start-job";
import { auditRefusals, requireRealAccount, requireViewer } from "@/lib/actor";
import { parseBody, parseQuery, orderCreateSchema, orderListQuerySchema } from "@/lib/validate";
import { ok, created } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { getPagination, paginatedResponse } from "@/lib/pagination";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { orderListScope, orderRelation, storeOrderRefusal } from "@/lib/policy";
import { orderSelect, presentOrder } from "@/lib/views";
import { countItems, deliveryFeeFor, itemDeliveryFee, newHandoverCode, priceDistance, unseenFeeRefusal } from "@/lib/delivery";
import { loadItemDiscount } from "@/lib/delivery-pricing";
import { geocodeCached, withMaps } from "@/lib/maps";
import { chargeMaps } from "@/lib/shared-limit";

/** What pricing and the zone check read about the store and its complex. */
const storeForOrder = {
  id: true,
  isApproved: true,
  isOpen: true,
  deliveryFee: true,
  minimumOrder: true,
  lat: true,
  lng: true,
  complex: { select: { deliveryFee: true, deliveryRadiusKm: true, lat: true, lng: true, isActive: true } },
} satisfies Prisma.StoreSelect;

/**
 * The caller's orders: a customer's own, a merchant's stores' orders, a rider's
 * deliveries, or every order for an admin.
 *
 * Like the ride list, this filtered by customer only when a token was present,
 * so a request without one returned every order and delivery address (PLAN.md
 * section 2, hole 1; threat model OD-1).
 */
export const GET = withErrorHandler(async (req: NextRequest) => {
  const viewer = await requireViewer(req);
  const { page, pageSize, skip } = getPagination(req);
  // An unknown status is a 400 now, not a value cast straight into the query.
  const { status } = parseQuery(req, orderListQuerySchema);

  const scope = orderListScope(viewer);
  if (!scope) return ok(paginatedResponse({ items: [], total: 0, page, pageSize }));

  // An errand's delivery order is shown on the errand, not as a store order (ADR 0017). Its rider
  // has only this list to come back to the job by: until 28 December 2026 it was missing here, so
  // a rider who left the delivery's screen could not find it again.
  const where = { ...scope, ...(viewer.role === "RIDER" ? {} : { errandId: null }), ...(status ? { status } : {}) };

  const [orders, total] = await Promise.all([
    prisma.order.findMany({ where, select: orderSelect, orderBy: { createdAt: "desc" }, skip, take: pageSize }),
    prisma.order.count({ where }),
  ]);

  const items = orders.flatMap((order) => {
    const relation = orderRelation(viewer, order);
    return relation ? [presentOrder(order, relation)] : [];
  });
  return ok(paginatedResponse({ items, total, page, pageSize }));
});

/**
 * Places an order.
 *
 * What changed, and what each change stops (threat model OD-3; PLAN.md 2.4):
 *
 * - Every product must belong to the store being ordered from. The product was
 *   looked up by id alone, so an order at a cheap store could carry another
 *   store's goods at whatever that store charges, and the merchant would see an
 *   item on their ticket they do not sell.
 * - The store must be approved and open.
 * - Stock, where a product tracks it, is checked and taken in the same
 *   statement (`stock >= n`, then decrement), so two customers cannot both buy
 *   the last one.
 * - Money is summed as `Decimal`, not as floats: 0.1 + 0.2 is 0.30000000000000004
 *   in floating point, and a till that is out by a cent per order is a till
 *   nobody trusts.
 * - All of it is one transaction. A failure halfway leaves no order without its
 *   stock taken, and no stock taken without its order.
 *
 * Phase 2 (PLAN.md 2.2, 2.5):
 * - A store in a shopping complex charges the complex's delivery fee; a store on its
 *   own keeps its own. Both deliver up to a distance, and the last kilometres cost
 *   more (`priceDistance`). The drop-off is the point the app sent, or the typed
 *   address geocoded when it sent none (503 without a Maps key, as booking a ride does).
 * - The delivery fee is the store's fee × the number of items (each unit) × (1 −
 *   the discount from the "Delivery" pricing row), and the order keeps how it
 *   was worked out (backlog R4).
 * - Every order gets a 4-digit handover code, stored encrypted, which the
 *   customer gives the rider at the door.
 */
export const POST = withErrorHandler(async (req: NextRequest) => {
  const viewer = await requireViewer(req);
  const body = await parseBody(req, orderCreateSchema);
  requireRealAccount(viewer);
  await requireMayStart(viewer.userId);

  // Outside the transaction: a geocode is a network call, and a transaction must
  // not hold its locks while one runs. The store is read again inside it.
  const dropoff = await deliveryPoint(viewer.userId, body);

  const order = await auditRefusals(
    viewer,
    { action: "order.create", entityType: "Store", entityId: body.storeId },
    () =>
      prisma.$transaction(async (tx) => {
        const store = await tx.store.findUnique({ where: { id: body.storeId }, select: storeForOrder });
        if (!store || !store.isApproved) throw new NotFoundError("Store");
        const storeRefusal = storeOrderRefusal(store);
        if (storeRefusal) throw new ConflictError(storeRefusal);

        const distance = priceDistance(store, dropoff, await loadDistanceSteps(tx));
        if (distance.refusal) throw new ValidationError(distance.refusal, { deliveryAddress: [distance.refusal] });

        const ids = body.items.map((item) => item.productId);
        const products = await tx.product.findMany({
          where: { id: { in: ids }, storeId: store.id },
          select: { id: true, name: true, price: true, isAvailable: true, stock: true },
        });
        const byId = new Map(products.map((p) => [p.id, p]));

        const foreign = ids.filter((id) => !byId.has(id));
        if (foreign.length > 0) {
          throw new ValidationError("Every product must come from this store", {
            items: foreign.map((id) => `Product ${id} is not sold by this store`),
          });
        }

        let subtotal = new Prisma.Decimal(0);
        const lines: Prisma.OrderItemCreateWithoutOrderInput[] = [];

        for (const item of body.items) {
          const product = byId.get(item.productId);
          if (!product) throw new ValidationError(`Product ${item.productId} is not sold by this store`);
          if (!product.isAvailable) throw new ConflictError(`${product.name} is unavailable`);

          if (product.stock !== null) {
            const taken = await tx.product.updateMany({
              where: { id: product.id, stock: { gte: item.quantity } },
              data: { stock: { decrement: item.quantity } },
            });
            if (taken.count !== 1) throw new ConflictError(`Not enough ${product.name} in stock`);
          }

          const unitPrice = new Prisma.Decimal(product.price);
          const totalPrice = unitPrice.mul(item.quantity);
          subtotal = subtotal.add(totalPrice);
          lines.push({
            product: { connect: { id: product.id } },
            quantity: item.quantity,
            unitPrice,
            totalPrice,
            notes: item.notes,
          });
        }

        if (subtotal.lessThan(store.minimumOrder)) {
          throw new ValidationError(`This store's minimum order is R${new Prisma.Decimal(store.minimumOrder).toFixed(2)}`);
        }

        // The fee grows with the items, at a falling rate (backlog R4). Worked out here
        // from the database alone; the client never sends a fee.
        const priced = itemDeliveryFee(deliveryFeeFor(store), countItems(body.items), await loadItemDiscount(tx), distance.fee);
        const unseen = unseenFeeRefusal(priced.fee, priced.distanceFee, body.shownDeliveryFee);
        if (unseen) throw new ConflictError(unseen);
        const deliveryFee = new Prisma.Decimal(priced.fee);
        const total = subtotal.add(deliveryFee);
        const handover = newHandoverCode();

        const placed = await tx.order.create({
          data: {
            customer: { connect: { id: viewer.userId } },
            store: { connect: { id: store.id } },
            subtotal,
            deliveryFee,
            deliveryBaseFee: new Prisma.Decimal(priced.baseFee),
            deliveryItemCount: priced.items,
            deliveryDiscountPercent: priced.discountPercent,
            deliveryDistanceFee: new Prisma.Decimal(priced.distanceFee),
            total,
            deliveryAddress: body.deliveryAddress,
            deliveryLat: dropoff.lat,
            deliveryLng: dropoff.lng,
            notes: body.notes,
            paymentMethod: body.paymentMethod,
            items: { create: lines },
            delivery: { create: { handoverCodeEnc: handover.stored } },
          },
          select: orderSelect,
        });

        await recordAuditStrict(tx, {
          actorUserId: viewer.userId,
          actorRole: viewer.role,
          action: "order.create",
          entityType: "Order",
          entityId: placed.id,
          detail: {
            storeId: store.id,
            total: total.toFixed(2),
            items: lines.length,
            deliveryFee: priced.fee,
            deliveryDiscountPercent: priced.discountPercent,
            deliveryDistanceFee: priced.distanceFee,
          },
        });

        return placed;
      })
  );

  return created(presentOrder(order, "CUSTOMER"));
});

/**
 * The drop-off point: the one the app sent (chosen on the map, exact), or the typed address geocoded,
 * because the distance needs a point.
 *
 * `withMaps` turns a missing Maps key into a 503, and the geocode cache means a
 * repeated address costs one billable call, not one per order.
 */
async function deliveryPoint(userId: string, body: {
  deliveryAddress: string;
  deliveryLat?: number;
  deliveryLng?: number;
}): Promise<{ lat: number; lng: number }> {
  const { deliveryLat: lat, deliveryLng: lng } = body;
  // 0,0 is the placeholder the customer app sent for "no point" until November
  // 2026 (a spot in the Gulf of Guinea). Taken as a real point, every order would
  // be refused as thousands of km away.
  if (lat !== undefined && lng !== undefined && !(lat === 0 && lng === 0)) return { lat, lng };
  // A billed call like booking's, under the same per-account limits (RD-13).
  await chargeMaps(userId);
  const found = await withMaps(() => geocodeCached(body.deliveryAddress));
  return { lat: found.lat, lng: found.lng };
}
