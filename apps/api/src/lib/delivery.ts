import { randomInt, timingSafeEqual } from "node:crypto";
import { decryptField, encryptField } from "@ride/db/crypto";
// Type-only: importing @ride/db as a value builds the database client, which a
// unit test of these rules must not need.
import type { Prisma } from "@ride/db";
import type { DistanceSteps } from "@ride/db/delivery-distance";
import { haversineKm } from "@/lib/geo";

type Money = Prisma.Decimal | string | number;

/**
 * The rules of local delivery (docs/PLAN.md Phase 2), kept free of the database
 * so each can be tested on its own: the handover code, the complex's fee and
 * zone, and how far a rider may be offered work.
 */

// ─── Handover code ────────────────────────────────────────────

/** Wrong codes allowed before a delivery can no longer be completed by code. */
export const HANDOVER_MAX_ATTEMPTS = 5;

/**
 * A new 4-digit code, from the CSPRNG, stored encrypted.
 *
 * Four digits are enough because guessing is capped: five tries in ten thousand
 * is a 0.05% chance, and the attempts counter is in the database, not in the
 * rider's app.
 */
export function newHandoverCode(): { code: string; stored: string } {
  const code = randomInt(0, 10_000).toString().padStart(4, "0");
  return { code, stored: encryptField(code) };
}

/** The code for the customer's own screen, or null when there is none to show. */
export function revealHandoverCode(stored: string | null): string | null {
  if (!stored) return null;
  try {
    return decryptField(stored);
  } catch {
    // An unreadable code (a key rotated without re-encryption) must not break the
    // customer's order screen; the rider will be unable to complete by code, and
    // support can, which is the safe direction to fail.
    return null;
  }
}

export type HandoverCheck = "OK" | "WRONG" | "LOCKED" | "MISSING";

/**
 * Whether the code a rider entered matches.
 *
 * LOCKED is checked first, so a correct code after the limit still fails: the
 * limit would be worthless if the sixth guess could still succeed. MISSING is a
 * delivery with no stored code (one created before codes existed); it cannot be
 * completed by code either, and goes to support.
 */
export function checkHandoverCode(stored: string | null, attempts: number, entered: string): HandoverCheck {
  if (attempts >= HANDOVER_MAX_ATTEMPTS) return "LOCKED";
  const expected = revealHandoverCode(stored);
  if (expected === null) return "MISSING";
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(entered, "utf8");
  return a.length === b.length && timingSafeEqual(a, b) ? "OK" : "WRONG";
}

// ─── Complex: fee and zone ────────────────────────────────────

export interface StoreForPricing {
  deliveryFee: Money;
  lat: number;
  lng: number;
  complex: {
    deliveryFee: Money;
    deliveryRadiusKm: number;
    lat: number;
    lng: number;
    isActive: boolean;
  } | null;
}

/**
 * The fee for one item: the complex's fee for a store in an active
 * complex, the store's own fee otherwise. One fee per complex is the product
 * (PLAN.md §4, lane 2): the same price for bread or a phone charger from the
 * same mall. Returned as stored. More items cost more, at a falling rate:
 * `itemDeliveryFee` turns this base into what the customer pays.
 */
export function deliveryFeeFor(store: StoreForPricing): Money {
  return store.complex?.isActive ? store.complex.deliveryFee : store.deliveryFee;
}

// ─── The fee by number of items (backlog R4) ──────────────────

/**
 * The discount steps from the "Delivery" pricing row. Percentages, so 40 is 40%.
 * The owner approved these defaults on 17 December 2026; a database without the
 * row (a fresh test database) charges by them too.
 */
export interface ItemDiscountSteps {
  /** The discount on two items. */
  twoPercent: number;
  /** Added for each item after the second. */
  stepPercent: number;
  /** The discount never goes past this, however many items. */
  maxPercent: number;
}

export const DEFAULT_ITEM_DISCOUNT: ItemDiscountSteps = { twoPercent: 40, stepPercent: 5, maxPercent: 60 };

/** Which pricing row holds the steps. */
export const DELIVERY_PRICING_NAME = "Delivery";

/** An item is each unit: three of the same plate are three items (the owner's answer to question 5). */
export function countItems(lines: ReadonlyArray<{ quantity: number }>): number {
  return lines.reduce((sum, line) => sum + line.quantity, 0);
}

/**
 * The discount on `items` items, in percent: none for one, `twoPercent` for two,
 * then `stepPercent` more for each further item, up to `maxPercent`. Held between
 * 0 and 100 whatever the settings say, so a mistyped setting cannot make the fee
 * negative.
 */
export function itemDiscountPercent(items: number, steps: ItemDiscountSteps): number {
  if (!Number.isFinite(items) || items <= 1) return 0;
  const raw = Math.min(steps.maxPercent, steps.twoPercent + steps.stepPercent * (items - 2));
  return Math.min(100, Math.max(0, raw));
}

export interface ItemDeliveryFee {
  /** The store's (or its complex's) fee for one item, two decimals. */
  baseFee: string;
  items: number;
  discountPercent: number;
  /** The part of the fee that is for distance, two decimals. */
  distanceFee: string;
  /** What the customer pays for delivery, two decimals. */
  fee: string;
}

/**
 * The delivery fee for an order of `items` items: base × items × (1 − discount).
 *
 * Worked in whole cents and basis points, so the only rounding is one half-up to
 * the cent at the end: at a R18 base, 3 items at 45% off is exactly R29.70, and no
 * float error can make it R29.69. No cap: the fee rises with every item (the
 * owner's answer to question 6). The extra for distance is added once, after the discount: one trip.
 */
export function itemDeliveryFee(base: Money, items: number, steps: ItemDiscountSteps, distanceFee = "0.00"): ItemDeliveryFee {
  const baseCents = Math.round(Number(String(base)) * 100);
  if (!Number.isFinite(baseCents) || baseCents < 0) throw new Error("A delivery fee must be a sum of money");
  const count = Math.max(0, Math.floor(items));
  const discountPercent = itemDiscountPercent(count, steps);
  const basisPoints = Math.round(discountPercent * 100);
  const numerator = baseCents * count * (10_000 - basisPoints);
  const feeCents = Math.floor((numerator + 5_000) / 10_000) + Math.round(Number(distanceFee) * 100);
  return {
    baseFee: (baseCents / 100).toFixed(2),
    items: count,
    discountPercent: basisPoints / 100,
    distanceFee,
    fee: (feeCents / 100).toFixed(2),
  };
}

/** The steps from a pricing row, or the defaults when there is no active row. */
export function itemDiscountFrom(
  row: { itemDiscountTwoPercent: number; itemDiscountStepPercent: number; itemDiscountMaxPercent: number } | null
): ItemDiscountSteps {
  if (!row) return DEFAULT_ITEM_DISCOUNT;
  return {
    twoPercent: row.itemDiscountTwoPercent,
    stepPercent: row.itemDiscountStepPercent,
    maxPercent: row.itemDiscountMaxPercent,
  };
}

export interface DistancePrice {
  /** From the complex, or from a store on its own, in a straight line; one decimal, rounded up. */
  km: number;
  /** The extra for it, two decimals. */
  fee: string;
  /** Why we do not deliver there, or null. */
  refusal: string | null;
}

/**
 * What the distance adds to a delivery, and whether we go that far (the owner, 30 December 2026):
 * nothing up to `freeKm`, then `feePerKm` for each further km or part of one. A complex may stop short
 * of `maxKm` with its own radius, never go past it.
 */
export function priceDistance(store: StoreForPricing, point: { lat: number; lng: number }, steps: DistanceSteps): DistancePrice {
  const complex = store.complex?.isActive ? store.complex : null;
  // To the metre, so a point on the line is not a kilometre more for a float's last digit.
  const km = Math.round(haversineKm(complex ?? store, point) * 1000) / 1000;
  const shown = Math.ceil(km * 10) / 10;
  const limit = complex ? Math.min(complex.deliveryRadiusKm, steps.maxKm) : steps.maxKm;
  const extraKm = Math.max(0, Math.ceil(Math.round((km - steps.freeKm) * 1000) / 1000));
  return {
    km: shown,
    fee: ((extraKm * Math.round(Number(steps.feePerKm) * 100)) / 100).toFixed(2),
    refusal: km <= limit ? null : `This address is ${shown.toFixed(1)} km from the ${complex ? "complex" : "store"}; deliveries go up to ${limit} km`,
  };
}

/**
 * Nobody is charged a delivery fee they were not shown: the app sends back the fee on its screen, and
 * this compares it. The fee charged is always the server's. An app from before the distance fee sends
 * nothing, which is fine while there is no extra.
 */
export function unseenFeeRefusal(fee: string, distanceFee: string, shown: string | undefined): string | null {
  if (shown === undefined) return Number(distanceFee) > 0 ? `Delivery to this address costs R${fee}. Update the app to see that before you order.` : null;
  return Number(shown) === Number(fee) ? null : `Delivery to this address costs R${fee} now. Check the total and order again.`;
}

// ─── Dispatch ─────────────────────────────────────────────────

/** How far from a rider a waiting delivery is offered; one value with the push to riders. */
export { DISPATCH_RADIUS_KM } from "@ride/db/dispatch";

/** Delivery statuses during which the rider holds the job (and its customer's details). */
export const ACTIVE_DELIVERY_STATUSES = ["ASSIGNED", "PICKED_UP", "EN_ROUTE"] as const;

/** Statuses during which the customer sees where the rider is: after pickup, before handover. */
export const TRACKED_DELIVERY_STATUSES = ["PICKED_UP", "EN_ROUTE"] as const;

/** Order statuses a rider may accept a delivery from: the store has said yes and has not cancelled. */
export const DISPATCHABLE_ORDER_STATUSES = ["CONFIRMED", "PREPARING", "READY_FOR_PICKUP"] as const;

export function isActiveDelivery(status: string): boolean {
  return (ACTIVE_DELIVERY_STATUSES as readonly string[]).includes(status);
}

export function isTrackedDelivery(status: string): boolean {
  return (TRACKED_DELIVERY_STATUSES as readonly string[]).includes(status);
}

/** One decimal place of km: enough to choose a job, too coarse to locate anyone. */
export function roundKm(km: number): number {
  return Math.round(km * 10) / 10;
}
