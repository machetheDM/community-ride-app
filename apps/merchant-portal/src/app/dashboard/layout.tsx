import { requireSession } from "@/lib/session";
import { navFor } from "@/lib/access";
import { Sidebar } from "@/components/Sidebar";
import { AutoRefresh } from "@/components/AutoRefresh";
import { pharmacyDesk } from "@/lib/pharmacy-desk";
import { prisma } from "@/lib/prisma";
import { WAITING_STATUSES, ownOrders } from "@/lib/store-orders";
import { NewOrderBell } from "@/components/OrderSound";
import { PageSettle } from "@/components/PageSettle";

/**
 * The shell only. This check decides what the sidebar shows; it does not protect
 * any page, because a layout neither re-runs on navigation nor stops its pages
 * from rendering. Each page calls `requireAdmin()` or `requireMerchant()` itself.
 *
 * From `md` (a tablet) the navigation is a column beside the page; below it, a top bar.
 * Menu and page top are one green ground, and the page's content is a light sheet laid on it
 * (round 5): `PageHeader` draws the join, as wide as the `@container` below.
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  // The partner pharmacy alone: its orders in the menu, and how many wait on the pharmacist.
  const [desk, orders, fresh] = await Promise.all([
    pharmacyDesk(session),
    // A merchant's orders waiting on the store: the same count as the overview's "need you".
    session.merchantId === null ? 0 : prisma.order.count({ where: { ...ownOrders(session.merchantId), status: { in: [...WAITING_STATUSES] } } }),
    // Orders nobody has accepted yet: each one rings when it arrives.
    session.merchantId === null ? [] : prisma.order.findMany({ where: { ...ownOrders(session.merchantId), status: "PENDING" }, select: { id: true }, take: 100 }),
  ]);
  const nav = navFor(session);
  if (!desk) nav.main = nav.main.filter(({ icon }) => icon !== "pharmacy");

  return (
    <div className="min-h-screen md:flex">
      <PageSettle />
      {/* The portal has no push: whatever page the store or pharmacist is on, the menu's counts keep up. */}
      {session.merchantId !== null ? <AutoRefresh intervalMs={30_000} /> : null}
      {session.merchantId !== null ? <NewOrderBell ids={fresh.map((o) => o.id)} /> : null}
      <Sidebar
        name={session.name}
        roleLabel={session.role === "ADMIN" ? "Administrator" : "Merchant"}
        nav={nav}
        waiting={{ orders, pharmacy: desk?.waiting ?? 0 }}
      />
      {/* page-enter: each new page's blocks rise in, one after another (globals.css). */}
      <main id="main" className="@container flex-1 min-w-0 sheet min-h-screen">
        <div className="page-enter max-w-6xl xl:max-w-[1560px] mx-auto">{children}</div>
      </main>
    </div>
  );
}
