/**
 * The shapes the errand routes send (backlog R9 and R10, ADR 0017). Every amount is the
 * server's: the app sends lines and an address, never a fee, an estimate or a deposit.
 */
export interface ErrandItem {
  id: string;
  storeId: string;
  name: string;
  quantity: number;
  status: "PENDING" | "FOUND" | "NOT_FOUND" | "ASKED";
  estimate: string | null;
  estimateLabel: string | null;
  pricePaid: string | null;
  question: string | null;
  answer: string | null;
}

export interface Errand {
  id: string;
  kind: "SHOPPER" | "PHARMACY";
  status: "REQUESTED" | "ACCEPTED" | "DEPOSIT_CONFIRMED" | "PACKED" | "DELIVERED" | "CANCELLED" | "DECLINED";
  stores: { storeId: string; name: string; items: ErrandItem[] }[];
  fees: { shopperFee: string; serviceFee: string; deliveryFee: string };
  goods: { estimate: string | null; estimateNotice: string | null; paidSoFar: string; limit: string };
  deposit: { due: string | null; percent: number; confirmedAt: string | null };
  slips: { id: string; storeId: string; createdAt: string }[];
  balanceDue: string;
  deliveryAddress?: string;
  request?: string | null;
  needsPrescription?: boolean;
  scriptSent?: boolean;
  scriptCheckedAt?: string | null;
  callWaiting?: boolean;
  statusLine?: string | null;
  declineReason?: string | null;
  /** What to quote to our team; it says nothing about the errand. */
  reference: string;
  /** Our team closed it. A deposit is returned by whoever was paid: we never held it. */
  closed: { reason: string; text: string; depositReturnDue: boolean; deposit: string | null } | null;
  balanceConfirmedAt: string | null;
  payee?: { name: string; bank: string; accountHolder: string; accountNumber: string; branchCode: string; reference: string } | null;
  delivery?: { status: string; rider: { name: string } | null; handoverCode: string | null } | null;
  /** When an Errand Agent took the list; the pharmacy approved the order. */
  acceptedAt: string | null;
  /** One of the two has blocked the other: no more questions or messages. The job goes on. */
  contactClosed: boolean;
  createdAt: string;
}

export const ERRAND_STATUS: Record<Errand["status"], { label: string; tone: "neutral" | "brand" | "warn" | "danger" | "info" | "ink" }> = {
  REQUESTED: { label: "Waiting", tone: "warn" },
  ACCEPTED: { label: "Pay the deposit", tone: "info" },
  DEPOSIT_CONFIRMED: { label: "Being prepared", tone: "brand" },
  PACKED: { label: "On its way", tone: "brand" },
  DELIVERED: { label: "Delivered", tone: "neutral" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
  DECLINED: { label: "Declined", tone: "danger" },
};

export const ITEM_STATUS: Record<ErrandItem["status"], string> = {
  PENDING: "To find",
  FOUND: "Found",
  NOT_FOUND: "Not found",
  ASKED: "Question for you",
};

/** Delivered, cancelled or declined: nothing more will happen to it. */
export const isOver = (e: Pick<Errand, "status">) => ["DELIVERED", "CANCELLED", "DECLINED"].includes(e.status);

/** "3 items from 2 shops" for a shopping list; nothing for a pharmacy order, whose text is private. */
export function listSummary(e: Pick<Errand, "kind" | "stores">): string | null {
  if (e.kind !== "SHOPPER" || e.stores.length === 0) return null;
  const lines = e.stores.reduce((n, s) => n + s.items.length, 0);
  const shops = e.stores.length;
  return `${lines} item${lines === 1 ? "" : "s"} from ${shops === 1 ? e.stores[0].name : `${shops} shops`}`;
}

/** The steps to the door, in the order an errand takes them. */
export const ERRAND_STEPS: Record<Errand["kind"], readonly string[]> = {
  SHOPPER: ["List sent", "An Errand Agent took it", "Deposit received, shopping", "Packed for the rider", "Delivered"],
  PHARMACY: ["Order sent", "Priced by the pharmacist", "Deposit received", "Sealed for the rider", "Delivered"],
};
export const ERRAND_ORDER: readonly Errand["status"][] = ["REQUESTED", "ACCEPTED", "DEPOSIT_CONFIRMED", "PACKED", "DELIVERED"];
