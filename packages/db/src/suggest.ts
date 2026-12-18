/**
 * "Popular now" and "You might like" (`@ride/db/suggest`; backlog R5).
 *
 * Both are RULES over order counts, not models, and the API labels them so
 * (PRACTICES ML-6). A recommendation model (collaborative filtering) may replace
 * "You might like" only after it beats this rule offline: see
 * docs/ai/customer-intelligence-plan.md.
 *
 * Pure: the caller fetches the rows, so every branch is tested without a database.
 */

const HOUR_MS = 60 * 60_000;

export const SUGGEST_RULE = {
  popularVersion: "popular-count-v1",
  likeVersion: "co-purchase-rule-v1",
  /** Stores within this distance of the customer count as "near you". */
  nearKm: 10,
  /**
   * A count under this is not shown. In a small township, "1 order of X at Y in the
   * last hour" can say who ordered it; three or more says only that it is popular.
   */
  minShownCount: 3,
  /** How many popular items and stores to return. */
  popularLimit: 5,
  /** The customer's own favourites shown. */
  favouriteLimit: 3,
  /** Items others buy together with them. */
  alsoBoughtLimit: 5,
  /** "Bought together" needs at least this many other customers' orders. */
  minTogether: 2,
} as const;

export type SuggestRule = typeof SUGGEST_RULE;

// ─── Popular now ─────────────────────────────────────────────

export interface OrderLine {
  orderId: string;
  storeId: string;
  productId: string;
  createdAt: Date;
}

export interface PopularCount {
  id: string;
  /** Orders in the last hour, or null when fewer than `minShownCount`. */
  lastHour: number | null;
  /** Orders in the last day (at least `minShownCount`, or the entry is left out). */
  lastDay: number;
}

export interface PopularNow {
  items: PopularCount[];
  stores: PopularCount[];
}

function counts(lines: OrderLine[], key: (l: OrderLine) => string, now: Date, rule: SuggestRule): PopularCount[] {
  const hourAgo = now.getTime() - HOUR_MS;
  const dayAgo = now.getTime() - 24 * HOUR_MS;
  // Distinct orders per key: three plates in one order are one order.
  const day = new Map<string, Set<string>>();
  const hour = new Map<string, Set<string>>();
  for (const l of lines) {
    const t = l.createdAt.getTime();
    if (t < dayAgo || t > now.getTime()) continue;
    const k = key(l);
    if (!day.has(k)) day.set(k, new Set());
    day.get(k)!.add(l.orderId);
    if (t >= hourAgo) {
      if (!hour.has(k)) hour.set(k, new Set());
      hour.get(k)!.add(l.orderId);
    }
  }
  return [...day.entries()]
    .map(([id, orders]) => {
      const h = hour.get(id)?.size ?? 0;
      return { id, lastDay: orders.size, lastHour: h >= rule.minShownCount ? h : null };
    })
    .filter((c) => c.lastDay >= rule.minShownCount)
    .sort((a, b) => (b.lastHour ?? 0) - (a.lastHour ?? 0) || b.lastDay - a.lastDay || a.id.localeCompare(b.id))
    .slice(0, rule.popularLimit);
}

/** Counts of orders per item and per store over the last hour and day. Lines must already be near the customer. */
export function popularNow(lines: OrderLine[], now: Date, rule: SuggestRule = SUGGEST_RULE): PopularNow {
  return {
    items: counts(lines, (l) => l.productId, now, rule),
    stores: counts(lines, (l) => l.storeId, now, rule),
  };
}

// ─── You might like ──────────────────────────────────────────

export interface MyLine {
  productId: string;
  quantity: number;
}

export interface YouMightLike {
  /** What the customer orders most, most first. */
  favourites: string[];
  /** What other customers buy in the same order as a favourite, with how many orders. */
  alsoBought: { productId: string; together: number }[];
}

/**
 * The customer's most-ordered items, then what other customers put in the same
 * basket as one of them. `otherBaskets` are other customers' orders, each a list
 * of product ids, from the stores the favourites belong to.
 */
export function youMightLike(mine: MyLine[], otherBaskets: string[][], rule: SuggestRule = SUGGEST_RULE): YouMightLike {
  const totals = new Map<string, number>();
  for (const l of mine) totals.set(l.productId, (totals.get(l.productId) ?? 0) + l.quantity);
  const favourites = [...totals.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, rule.favouriteLimit)
    .map(([id]) => id);

  const favouriteSet = new Set(favourites);
  const together = new Map<string, number>();
  for (const basket of otherBaskets) {
    const products = new Set(basket);
    if (![...products].some((p) => favouriteSet.has(p))) continue;
    for (const p of products) {
      if (!favouriteSet.has(p)) together.set(p, (together.get(p) ?? 0) + 1);
    }
  }
  const alsoBought = [...together.entries()]
    .filter(([, n]) => n >= rule.minTogether)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, rule.alsoBoughtLimit)
    .map(([productId, n]) => ({ productId, together: n }));

  return { favourites, alsoBought };
}
