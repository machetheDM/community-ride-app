import Link from "next/link";
import { ShoppingBag, Package, DollarSign, Store as StoreIcon, ArrowRight, Users, Car, Bike, FileCheck2, Flag, CalendarDays, CheckCircle2, Images, LifeBuoy, BookOpenCheck } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireSession, type PortalSession } from "@/lib/session";
import { AutoRefresh } from "@/components/AutoRefresh";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { StatCard } from "@/components/ui/StatCard";
import { FigureChip } from "@/components/ui/FigureChip";
import { FeaturePanel } from "@/components/ui/FeaturePanel";
import { Ring } from "@/components/ui/Ring";
import { HourBars } from "@/components/ui/HourBars";
import { Avatar } from "@/components/ui/Avatar";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

const statusVariant: Record<string, "default" | "success" | "warning" | "danger" | "info" | "neutral"> = {
  PENDING: "info",
  CONFIRMED: "info",
  PREPARING: "warning",
  READY_FOR_PICKUP: "warning",
  OUT_FOR_DELIVERY: "default",
  DELIVERED: "success",
  CANCELLED: "danger",
};

/** Order states as the person behind the counter says them. */
const statusLabel: Record<string, string> = {
  PENDING: "New",
  CONFIRMED: "Accepted",
  PREPARING: "Preparing",
  READY_FOR_PICKUP: "Ready for pickup",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

/**
 * The overview: a merchant's own figures or, for an admin who runs no store,
 * platform totals. Counts only; the people behind them are on the admin pages,
 * where every view is audited.
 */
export default async function Overview() {
  const session = await requireSession();
  if (session.merchantId === null) return <AdminOverview session={session} />;
  return <MerchantOverview session={session} merchantId={session.merchantId} />;
}

async function AdminOverview({ session }: { session: PortalSession }) {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [customers, drivers, riders, stores, ordersToday, ridesToday, docsWaiting, openReports, storesWaiting, draftEvents, photosWaiting, ticketsWaiting, draftArticles] =
    await Promise.all([
      prisma.user.count({ where: { role: "CUSTOMER" } }),
      prisma.driver.count(),
      prisma.rider.count(),
      prisma.store.count(),
      prisma.order.count({ where: { createdAt: { gte: startOfDay } } }),
      prisma.ride.count({ where: { createdAt: { gte: startOfDay } } }),
      prisma.operatorDocument.count({ where: { status: "PENDING" } }),
      prisma.tripReport.count({ where: { status: "OPEN" } }),
      prisma.store.count({ where: { isApproved: false } }),
      prisma.event.count({ where: { status: "DRAFT" } }),
      prisma.productPhoto.count({ where: { status: "PENDING" } }),
      prisma.supportTicket.count({ where: { status: "OPEN" } }),
      prisma.helpArticle.count({ where: { status: "DRAFT" } }),
    ]);

  // What an admin has to act on, first; the totals after. Counts only, each linked to the
  // page where the work is done (and where viewing the people behind it is audited).
  const tasks = [
    { count: docsWaiting, one: "operator document to check", many: "operator documents to check", href: "/dashboard/operators", icon: FileCheck2 },
    { count: openReports, one: "open report", many: "open reports", href: "/dashboard/reports", icon: Flag },
    { count: ticketsWaiting, one: "support question waiting", many: "support questions waiting", href: "/dashboard/support", icon: LifeBuoy },
    { count: draftArticles, one: "help article to approve", many: "help articles to approve", href: "/dashboard/help", icon: BookOpenCheck },
    { count: storesWaiting, one: "store waiting for approval", many: "stores waiting for approval", href: "/dashboard/stores", icon: StoreIcon },
    { count: photosWaiting, one: "product photo to review", many: "product photos to review", href: "/dashboard/photos", icon: Images },
    { count: draftEvents, one: "event still a draft", many: "events still drafts", href: "/dashboard/events", icon: CalendarDays },
  ].filter((t) => t.count > 0);

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8">
      <PageHeader title={`Welcome back, ${session.name}`} subtitle="Platform overview" />

      <Card padding="none" className="mb-8">
        <div className="px-5 py-4 border-b border-line">
          <h2 className="text-sm font-semibold text-ink">Waiting on you</h2>
        </div>
        {tasks.length === 0 ? (
          <div className="flex items-center gap-3 px-5 py-5 text-sm text-ink-2">
            <CheckCircle2 size={18} className="text-ok" aria-hidden />
            Nothing waiting. Documents, reports, support questions, help articles, stores, photos and events are all dealt with.
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {tasks.map(({ count, one, many, href, icon: Icon }) => (
              <li key={href}>
                <Link href={href} className="flex items-center gap-4 px-5 py-4 hover:bg-surface transition-colors">
                  <span className="w-9 h-9 rounded-lg bg-warn-soft text-warn flex items-center justify-center shrink-0">
                    <Icon size={17} aria-hidden />
                  </span>
                  <span className="flex-1 text-sm text-ink">
                    <span className="font-semibold tabular-nums">{count}</span> {count === 1 ? one : many}
                  </span>
                  <ArrowRight size={16} className="text-muted" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <h2 className="text-sm font-semibold text-ink-2 mb-3">Today</h2>
      <div className="grid grid-cols-2 gap-4 mb-8">
        <StatCard label="Orders today" value={String(ordersToday)} icon={ShoppingBag} color="cyan" />
        <StatCard label="Rides today" value={String(ridesToday)} icon={Car} color="blue" />
      </div>

      <h2 className="text-sm font-semibold text-ink-2 mb-3">On the platform</h2>
      <div className="flex flex-wrap gap-3">
        <FigureChip label="Customers" value={String(customers)} icon={Users} />
        <FigureChip label="Drivers" value={String(drivers)} icon={Car} />
        <FigureChip label="Riders" value={String(riders)} icon={Bike} />
        <FigureChip label="Stores" value={String(stores)} icon={StoreIcon} />
      </div>
    </div>
  );
}

/** The hour of a moment in South Africa, 0 to 23, whatever the server's own clock zone. */
const sastHour = (d: Date) =>
  Number(new Intl.DateTimeFormat("en-ZA", { hour: "2-digit", hourCycle: "h23", timeZone: "Africa/Johannesburg" }).format(d));

async function MerchantOverview({ session, merchantId }: { session: PortalSession; merchantId: string }) {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  // Errand delivery orders are not this store's sales (ADR 0017).
  const storeWhere = { store: { merchantId }, errandId: null };
  const ACTIVE = ["PENDING", "CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY"] as const;

  const [todayList, byStatus, activeProducts, deliveredToday, stores, recentOrders, oldestWaiting] = await Promise.all([
    // Today's orders, only their times: the bars per hour and the ring's whole.
    prisma.order.findMany({ where: { ...storeWhere, createdAt: { gte: startOfDay } }, select: { createdAt: true, status: true } }),
    prisma.order.groupBy({ by: ["status"], where: { ...storeWhere, status: { in: [...ACTIVE] } }, _count: { _all: true } }),
    prisma.product.count({ where: { store: { merchantId }, isAvailable: true } }),
    prisma.order.findMany({
      where: { ...storeWhere, status: "DELIVERED", deliveredAt: { gte: startOfDay } },
      select: { total: true },
    }),
    prisma.store.findMany({
      where: { merchantId },
      select: { id: true, name: true, isOpen: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.order.findMany({
      where: storeWhere,
      orderBy: { createdAt: "desc" },
      take: 6,
      include: { customer: { select: { name: true } }, store: { select: { name: true } } },
    }),
    // The order that has waited longest: what the dark panel is about.
    prisma.order.findFirst({
      where: { ...storeWhere, status: { in: ["PENDING", "CONFIRMED", "PREPARING"] } },
      orderBy: { createdAt: "asc" },
      select: {
        id: true, status: true, createdAt: true, store: { select: { name: true } }, _count: { select: { items: true } },
        items: { take: 1, select: { productId: true } },
      },
    }),
  ]);

  const count = (...statuses: string[]) =>
    byStatus.filter((g) => statuses.includes(g.status)).reduce((sum, g) => sum + g._count._all, 0);
  const waiting = count("PENDING", "CONFIRMED", "PREPARING");
  const chips = [
    { label: "new", n: count("PENDING") },
    { label: "preparing", n: count("CONFIRMED", "PREPARING") },
    { label: "ready", n: count("READY_FOR_PICKUP") },
    { label: "with a rider", n: count("OUT_FOR_DELIVERY") },
  ];
  const perHour: Record<number, number> = {};
  for (const o of todayList) perHour[sastHour(o.createdAt)] = (perHour[sastHour(o.createdAt)] ?? 0) + 1;
  const revenueToday = deliveredToday.reduce((sum, o) => sum + Number(o.total), 0);
  const openStores = stores.filter((s) => s.isOpen).length;
  // The ring's part and whole are the same orders: today's, and how many of them are delivered.
  const deliveredOfToday = todayList.filter((o) => o.status === "DELIVERED").length;

  // One picture for the hero: an approved photo of what the oldest waiting order holds, or else
  // of any of this merchant's products. Served by /product-photo/[id], to this merchant only.
  const photo = await prisma.productPhoto.findFirst({
    where: {
      status: "APPROVED",
      product: oldestWaiting?.items[0] ? { id: oldestWaiting.items[0].productId } : { store: { merchantId } },
    },
    orderBy: { position: "asc" },
    select: { id: true, product: { select: { name: true } } },
  });

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8">
      <AutoRefresh />
      <PageHeader
        title="Overview"
        subtitle={`Welcome back, ${session.name} · ${new Date().toLocaleDateString("en-ZA", { timeZone: "Africa/Johannesburg", weekday: "long", day: "numeric", month: "long" })}`}
      />

      {/* The page's one dark panel (P1, 19 December 2026), the hero: what is happening now. */}
      <div className="mb-6">
        <FeaturePanel
          {...(waiting > 0 && oldestWaiting
            ? {
                eyebrow: "Now",
                title: `${waiting} ${waiting === 1 ? "order needs" : "orders need"} you`,
                action: { href: "/dashboard/orders", label: "Open orders" },
              }
            : { eyebrow: "Today", title: "All caught up", action: { href: "/dashboard/orders", label: "View orders" } })}
          image={photo ? { src: `/product-photo/${photo.id}`, alt: photo.product.name } : undefined}
        >
          {waiting > 0 && oldestWaiting ? (
            <>
              <p>
                Waiting longest: {oldestWaiting.store.name} · {oldestWaiting._count.items}{" "}
                {oldestWaiting._count.items === 1 ? "item" : "items"} · {statusLabel[oldestWaiting.status] ?? oldestWaiting.status}, placed{" "}
                {oldestWaiting.createdAt.toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
              </p>
              <p>Accept new orders and mark them ready, so a rider can collect them.</p>
            </>
          ) : (
            <p>Nothing is waiting on you. New orders appear on the board by themselves.</p>
          )}
        </FeaturePanel>
      </div>

      {/* Where the orders are, as pills: counts straight from the server. */}
      <div className="mb-6 flex flex-wrap gap-2" aria-label="Orders by state">
        {chips.map(({ label, n }) => (
          <span key={label} className={`inline-flex items-center gap-2 h-11 px-4 rounded-pill border text-sm ${n > 0 ? "bg-canvas border-line text-ink" : "bg-transparent border-line text-muted"}`}>
            <span className="text-base font-semibold tabular-nums">{n}</span> {label}
          </span>
        ))}
      </div>

      {/* Side by side from 1024 px; on a tablet held upright each card takes the full width, so the
          ring captions are not squeezed beside the rings. */}
      <div className="grid gap-4 lg:grid-cols-3 mb-8">
        <Card className="space-y-5">
          <h2 className="text-sm font-semibold text-ink">Today at a glance</h2>
          <Ring value={deliveredOfToday} total={todayList.length} label="Delivered" caption="orders from today delivered" empty="No orders yet today" />
          <Ring value={openStores} total={stores.length} label="Stores open" caption="stores accepting orders" />
        </Card>
        <Card className="lg:col-span-2">
          <div className="flex items-baseline justify-between mb-4">
            <h2 className="text-sm font-semibold text-ink">Orders per hour today</h2>
            <span className="text-xs text-muted tabular-nums">{todayList.length} today</span>
          </div>
          <HourBars counts={perHour} nowHour={sastHour(new Date())} />
        </Card>
      </div>

      <div className="mb-8 flex flex-wrap gap-3">
        <FigureChip label="Products on sale" value={String(activeProducts)} icon={Package} />
        <FigureChip label="Sales delivered today" value={`R ${revenueToday.toFixed(0)}`} icon={DollarSign} />
        <FigureChip label="Delivered today" value={String(deliveredToday.length)} icon={ShoppingBag} />
      </div>
      <Card padding="none">
        <div className="flex items-center justify-between p-5 border-b border-line">
          <h2 className="text-sm font-semibold text-ink">Recent orders</h2>
          <Link href="/dashboard/orders" className="text-sm font-semibold text-brand hover:text-brand-strong flex items-center gap-1 h-9 -my-2 px-2 rounded-lg">
            View all <ArrowRight size={12} />
          </Link>
        </div>
        <div className="divide-y divide-line">
          {recentOrders.length === 0 ? (
            <EmptyState title="No orders yet" description="Orders will appear here once customers start ordering." />
          ) : (
            recentOrders.map((order) => (
              <div key={order.id} className="flex items-center justify-between p-4 gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={order.customer.name} size="sm" />
                  <div className="min-w-0">
                    <p className="text-ink text-sm font-semibold truncate">{order.customer.name}</p>
                    <p className="text-muted text-xs truncate">{order.store.name}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <Badge variant={statusVariant[order.status] ?? "neutral"}>{statusLabel[order.status] ?? order.status}</Badge>
                  <span className="text-muted text-sm w-20 text-right">R {Number(order.total).toFixed(2)}</span>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
