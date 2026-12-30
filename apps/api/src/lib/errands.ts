import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@ride/db";
import { isBlockedPair } from "@ride/db/blocks";
import { decryptField } from "@ride/db/crypto";
import {
  ESTIMATE_NOTICE,
  NO_PRICE_YET,
  AGENT_ESTIMATE_NOTICE,
  ERRAND_CLOSE_REASONS,
  depositReference,
  estimateList,
  groupByStore,
  itemKey,
  isErrandCloseReason,
  payeeVisible,
  pharmacyStatusLine,
  rands,
  settingsFrom,
  toCents,
  type ErrandSettings,
  type ErrandStatusName,
  type ListLine,
  type PayeeDetails,
} from "@ride/db/errands";
import { detectPhotoType, sanitizePhoto } from "@ride/db/photos";
import { newErrandPhotoKey, type PhotoStore } from "@ride/db/photo-store";
import { revealHandoverCode } from "@/lib/delivery";
import { firstName } from "@/lib/policy";
import { shownFeeSchema } from "@/lib/validate";

/**
 * The API's side of shopper and pharmacy errands (backlog R9 and R10, ADR 0017): the
 * request shapes, the loaders and what each party may see. The rules themselves are in
 * `@ride/db/errands`, free of the database.
 */

type Db = Pick<Prisma.TransactionClient, "errandConfig" | "shopperPrice">;

export async function loadErrandSettings(db: Pick<Prisma.TransactionClient, "errandConfig">): Promise<ErrandSettings> {
  return settingsFrom(await db.errandConfig.findUnique({ where: { id: "default" } }));
}

/** The last unit price per (store, item), from shoppers' records. Never returned as a list. */
export async function lastPrices(db: Db, lines: readonly ListLine[]): Promise<(storeId: string, key: string) => number | undefined> {
  const stores = [...new Set(lines.map((l) => l.storeId))];
  const keys = [...new Set(lines.map((l) => itemKey(l.name)))];
  const rows = await db.shopperPrice.findMany({
    where: { storeId: { in: stores }, itemKey: { in: keys } },
    orderBy: { recordedAt: "desc" },
    select: { storeId: true, itemKey: true, unitPrice: true },
  });
  const latest = new Map<string, number>();
  for (const row of rows) {
    const k = `${row.storeId}\u0000${row.itemKey}`;
    if (!latest.has(k)) latest.set(k, toCents(row.unitPrice));
  }
  return (storeId, key) => latest.get(`${storeId}\u0000${key}`);
}

export async function estimateFor(db: Db, lines: readonly ListLine[]) {
  return estimateList(lines, await lastPrices(db, lines));
}

// ─── Request shapes ───────────────────────────────────────────

const point = {
  deliveryAddress: z.string().trim().min(1, "Delivery address is required").max(300),
  deliveryLat: z.number().min(-90).max(90),
  deliveryLng: z.number().min(-180).max(180),
  addressNote: z.string().trim().max(200).optional(),
};

export const listLineSchema = z.object({
  storeId: z.string().min(1),
  name: z.string().trim().min(1, "Name the item").max(80),
  quantity: z.number().int().min(1).max(99),
});

const listSchema = z.array(listLineSchema).min(1, "Add at least one item").max(40, "At most 40 items on one list");

/** `lat` and `lng` once the customer has chosen where it goes: the distance is part of the fee. */
export const errandQuoteSchema = z.object({
  complexId: z.string().min(1),
  items: listSchema,
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

export const errandCreateSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("SHOPPER"), complexId: z.string().min(1), items: listSchema, shownDeliveryFee: shownFeeSchema, ...point }),
  z.object({
    kind: z.literal("PHARMACY"),
    request: z.string().trim().min(3, "Say what you need").max(1000),
    needsPrescription: z.boolean().default(false),
    ...point,
  }),
]);

export const errandItemActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("PRICE"), price: z.number().min(0.01, "Enter what the line costs").max(10_000) }),
  z.object({ action: z.literal("FOUND"), pricePaid: z.number().min(0).max(10_000) }),
  z.object({ action: z.literal("NOT_FOUND") }),
  z.object({ action: z.literal("ASK"), question: z.string().trim().min(3).max(300) }),
  z.object({ action: z.literal("ANSWER"), answer: z.string().trim().min(1).max(300) }),
]);

export const errandMessageSchema = z.object({ message: z.string().trim().min(1).max(1000) });

/** A photo sent from the app as base64; the type comes from its bytes, never from here. */
export const errandPhotoSchema = z.object({
  storeId: z.string().min(1).optional(),
  image: z.string().min(16).max(3_000_000),
});

export const payeeAccountSchema = z.object({
  bank: z.string().trim().min(2).max(60),
  accountHolder: z.string().trim().min(2).max(80),
  accountNumber: z.string().trim().regex(/^\d{6,13}$/, "The account number is 6 to 13 digits"),
  branchCode: z.string().trim().regex(/^\d{6}$/, "The branch code is 6 digits"),
});

// ─── Views ────────────────────────────────────────────────────

export const errandSelect = {
  id: true,
  kind: true,
  status: true,
  customerId: true,
  payeeUserId: true,
  complexId: true,
  pickupStoreId: true,
  deliveryAddress: true,
  deliveryLat: true,
  deliveryLng: true,
  addressNote: true,
  requestEnc: true,
  needsPrescription: true,
  scriptKey: true,
  scriptCheckedAt: true,
  callRequiredAt: true,
  callDoneAt: true,
  storeCount: true,
  goodsEstimate: true,
  depositDue: true,
  shopperFee: true,
  serviceFee: true,
  deliveryFee: true,
  orderLimit: true,
  depositPercent: true,
  acceptedAt: true,
  depositConfirmedAt: true,
  packedAt: true,
  deliveredAt: true,
  balanceConfirmedAt: true,
  cancelledAt: true,
  declineReason: true,
  agentPricedAt: true,
  closeReason: true,
  depositReturnDue: true,
  createdAt: true,
  customer: { select: { name: true } },
  payee: { select: { name: true, payeeAccount: { select: { detailsEnc: true } } } },
  items: {
    orderBy: { position: "asc" },
    select: {
      id: true,
      storeId: true,
      name: true,
      quantity: true,
      status: true,
      estimate: true,
      pricePaid: true,
      question: true,
      answer: true,
    },
  },
  slips: { select: { id: true, storeId: true, createdAt: true }, orderBy: { createdAt: "asc" } },
  order: {
    select: {
      id: true,
      delivery: {
        select: { id: true, status: true, handoverCodeEnc: true, rider: { select: { user: { select: { name: true } } } } },
      },
    },
  },
} satisfies Prisma.ErrandSelect;

export type ErrandRecord = Prisma.ErrandGetPayload<{ select: typeof errandSelect }>;

/** Said to an Errand Agent whose customer they can no longer write to. */
export const QUESTIONS_CLOSED = "You cannot send this customer a question. Mark the item found or not found.";

/** CUSTOMER: the errand's customer. SHOPPER: the shopper who accepted it, or one deciding whether to. */
export type ErrandRelation = "CUSTOMER" | "SHOPPER";

export function errandRelation(
  viewer: { userId: string; role: string },
  errand: { kind: string; customerId: string; payeeUserId: string | null; status: string },
  isShopper: boolean,
): ErrandRelation | null {
  if (errand.customerId === viewer.userId) return "CUSTOMER";
  if (errand.kind !== "SHOPPER" || !isShopper) return null;
  if (errand.payeeUserId === viewer.userId) return "SHOPPER";
  if (errand.payeeUserId === null && errand.status === "REQUESTED") return "SHOPPER";
  return null;
}

function readPayee(enc: string | null | undefined): PayeeDetails | null {
  if (!enc) return null;
  try {
    return JSON.parse(decryptField(enc)) as PayeeDetails;
  } catch {
    return null;
  }
}

function readRequest(enc: string | null): string | null {
  if (!enc) return null;
  try {
    return decryptField(enc);
  } catch {
    return null;
  }
}

/**
 * The errand as `relation` sees it.
 *
 * - The payee's bank account goes to the customer only, from when there is a deposit to pay
 *   until the payee records the rest as paid (ER-1). Nobody else's view carries it.
 * - A pharmacy order's text goes to its customer only here; the pharmacy reads it in the
 *   portal (ER-5). A shopper never sees a pharmacy errand at all.
 * - The handover code goes to the customer only, as for every order (OD-4).
 * - A shopper deciding whether to accept sees the list and the fees, not the address.
 */
export function presentErrand(
  errand: ErrandRecord,
  relation: ErrandRelation,
  storeNames: Map<string, string>,
  { contactClosed = false }: { contactClosed?: boolean } = {},
) {
  const status = errand.status as ErrandStatusName;
  const items = errand.items.map((i) => ({
    id: i.id,
    storeId: i.storeId,
    name: i.name,
    quantity: i.quantity,
    status: i.status,
    estimate: i.estimate === null ? null : i.estimate.toFixed(2),
    estimateLabel: i.estimate === null ? NO_PRICE_YET : null,
    pricePaid: i.pricePaid === null ? null : i.pricePaid.toFixed(2),
    question: i.question,
    answer: i.answer,
  }));
  const goodsPaid = errand.items.reduce((s, i) => s + (i.status === "FOUND" && i.pricePaid ? toCents(i.pricePaid) : 0), 0);
  const depositCentsDue = errand.depositDue ? toCents(errand.depositDue) : 0;
  const delivery = errand.order?.delivery ?? null;

  const base = {
    id: errand.id,
    kind: errand.kind,
    status: errand.status,
    stores: groupByStore(items).map((g) => ({ storeId: g.storeId, name: storeNames.get(g.storeId) ?? "Store", items: g.lines })),
    storeCount: errand.storeCount,
    fees: {
      shopperFee: errand.shopperFee.toFixed(2),
      serviceFee: errand.serviceFee.toFixed(2),
      deliveryFee: errand.deliveryFee.toFixed(2),
    },
    goods: {
      estimate: errand.goodsEstimate?.toFixed(2) ?? null,
      estimateNotice: errand.kind !== "SHOPPER" ? null : errand.agentPricedAt ? AGENT_ESTIMATE_NOTICE : ESTIMATE_NOTICE,
      paidSoFar: rands(goodsPaid),
      limit: errand.orderLimit.toFixed(2),
    },
    deposit: {
      due: errand.depositDue?.toFixed(2) ?? null,
      percent: errand.depositPercent,
      confirmedAt: errand.depositConfirmedAt,
    },
    slips: errand.slips,
    acceptedAt: errand.acceptedAt,
    packedAt: errand.packedAt,
    deliveredAt: errand.deliveredAt,
    balanceConfirmedAt: errand.balanceConfirmedAt,
    cancelledAt: errand.cancelledAt,
    declineReason: errand.declineReason,
    // How the customer and our team name the errand to each other; it says nothing about it.
    reference: depositReference(errand.id),
    // An admin closed it (Proposed, ADR 0017). A deposit is to be returned by whoever was paid:
    // we never held it, so nothing here says it was refunded.
    // One of the two has blocked the other (ADR 0021): no more questions or messages. It does not
    // say who: the person blocked is never told.
    contactClosed,
    closed: isErrandCloseReason(errand.closeReason)
      ? {
          reason: errand.closeReason,
          text: ERRAND_CLOSE_REASONS[errand.closeReason],
          depositReturnDue: errand.depositReturnDue,
          deposit: errand.depositReturnDue ? (errand.depositDue?.toFixed(2) ?? null) : null,
        }
      : null,
    createdAt: errand.createdAt,
  };

  if (relation === "SHOPPER") {
    return {
      ...base,
      customer: { name: firstName(errand.customer.name) },
      // What the customer still owes the shopper at the door: the goods less the deposit.
      balanceDue: rands(Math.max(0, goodsPaid + toCents(errand.shopperFee) - depositCentsDue)),
    };
  }

  const balancePaid = errand.balanceConfirmedAt !== null;
  const payee = payeeVisible({ status, depositSet: errand.depositDue !== null, balancePaid }) ? readPayee(errand.payee?.payeeAccount?.detailsEnc) : null;
  const goodsForBalance = errand.kind === "PHARMACY" ? (errand.goodsEstimate ? toCents(errand.goodsEstimate) : 0) : goodsPaid;
  const feeForPayee = errand.kind === "PHARMACY" ? toCents(errand.serviceFee) : toCents(errand.shopperFee);
  return {
    ...base,
    deliveryAddress: errand.deliveryAddress,
    addressNote: errand.addressNote,
    request: errand.kind === "PHARMACY" ? readRequest(errand.requestEnc) : null,
    needsPrescription: errand.needsPrescription,
    scriptSent: errand.scriptKey !== null,
    scriptCheckedAt: errand.scriptCheckedAt,
    // The pharmacist will phone before approving (question 25).
    callWaiting: errand.callRequiredAt !== null && errand.callDoneAt === null,
    statusLine: errand.kind === "PHARMACY" ? pharmacyStatusLine(status, balancePaid) : null,
    payee: payee
      ? {
          name: errand.kind === "PHARMACY" ? payee.accountHolder : firstName(errand.payee?.name),
          bank: payee.bank,
          accountHolder: payee.accountHolder,
          accountNumber: payee.accountNumber,
          branchCode: payee.branchCode,
          reference: depositReference(errand.id),
        }
      : null,
    balanceDue: rands(Math.max(0, goodsForBalance + feeForPayee - depositCentsDue)),
    delivery: delivery
      ? {
          id: delivery.id,
          status: delivery.status,
          rider: delivery.rider ? { name: firstName(delivery.rider.user.name) } : null,
          handoverCode:
            delivery.status !== "DELIVERED" && delivery.status !== "FAILED" ? revealHandoverCode(delivery.handoverCodeEnc) : null,
        }
      : null,
  };
}

// ─── Loaders the routes share ─────────────────────────────────

type ReadDb = Pick<Prisma.TransactionClient, "shopperProfile" | "store" | "errand" | "userBlock">;

/** An Errand Agent an admin has approved in Members (ADR 0017): their own team, not the riders. */
export async function isApprovedShopper(db: ReadDb, viewer: { userId: string; role: string }): Promise<boolean> {
  if (viewer.role !== "ERRAND_AGENT") return false;
  const profile = await db.shopperProfile.findUnique({ where: { userId: viewer.userId }, select: { isApproved: true } });
  return profile?.isApproved === true;
}

export async function storeNamesFor(db: ReadDb, errands: { items: { storeId: string }[]; pickupStoreId: string }[]) {
  const ids = [...new Set(errands.flatMap((e) => [e.pickupStoreId, ...e.items.map((i) => i.storeId)]))];
  const stores = await db.store.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
  return new Map(stores.map((s) => [s.id, s.name]));
}

/** The errand and the caller's relation to it; anyone without one hears 404 (ConcealedRecordError). */
export async function loadErrandFor(db: ReadDb, viewer: { userId: string; role: string }, id: string) {
  const errand = await db.errand.findUnique({ where: { id }, select: errandSelect });
  if (!errand) return null;
  const relation = errandRelation(viewer, errand, await isApprovedShopper(db, viewer));
  if (!relation) return null;
  const contactClosed = await isBlockedPair(db, errand.customerId, errand.payeeUserId ?? viewer.userId);
  // A waiting list is not this agent's to see when either has blocked the other.
  if (contactClosed && relation === "SHOPPER" && errand.payeeUserId === null) return null;
  return { errand, relation, contactClosed };
}

/** The errand after a step, as the caller sees it. */
export async function errandView(db: ReadDb, viewer: { userId: string; role: string }, id: string) {
  const found = await loadErrandFor(db, viewer, id);
  if (!found) return null;
  return presentErrand(found.errand, found.relation, await storeNamesFor(db, [found.errand]), found);
}

// ─── Photos: till slips and scripts ───────────────────────────

/**
 * Decodes, checks and stores an errand photo in the private photo store; returns its key.
 * The type comes from the bytes and metadata is stripped, as for product photos (UP-2).
 */
export async function storeErrandPhoto(
  store: PhotoStore,
  errandId: string,
  base64: string,
): Promise<{ ok: true; key: string } | { ok: false; reason: string }> {
  const raw = Buffer.from(base64.replace(/^data:[^,]*,/, ""), "base64");
  const checked = sanitizePhoto(raw);
  if (!checked.ok) return { ok: false, reason: checked.reason };
  const key = newErrandPhotoKey(errandId, checked.type);
  await store.put(key, checked.bytes, checked.type);
  return { ok: true, key };
}

/** The served bytes of an errand photo: private, never cached by a shared cache. */
export function photoResponse(bytes: Buffer): NextResponse {
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": detectPhotoType(bytes) ?? "application/octet-stream",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
