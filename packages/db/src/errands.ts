import { randomUUID } from "node:crypto";

/**
 * The rules of shopper and pharmacy errands (backlog R9 and R10, ADR 0017), free of the
 * database except `dispatchErrand`, which takes the caller's client. Money is worked in
 * whole cents.
 *
 * We never hold the goods money: the deposit and the rest go straight to the payee (the
 * shopper, or the pharmacy), who confirms each. These rules decide what is shown and what
 * may happen next; no function here moves money.
 */

export type ErrandKindName = "SHOPPER" | "PHARMACY";
export type ErrandStatusName =
  | "REQUESTED"
  | "ACCEPTED"
  | "DEPOSIT_CONFIRMED"
  | "PACKED"
  | "DELIVERED"
  | "CANCELLED"
  | "DECLINED";

type Money = { toString(): string } | string | number;

export function toCents(value: Money): number {
  const cents = Math.round(Number(String(value)) * 100);
  if (!Number.isFinite(cents)) throw new Error("Not a sum of money");
  return cents;
}

export function rands(cents: number): string {
  return (cents / 100).toFixed(2);
}

// ─── Settings ─────────────────────────────────────────────────

export interface ErrandSettings {
  shopperFeeBaseCents: number;
  /** From this many stores the shopping fee takes one step up... */
  bigListStores: number;
  /** ...by this percentage, once (the owner: 40% from three stores, R10 to R14). */
  bigListPercent: number;
  pharmacyServiceFeeCents: number;
  orderLimitCents: number;
  depositPercent: number;
  /** Completed rides or deliveries needed before an Errand Agent list (question 22). */
  minCompletedJobs: number;
  /** False while the fee amounts are marked as placeholders. */
  feesSetByOwner: boolean;
}

/**
 * The owner's decisions of 20 December 2026, used when no settings row exists: R10 an order
 * for one or two stores, 40% more from three, a R10 pharmacy service fee, a R600 limit and a
 * 50% deposit.
 */
export const ERRAND_DEFAULTS: ErrandSettings = {
  shopperFeeBaseCents: 1_000,
  bigListStores: 3,
  bigListPercent: 40,
  pharmacyServiceFeeCents: 1_000,
  orderLimitCents: 60_000,
  depositPercent: 50,
  minCompletedJobs: 1,
  feesSetByOwner: true,
};

export function settingsFrom(
  row: {
    shopperFeeBase: Money;
    shopperFeeBigListStores: number;
    shopperFeeBigListPercent: number;
    pharmacyServiceFee: Money;
    orderLimit: Money;
    depositPercent: number;
    minCompletedJobs: number;
    feesSetAt: Date | null;
  } | null,
): ErrandSettings {
  if (!row) return ERRAND_DEFAULTS;
  return {
    shopperFeeBaseCents: toCents(row.shopperFeeBase),
    bigListStores: row.shopperFeeBigListStores,
    bigListPercent: row.shopperFeeBigListPercent,
    pharmacyServiceFeeCents: toCents(row.pharmacyServiceFee),
    orderLimitCents: toCents(row.orderLimit),
    depositPercent: row.depositPercent,
    minCompletedJobs: row.minCompletedJobs,
    feesSetByOwner: row.feesSetAt !== null,
  };
}

// ─── The shopper fee and our share ────────────────────────────

/**
 * The shopping fee: the base for one or two stores, and one step of `bigListPercent` more
 * from `bigListStores` stores. The owner's "40% more for 3 or more stores" is read as one
 * step (R10 to R14), not 40% for each extra store; both numbers are settings. Half-up to the
 * cent.
 */
export function shopperFeeCents(
  settings: Pick<ErrandSettings, "shopperFeeBaseCents" | "bigListStores" | "bigListPercent">,
  storeCount: number,
): number {
  if (storeCount < settings.bigListStores) return settings.shopperFeeBaseCents;
  return Math.round((settings.shopperFeeBaseCents * (100 + settings.bigListPercent)) / 100);
}

/**
 * What the payee owes us when the errand is delivered: our percentage of the shopping fee (R9)
 * or of the service fee (R10), which the payee collects: R3 of a R10 fee at 30% (the owner,
 * 20 December 2026). Half-up to the cent, as `feeOn`.
 */
export function ourErrandShareCents(
  kind: ErrandKindName,
  fees: { shopperFeeCents: number; serviceFeeCents: number },
  platformFeePercent: number,
): number {
  const fee = kind === "PHARMACY" ? fees.serviceFeeCents : fees.shopperFeeCents;
  return Math.round((fee * platformFeePercent) / 100);
}

// ─── The deposit (step 1 of 3) ────────────────────────────────

/** Shown wherever the estimate is: the owner's words of 20 December 2026. */
export const ESTIMATE_NOTICE =
  "An estimate from our last records. The final amount is what the till charges; you'll see each slip.";

/** The same, once the agent has priced the lines we had no record for. */
export const AGENT_ESTIMATE_NOTICE =
  "An estimate from our last records and your Errand Agent. The final amount is what the till charges; you'll see each slip.";

/** The label for a line with no recorded price. */
export const NO_PRICE_YET = "no price yet";

/**
 * The deposit for a list, or null while any line has no price: a deposit is never R0 and never
 * worked out on part of a list. The agent prices the rest first (Proposed, ADR 0017).
 */
export function listDepositCents(lines: readonly { estimateCents: number | null }[], percent: number): number | null {
  if (lines.length === 0 || lines.some((l) => l.estimateCents === null)) return null;
  const due = depositCents(lines.reduce((sum, l) => sum + (l.estimateCents ?? 0), 0), percent);
  return due > 0 ? due : null;
}

/** The share of the goods, rounded up to the next R10. Nothing is due on nothing. */
export function depositCents(goodsCents: number, percent: number): number {
  if (goodsCents <= 0) return 0;
  const share = Math.ceil((goodsCents * percent) / 100);
  return Math.ceil(share / 1_000) * 1_000;
}

/**
 * How a name is matched to earlier records: lower case, letters and digits only, single
 * spaces. "Sunlight  Soap 750g!" and "sunlight soap 750g" are one item.
 */
export function itemKey(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export interface ListLine {
  storeId: string;
  name: string;
  quantity: number;
}

export interface EstimatedLine extends ListLine {
  /** The line's estimate in cents, or null: "no price yet". */
  estimateCents: number | null;
}

/**
 * The step-1 estimate: the last unit price a shopper recorded for the item at that store,
 * times the quantity. A line with no record adds nothing and is flagged.
 */
export function estimateList(
  lines: readonly ListLine[],
  lastUnitCents: (storeId: string, key: string) => number | undefined,
): { lines: EstimatedLine[]; goodsCents: number; unpriced: number } {
  let goodsCents = 0;
  let unpriced = 0;
  const out = lines.map((line) => {
    const unit = lastUnitCents(line.storeId, itemKey(line.name));
    // A record of R0 is no price: it would make a deposit of nothing.
    if (unit === undefined || unit <= 0) {
      unpriced += 1;
      return { ...line, estimateCents: null };
    }
    const estimate = unit * line.quantity;
    goodsCents += estimate;
    return { ...line, estimateCents: estimate };
  });
  return { lines: out, goodsCents, unpriced };
}

/** Why goods of this amount cannot go ahead, or null. */
export function limitRefusal(goodsCents: number, settings: { orderLimitCents: number }): string | null {
  if (goodsCents <= settings.orderLimitCents) return null;
  return `Errands are limited to R${rands(settings.orderLimitCents)} of goods; this comes to R${rands(goodsCents)}`;
}

// ─── Lists ────────────────────────────────────────────────────

export const MAX_LIST_LINES = 40;
export const MAX_LIST_STORES = 5;

export function distinctStores(lines: readonly { storeId: string }[]): string[] {
  return [...new Set(lines.map((l) => l.storeId))];
}

/** Lines grouped by store, in the order the stores first appear. */
export function groupByStore<T extends { storeId: string }>(lines: readonly T[]): { storeId: string; lines: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const line of lines) {
    const group = groups.get(line.storeId) ?? [];
    group.push(line);
    groups.set(line.storeId, group);
  }
  return [...groups].map(([storeId, ls]) => ({ storeId, lines: ls }));
}

// ─── Who sees what ────────────────────────────────────────────

/** Statuses in which the customer may still have something to pay the payee. */
export const PAYEE_VISIBLE_STATUSES: readonly ErrandStatusName[] = ["ACCEPTED", "DEPOSIT_CONFIRMED", "PACKED", "DELIVERED"];

/**
 * Whether the customer sees the payee's account: once there is a deposit to pay into it, until
 * the payee records the rest as paid, and no longer (ER-1). Delivered with money still owed is
 * exactly when the customer needs it.
 */
export function payeeVisible(errand: { status: ErrandStatusName; depositSet: boolean; balancePaid: boolean }): boolean {
  return errand.depositSet && !errand.balancePaid && PAYEE_VISIBLE_STATUSES.includes(errand.status);
}

export function isOpenErrand(status: ErrandStatusName): boolean {
  return status !== "DELIVERED" && status !== "CANCELLED" && status !== "DECLINED";
}

// ─── The shopper's work ───────────────────────────────────────

export interface ItemState {
  storeId: string;
  status: "PENDING" | "FOUND" | "NOT_FOUND" | "ASKED";
  pricePaid: Money | null;
}

/** The goods bought so far, from the prices the shopper recorded. */
export function goodsPaidCents(items: readonly ItemState[]): number {
  return items.reduce((sum, i) => sum + (i.status === "FOUND" && i.pricePaid !== null ? toCents(i.pricePaid) : 0), 0);
}

/**
 * Why the shopper cannot pack yet, or null: every line decided (found or not found), and a
 * till slip from every store something was bought at.
 */
export function packRefusal(items: readonly ItemState[], slipStoreIds: readonly string[]): string | null {
  if (items.some((i) => i.status === "PENDING" || i.status === "ASKED")) {
    return "Tick off or mark every item as not found first";
  }
  const bought = distinctStores(items.filter((i) => i.status === "FOUND"));
  if (bought.length === 0) return "Nothing was found; cancel the errand instead";
  const missing = bought.filter((s) => !slipStoreIds.includes(s));
  if (missing.length > 0) return `Photograph the till slip from every store (${missing.length} missing)`;
  return null;
}

// ─── Payee accounts ───────────────────────────────────────────

export interface PayeeDetails {
  bank: string;
  accountHolder: string;
  accountNumber: string;
  branchCode: string;
}

/** Why the details cannot be saved, or null. South African account numbers are 6 to 13 digits. */
export function payeeDetailsRefusal(d: PayeeDetails): string | null {
  if (d.bank.trim().length < 2 || d.bank.length > 60) return "Name the bank";
  if (d.accountHolder.trim().length < 2 || d.accountHolder.length > 80) return "Name the account holder";
  if (!/^\d{6,13}$/.test(d.accountNumber)) return "The account number is 6 to 13 digits";
  if (!/^\d{6}$/.test(d.branchCode)) return "The branch code is 6 digits";
  return null;
}

/** The deposit's EFT reference: short, and naming no person or item. */
export function depositReference(errandId: string): string {
  return `KM-${errandId.slice(-6).toUpperCase()}`;
}

// ─── Prescriptions ────────────────────────────────────────────

/**
 * On unless PHARMACY_PRESCRIPTIONS_ENABLED is exactly "false": the pharmacy takes
 * prescription medicines from the start (the owner's decision, 20 December 2026). The switch
 * stays so a pharmacist's or regulator's objection can turn it off without a release.
 */
export function prescriptionsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.PHARMACY_PRESCRIPTIONS_ENABLED !== "false";
}

/**
 * Why a pharmacy refuses an order. The excluded kinds are the pharmacist's judgement at approval,
 * not a list of medicines we keep (the owner's cautious defaults, question 25, pending the
 * pharmacist's confirmation).
 */
export const PHARMACY_DECLINE_REASONS = {
  COLD_CHAIN: "This medicine must stay cold, and we do not deliver cold-chain items.",
  CONTROLLED: "Schedule 5, 6 and other controlled medicines are not delivered for now; collect them at the pharmacy.",
  OUT_OF_STOCK: "The pharmacy does not have this in stock.",
  SCRIPT: "The pharmacist could not accept the prescription.",
  OTHER: "The pharmacy could not take this order.",
} as const;

export type PharmacyDeclineReason = keyof typeof PHARMACY_DECLINE_REASONS;

/** The app's own lines in the pharmacy chat: fixed text about status, never advice. */
export const PHARMACY_STATUS_LINES: Record<ErrandStatusName, string> = {
  REQUESTED: "Your order is with the pharmacist, who approves it and replies here with the price.",
  ACCEPTED: "The pharmacist has priced your order. Pay the deposit to the pharmacy's account below.",
  DEPOSIT_CONFIRMED: "The pharmacy has your deposit and is preparing your order.",
  PACKED: "Your order is sealed and waiting for a rider. Have your handover code ready.",
  DELIVERED: "Delivered. Pay the rest to the pharmacy's account if you have not.",
  CANCELLED: "This order was cancelled.",
  DECLINED: "The pharmacy could not take this order.",
};

/** That line, except that an order already paid for in full is not asked to pay. */
export function pharmacyStatusLine(status: ErrandStatusName, balancePaid: boolean): string {
  return status === "DELIVERED" && balancePaid ? "Delivered and paid. Thank you." : PHARMACY_STATUS_LINES[status];
}

// ─── What the pharmacist does next ────────────────────────────

/** What waits on the pharmacist now. The first four hold the customer up; the last two are money to look for. */
export type PharmacyTask = "REPLY" | "CHECK_SCRIPT" | "CALL" | "PRICE" | "SEAL" | "FIND_DEPOSIT" | "FIND_REST";

export interface PharmacyDeskFacts {
  status: ErrandStatusName;
  needsPrescription: boolean;
  scriptSent: boolean;
  scriptChecked: boolean;
  /** The pharmacist asked to speak to the customer and has not yet. */
  callWaiting: boolean;
  balanceConfirmed: boolean;
  /** Who wrote the conversation's last message; null when nobody has. */
  lastAuthor: "CUSTOMER" | "PHARMACY" | null;
  /** The customer can no longer be written to or called (ADR 0021). */
  contactClosed?: boolean;
}

/** The pharmacist's next steps on one order, the most urgent first. Pure: the page and the menu's count share it. */
export function pharmacyTasks(e: PharmacyDeskFacts): PharmacyTask[] {
  if (e.status === "CANCELLED" || e.status === "DECLINED") return [];
  if (e.status === "DELIVERED") return e.balanceConfirmed ? [] : ["FIND_REST"];
  const tasks: PharmacyTask[] = e.lastAuthor === "CUSTOMER" && !e.contactClosed ? ["REPLY"] : [];
  if (e.status === "REQUESTED") {
    if (e.callWaiting) tasks.push("CALL");
    if (e.needsPrescription && !e.scriptSent) return tasks; // the customer sends it first
    if (e.needsPrescription && !e.scriptChecked) tasks.push("CHECK_SCRIPT");
    else if (!e.callWaiting) tasks.push("PRICE");
  }
  if (e.status === "ACCEPTED") tasks.push("FIND_DEPOSIT");
  if (e.status === "DEPOSIT_CONFIRMED") tasks.push("SEAL");
  if (e.status === "PACKED" && !e.balanceConfirmed) tasks.push("FIND_REST");
  return tasks;
}

/** Whether the customer is waiting on the pharmacist: money to look for is not the customer waiting. */
export function customerWaits(tasks: readonly PharmacyTask[]): boolean {
  return tasks.some((t) => t !== "FIND_DEPOSIT" && t !== "FIND_REST");
}

// ─── Closing a stuck errand ───────────────────────────────────

/**
 * Why an admin closed an errand (Proposed, ADR 0017). A fixed list and no free text: a typed
 * note on a pharmacy order could hold health data.
 */
export const ERRAND_CLOSE_REASONS = {
  NO_REPLY: "The Errand Agent or pharmacy stopped answering",
  DELIVERY_FAILED: "The delivery failed",
  CUSTOMER_ASKED: "The customer asked us to stop it",
  PAYEE_ASKED: "The Errand Agent or pharmacy could not finish it",
  OTHER: "Another reason, settled with both sides",
} as const;

export type ErrandCloseReason = keyof typeof ERRAND_CLOSE_REASONS;

export function isErrandCloseReason(value: unknown): value is ErrandCloseReason {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(ERRAND_CLOSE_REASONS, value);
}

// ─── Who may send a shopping list ─────────────────────────────

/**
 * Errand Agent lists are for customers with at least `minimum` completed rides or deliveries
 * (the owner's answer to question 22, 20 December 2026; the threshold is a setting).
 */
export function knownCustomerRefusal(completedJobs: number, minimum = 1): string | null {
  if (completedJobs >= minimum) return null;
  return minimum === 1
    ? "Errand Agent lists are for customers who have finished a ride or delivery with us first."
    : `Errand Agent lists are for customers who have finished ${minimum} rides or deliveries with us first.`;
}

// ─── The delivery leg ─────────────────────────────────────────

interface RawExecutor {
  $executeRaw(query: TemplateStringsArray, ...values: unknown[]): Promise<number>;
}

/**
 * Creates the errand's delivery order and delivery through `ride.dispatch_errand`
 * (migration 9k_errands), which refuses an errand that is not PACKED or already has one.
 * The caller encrypts the handover code (`newHandoverCode`), so no key reaches the database.
 */
export async function dispatchErrand(
  db: RawExecutor,
  errandId: string,
  handoverCodeEnc: string,
): Promise<{ orderId: string; deliveryId: string }> {
  const orderId = `errord_${randomUUID().replace(/-/g, "")}`;
  const deliveryId = `errdel_${randomUUID().replace(/-/g, "")}`;
  await db.$executeRaw`SELECT ride.dispatch_errand(${errandId}, ${orderId}, ${deliveryId}, ${handoverCodeEnc})`;
  return { orderId, deliveryId };
}
