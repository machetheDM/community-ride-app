import type { Prisma } from "@ride/db";
import { isBlockedPair } from "@ride/db/blocks";
import { encryptField } from "@ride/db/crypto";
import {
  MAX_LIST_STORES,
  knownCustomerRefusal,
  distinctStores,
  limitRefusal,
  listDepositCents,
  prescriptionsEnabled,
  rands,
  shopperFeeCents,
  toCents,
  type ListLine,
} from "@ride/db/errands";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { PHARMACY_BLOCKED } from "@/lib/blocks";
import { loadDistanceSteps } from "@ride/db/delivery-distance";
import { deliveryFeeFor, priceDistance, unseenFeeRefusal, type StoreForPricing } from "@/lib/delivery";
import { estimateFor, loadErrandSettings } from "@/lib/errands";

type Tx = Prisma.TransactionClient;

/**
 * Every store on the list belongs to the complex, is approved and is not the pharmacy, and
 * the list spans at most five stores. Returns the complex.
 */
export async function checkListStores(db: Pick<Tx, "complex" | "store">, complexId: string, lines: readonly ListLine[]) {
  const complex = await db.complex.findUnique({
    where: { id: complexId },
    select: { id: true, isActive: true, deliveryFee: true, deliveryRadiusKm: true, lat: true, lng: true },
  });
  if (!complex || !complex.isActive) throw new NotFoundError("Complex");
  const ids = distinctStores(lines);
  if (ids.length > MAX_LIST_STORES) throw new ValidationError(`One list may cover at most ${MAX_LIST_STORES} stores`);
  const stores = await db.store.findMany({
    where: { id: { in: ids }, complexId, isApproved: true, isPharmacy: false },
    select: { id: true },
  });
  if (stores.length !== ids.length) throw new ValidationError("Every store on the list must be in this complex");
  return complex;
}

export type ErrandCreate =
  | { kind: "SHOPPER"; complexId: string; items: ListLine[]; deliveryAddress: string; deliveryLat: number; deliveryLng: number; addressNote?: string; shownDeliveryFee?: string }
  | {
      kind: "PHARMACY";
      request: string;
      needsPrescription: boolean;
      deliveryAddress: string;
      deliveryLat: number;
      deliveryLng: number;
      addressNote?: string;
    };

/** An errand's delivery fee: the complex's or the pharmacy's for one item, and the extra for distance. */
export async function errandDeliveryFee(db: Pick<Tx, "deliveryDistance">, from: StoreForPricing, point: { lat: number; lng: number } | null) {
  const steps = await loadDistanceSteps(db);
  const distance = point ? priceDistance(from, point, steps) : null;
  return { fee: rands(toCents(deliveryFeeFor(from)) + toCents(distance?.fee ?? 0)), distance, rule: steps };
}

const OPEN = ["REQUESTED", "ACCEPTED", "DEPOSIT_CONFIRMED", "PACKED"] as const;
const ONE_AT_A_TIME = "You already have an errand on the go; finish or cancel it first";

function refuseTooFar(distance: { refusal: string | null } | null): void {
  if (distance?.refusal) throw new ValidationError(distance.refusal, { deliveryAddress: [distance.refusal] });
}

/**
 * Writes the errand. The count in `createErrand` answers the usual case; two sent at the same
 * moment both pass it, and the partial unique index `Errand_one_open_per_customer` lets one in.
 */
async function insertErrand(tx: Tx, data: Prisma.ErrandUncheckedCreateInput): Promise<{ id: string }> {
  try {
    return await tx.errand.create({ data, select: { id: true } });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") throw new ConflictError(ONE_AT_A_TIME);
    throw error;
  }
}

/**
 * Makes an errand inside the caller's transaction. One open errand per customer: it keeps a
 * stranger from probing prices with many lists (ER-3), and a customer has one shopper at a time.
 */
export async function createErrand(tx: Tx, customerId: string, body: ErrandCreate) {
  const open = await tx.errand.count({ where: { customerId, status: { in: [...OPEN] } } });
  if (open > 0) throw new ConflictError(ONE_AT_A_TIME);

  const settings = await loadErrandSettings(tx);
  const point = { lat: body.deliveryLat, lng: body.deliveryLng };
  const common = {
    customerId,
    deliveryAddress: body.deliveryAddress,
    deliveryLat: body.deliveryLat,
    deliveryLng: body.deliveryLng,
    addressNote: body.addressNote ?? null,
    orderLimit: rands(settings.orderLimitCents),
    depositPercent: settings.depositPercent,
  };

  if (body.kind === "SHOPPER") {
    // Known customers only (question 22): completed rides or deliveries, the number a setting.
    const completed =
      (await tx.ride.count({ where: { customerId, status: "COMPLETED" } })) +
      (await tx.order.count({ where: { customerId, status: "DELIVERED", errandId: null } }));
    const unknown = knownCustomerRefusal(completed, settings.minCompletedJobs);
    if (unknown) throw new ConflictError(unknown);

    const complex = await checkListStores(tx, body.complexId, body.items);
    const delivery = await errandDeliveryFee(tx, { ...complex, complex }, point);
    refuseTooFar(delivery.distance);
    const unseen = unseenFeeRefusal(delivery.fee, delivery.distance?.fee ?? "0", body.shownDeliveryFee);
    if (unseen) throw new ConflictError(unseen);

    const estimate = await estimateFor(tx, body.items);
    const over = limitRefusal(estimate.goodsCents, settings);
    if (over) throw new ValidationError(over);
    const stores = distinctStores(body.items);
    // Null while any line has no price; the agent who takes the list prices those first.
    const deposit = listDepositCents(estimate.lines, settings.depositPercent);

    return insertErrand(tx, {
      ...common,
      kind: "SHOPPER",
      complexId: complex.id,
      pickupStoreId: stores[0] as string,
      storeCount: stores.length,
      goodsEstimate: rands(estimate.goodsCents),
      depositDue: deposit === null ? null : rands(deposit),
      shopperFee: rands(shopperFeeCents(settings, stores.length)),
      deliveryFee: delivery.fee,
      items: {
        create: estimate.lines.map((line, position) => ({
          storeId: line.storeId,
          name: line.name,
          quantity: line.quantity,
          position,
          estimate: line.estimateCents === null ? null : rands(line.estimateCents),
        })),
      },
    });
  }

  if (body.needsPrescription && !prescriptionsEnabled()) {
    throw new ValidationError("Over-the-counter medicine only for now: we cannot take prescription medicines yet");
  }
  const pharmacy = await tx.store.findFirst({
    where: { isPharmacy: true, isApproved: true },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      isOpen: true,
      deliveryFee: true,
      lat: true,
      lng: true,
      merchant: { select: { userId: true } },
      complex: { select: { deliveryFee: true, deliveryRadiusKm: true, lat: true, lng: true, isActive: true } },
    },
  });
  if (!pharmacy) throw new NotFoundError("Pharmacy");
  if (await isBlockedPair(tx, customerId, pharmacy.merchant.userId)) throw new ConflictError(PHARMACY_BLOCKED);
  if (!pharmacy.isOpen) throw new ConflictError("The pharmacy is closed right now");
  // Shown on the errand before the customer pays the deposit.
  const delivery = await errandDeliveryFee(tx, pharmacy, point);
  refuseTooFar(delivery.distance);

  return insertErrand(tx, {
    ...common,
    kind: "PHARMACY",
    pickupStoreId: pharmacy.id,
    // The pharmacy is the payee from the start: its pharmacist prices the order.
    payeeUserId: pharmacy.merchant.userId,
    storeCount: 1,
    requestEnc: encryptField(body.request),
    needsPrescription: body.needsPrescription,
    serviceFee: rands(settings.pharmacyServiceFeeCents),
    deliveryFee: delivery.fee,
  });
}
