import Link from "next/link";
import { ShoppingBag, Store as StoreIcon, ArrowRight, Users, Car, Bike, FileCheck2, Flag, CalendarDays, CheckCircle2, Images, LifeBuoy, BookOpenCheck, UserRoundCheck } from "lucide-react";
import { REAL_PEOPLE } from "@ride/db/review";
import { prisma } from "@/lib/prisma";
import { requireSession, type PortalSession } from "@/lib/session";
import { photosWaitingFor } from "@/lib/profile-photos";
import { startOfSaDay } from "@/lib/store-figures";
import { MerchantOverview } from "./MerchantOverview";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { StatCard } from "@/components/ui/StatCard";
import { FigureChip } from "@/components/ui/FigureChip";

export const metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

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
  const startOfDay = startOfSaDay(new Date());

  const [customers, drivers, riders, stores, ordersToday, ridesToday, docsWaiting, openReports, storesWaiting, draftEvents, photosWaiting, facesWaiting, ticketsWaiting, draftArticles] =
    await Promise.all([
      prisma.user.count({ where: { role: "CUSTOMER", ...REAL_PEOPLE } }),
      prisma.driver.count({ where: { user: REAL_PEOPLE } }),
      prisma.rider.count(),
      prisma.store.count(),
      prisma.order.count({ where: { createdAt: { gte: startOfDay } } }),
      prisma.ride.count({ where: { createdAt: { gte: startOfDay }, customer: REAL_PEOPLE } }),
      prisma.operatorDocument.count({ where: { status: "PENDING" } }),
      prisma.tripReport.count({ where: { status: "OPEN" } }),
      prisma.store.count({ where: { isApproved: false } }),
      prisma.event.count({ where: { status: "DRAFT" } }),
      prisma.productPhoto.count({ where: { status: "PENDING" } }),
      prisma.user.count({ where: photosWaitingFor(session.userId) }),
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
    { count: facesWaiting, one: "profile photo to check", many: "profile photos to check", href: "/dashboard/profile-photos", icon: UserRoundCheck },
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
