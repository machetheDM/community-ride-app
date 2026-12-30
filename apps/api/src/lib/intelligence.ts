import { z } from "zod";
import { recordAuditStrict, type Prisma } from "@ride/db";
import { RIDE_HABIT_RULE, clockText, findRideHabit } from "@ride/db/habits";
import { SUGGEST_RULE, popularNow, youMightLike } from "@ride/db/suggest";
import { servicesOn } from "@ride/db/services";
import { prisma } from "@/lib/prisma";
import { haversineKm } from "@/lib/geo";

/**
 * Customer intelligence, rules first (backlog R5; docs/ai/customer-intelligence-plan.md).
 *
 * Every answer carries `basis`: what produced it and how, in words a customer
 * can read. All three are rules or counts. None is a model, and none is called
 * AI (PRACTICES ML-6).
 *
 * Consent (POPIA s69): "Popular now" is counted over everyone's orders and
 * names nobody, so it needs none. "You might like" and "Ride to work" are read
 * from the customer's own history to suggest something they did not ask for:
 * marketing, so they answer only with the customer's marketing consent.
 */

export const consentSchema = z.object({ marketingConsent: z.boolean() });

export const popularQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
});

export interface Basis {
  kind: "count" | "rule";
  rule: string;
  label: string;
}

// ─── Consent ─────────────────────────────────────────────────

export async function readMarketingConsent(userId: string): Promise<{ marketingConsent: boolean; since: string | null }> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { marketingConsentAt: true } });
  return { marketingConsent: Boolean(user?.marketingConsentAt), since: user?.marketingConsentAt?.toISOString() ?? null };
}

/**
 * Gives or withdraws marketing consent, with its audit row in the same
 * transaction: the audit log is the record of when consent was given and
 * withdrawn, and it cannot be changed (ADR 0012). Asking for what is already
 * so changes nothing and writes nothing.
 */
export async function setMarketingConsent(userId: string, wanted: boolean, ip: string | null) {
  return prisma.$transaction(async (tx) => {
    const now = new Date();
    const changed = await tx.user.updateMany({
      where: { id: userId, marketingConsentAt: wanted ? null : { not: null } },
      data: { marketingConsentAt: wanted ? now : null },
    });
    if (changed.count === 1) {
      await recordAuditStrict(tx, {
        actorUserId: userId,
        actorRole: "CUSTOMER",
        action: wanted ? "consent.marketing.granted" : "consent.marketing.withdrawn",
        entityType: "User",
        entityId: userId,
        ip,
        detail: { source: "customer-app", covers: ["order-reminder", "you-might-like", "ride-to-work"] },
      });
    }
    const user = await tx.user.findUnique({ where: { id: userId }, select: { marketingConsentAt: true } });
    return {
      marketingConsent: Boolean(user?.marketingConsentAt),
      since: user?.marketingConsentAt?.toISOString() ?? null,
      changed: changed.count === 1,
    };
  });
}

/**
 * The product's first photo an admin approved, for the card (backlog R3, threat model UP-4). A
 * pending, rejected or removed photo is never listed, and /api/product-photos/[id] checks the
 * state again when the app asks for the picture itself.
 */
const firstApprovedPhoto = {
  where: { status: "APPROVED" },
  select: { id: true },
  orderBy: { position: "asc" },
  take: 1,
} satisfies Prisma.Product$photosArgs;

// ─── Popular now ─────────────────────────────────────────────

/**
 * Where "near you" is measured from: the point the app sent, else the
 * customer's latest delivery address, else nowhere in particular (every store).
 */
async function centre(userId: string, lat?: number, lng?: number): Promise<{ lat: number; lng: number } | null> {
  if (lat !== undefined && lng !== undefined) return { lat, lng };
  const last = await prisma.order.findFirst({
    where: { customerId: userId },
    orderBy: { createdAt: "desc" },
    select: { deliveryLat: true, deliveryLng: true },
  });
  return last ? { lat: last.deliveryLat, lng: last.deliveryLng } : null;
}

export async function popularNear(userId: string, lat?: number, lng?: number, now = new Date()) {
  const from = await centre(userId, lat, lng);
  const stores = await prisma.store.findMany({
    where: { isApproved: true },
    select: { id: true, name: true, isOpen: true, lat: true, lng: true },
  });
  const near = from ? stores.filter((s) => haversineKm(from, s) <= SUGGEST_RULE.nearKm) : stores;
  const storeById = new Map(near.map((s) => [s.id, s]));

  const lines = await prisma.orderItem.findMany({
    where: {
      order: {
        storeId: { in: [...storeById.keys()] },
        createdAt: { gte: new Date(now.getTime() - 24 * 60 * 60_000), lte: now },
        status: { not: "CANCELLED" },
      },
    },
    select: { orderId: true, productId: true, order: { select: { storeId: true, createdAt: true } } },
    take: 20_000,
  });
  const popular = popularNow(
    lines.map((l) => ({ orderId: l.orderId, productId: l.productId, storeId: l.order.storeId, createdAt: l.order.createdAt })),
    now
  );

  const products = await prisma.product.findMany({
    where: { id: { in: popular.items.map((i) => i.id) }, isAvailable: true },
    select: { id: true, name: true, price: true, storeId: true, photos: firstApprovedPhoto },
  });
  const productById = new Map(products.map((p) => [p.id, p]));

  return {
    basis: {
      kind: "count",
      rule: SUGGEST_RULE.popularVersion,
      label: from
        ? `Counted from orders in the last hour and day at stores within ${SUGGEST_RULE.nearKm} km. Not a prediction.`
        : "Counted from orders in the last hour and day at every store. Not a prediction.",
    } satisfies Basis,
    minShownCount: SUGGEST_RULE.minShownCount,
    items: popular.items.flatMap((c) => {
      const p = productById.get(c.id);
      const s = p ? storeById.get(p.storeId) : undefined;
      return p && s
        ? [{ productId: p.id, name: p.name, price: Number(p.price), storeId: s.id, storeName: s.name, photoId: p.photos[0]?.id ?? null, lastHour: c.lastHour, lastDay: c.lastDay }]
        : [];
    }),
    stores: popular.stores.flatMap((c) => {
      const s = storeById.get(c.id);
      return s ? [{ storeId: s.id, name: s.name, isOpen: s.isOpen, lastHour: c.lastHour, lastDay: c.lastDay }] : [];
    }),
  };
}

// ─── For you: "You might like" and "Ride to work" ────────────

const LIKE_LOOKBACK_MS = 90 * 24 * 60 * 60_000;

async function mightLike(userId: string, now: Date) {
  const since = new Date(now.getTime() - LIKE_LOOKBACK_MS);
  const mine = await prisma.orderItem.findMany({
    where: { order: { customerId: userId, createdAt: { gte: since }, status: { not: "CANCELLED" } } },
    select: { productId: true, quantity: true, product: { select: { storeId: true } } },
    take: 2_000,
  });
  if (mine.length === 0) return { favourites: [], alsoBought: [] };

  // First pass for the favourites, so only their stores' baskets are read.
  const { favourites } = youMightLike(mine, []);
  const favouriteStores = [...new Set(mine.filter((l) => favourites.includes(l.productId)).map((l) => l.product.storeId))];
  const others = await prisma.order.findMany({
    where: {
      storeId: { in: favouriteStores },
      customerId: { not: userId },
      createdAt: { gte: since },
      status: { not: "CANCELLED" },
      items: { some: { productId: { in: favourites } } },
    },
    select: { items: { select: { productId: true } } },
    orderBy: { createdAt: "desc" },
    take: 1_000,
  });
  const result = youMightLike(mine, others.map((o) => o.items.map((i) => i.productId)));

  const ids = [...result.favourites, ...result.alsoBought.map((a) => a.productId)];
  const products = await prisma.product.findMany({
    where: { id: { in: ids }, isAvailable: true, store: { isApproved: true } },
    select: { id: true, name: true, price: true, photos: firstApprovedPhoto, store: { select: { id: true, name: true, isOpen: true } } },
  });
  const byId = new Map(products.map((p) => [p.id, p]));
  const view = (id: string) => {
    const p = byId.get(id);
    return p ? [{ productId: p.id, name: p.name, price: Number(p.price), storeId: p.store.id, storeName: p.store.name, photoId: p.photos[0]?.id ?? null, storeOpen: p.store.isOpen }] : [];
  };
  return {
    favourites: result.favourites.flatMap(view),
    alsoBought: result.alsoBought.flatMap((a) => view(a.productId).map((v) => ({ ...v, together: a.together }))),
  };
}

async function rideToWork(userId: string, now: Date) {
  const rides = await prisma.ride.findMany({
    where: {
      customerId: userId,
      createdAt: { gte: new Date(now.getTime() - RIDE_HABIT_RULE.lookbackDays * 24 * 60 * 60_000) },
      status: { not: "CANCELLED" },
    },
    select: {
      createdAt: true, pickupLat: true, pickupLng: true, pickupAddress: true,
      dropoffLat: true, dropoffLng: true, dropoffAddress: true,
    },
    take: 500,
  });
  const habit = findRideHabit(rides, now);
  return habit ? { ...habit, usualTime: clockText(habit.minute) } : null;
}

export async function forYou(userId: string, now = new Date()) {
  const consent = await readMarketingConsent(userId);
  if (!consent.marketingConsent) {
    // Nothing is read from the customer's history without consent.
    return { marketingConsent: false, youMightLike: null, rideToWork: null };
  }
  return {
    marketingConsent: true,
    youMightLike: {
      basis: {
        kind: "rule",
        rule: SUGGEST_RULE.likeVersion,
        label: `What you order most, and what other customers order with it at the same store (at least ${SUGGEST_RULE.minTogether} orders). A rule, not a model.`,
      } satisfies Basis,
      ...(await mightLike(userId, now)),
    },
    // Not offered, and the rides not read, while rides are off (ADR 0024).
    rideToWork: !(await servicesOn(prisma)).RIDES ? null : {
      basis: {
        kind: "rule",
        rule: RIDE_HABIT_RULE.version,
        label: `A weekday ride you asked for at about the same time on ${RIDE_HABIT_RULE.minMatchedDays} or more days in the last 4 weeks. A rule, not a model.`,
      } satisfies Basis,
      habit: await rideToWork(userId, now),
    },
  };
}
