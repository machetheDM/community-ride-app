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

async function MerchantOverview({ session, merchantId }: { session: PortalSession; merchantId: string }) {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const storeWhere = { store: { merchantId } };

  const [todayOrders, pendingOrders, activeProducts, deliveredToday, stores, recentOrders, oldestWaiting] = await Promise.all([
    prisma.order.count({ where: { ...storeWhere, createdAt: { gte: startOfDay } } }),
    prisma.order.count({ where: { ...storeWhere, status: { in: ["PENDING", "CONFIRMED", "PREPARING"] } } }),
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
      select: { status: true, createdAt: true, store: { select: { name: true } }, _count: { select: { items: true } } },
    }),
  ]);

  const revenueToday = deliveredToday.reduce((sum, o) => sum + Number(o.total), 0);

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8">
      <AutoRefresh intervalMs={15000} />

      <PageHeader
        title={`Welcome back, ${session.name}`}
        subtitle={new Date().toLocaleDateString("en-ZA", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
      />

      {/* The page's one dark panel (P1, 19 December 2026): what is happening now. */}
      {pendingOrders > 0 && oldestWaiting && (
        <div className="mb-8">
          <FeaturePanel
            eyebrow="Now"
            title={`${pendingOrders} ${pendingOrders === 1 ? "order needs" : "orders need"} you`}
            action={{ href: "/dashboard/orders", label: "Open orders" }}
          >
            <p>
              Waiting longest: {oldestWaiting.store.name} · {oldestWaiting._count.items}{" "}
              {oldestWaiting._count.items === 1 ? "item" : "items"} · {statusLabel[oldestWaiting.status] ?? oldestWaiting.status}, placed{" "}
              {oldestWaiting.createdAt.toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
            </p>
            <p>Accept new orders and mark them ready, so a rider can collect them.</p>
          </FeaturePanel>
        </div>
      )}

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 mb-8">
        <StatCard label="Orders today" value={String(todayOrders)} sub={`${pendingOrders} need action`} icon={ShoppingBag} color="amber" />
        <StatCard label="Products on sale" value={String(activeProducts)} sub="available" icon={Package} color="blue" />
        <StatCard label="Sales delivered today" value={`R ${revenueToday.toFixed(0)}`} sub={`${deliveredToday.length} delivered`} icon={DollarSign} color="emerald" />
        <StatCard label="Stores open" value={`${stores.filter((s) => s.isOpen).length}/${stores.length}`} sub="accepting orders" icon={StoreIcon} color="purple" />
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
