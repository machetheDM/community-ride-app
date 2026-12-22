import { requireSession } from "@/lib/session";
import { navFor } from "@/lib/access";
import { Sidebar } from "@/components/Sidebar";
import { AutoRefresh } from "@/components/AutoRefresh";
import { pharmacyDesk } from "@/lib/pharmacy-desk";
import { PageSettle } from "@/components/PageSettle";

/**
 * The shell only. This check decides what the sidebar shows; it does not protect
 * any page, because a layout neither re-runs on navigation nor stops its pages
 * from rendering. Each page calls `requireAdmin()` or `requireMerchant()` itself.
 *
 * From `md` (a tablet) the navigation is a column beside the page; below it, a top bar.
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  // The partner pharmacy alone: its orders in the menu, and how many wait on the pharmacist.
  const desk = await pharmacyDesk(session);
  const nav = navFor(session);
  if (!desk) nav.main = nav.main.filter(({ icon }) => icon !== "pharmacy");

  return (
    <div className="min-h-screen md:flex">
      <PageSettle />
      {/* The portal has no push: whatever page the pharmacist is on, the menu's count keeps up. */}
      {desk ? <AutoRefresh intervalMs={30_000} /> : null}
      <Sidebar
        name={session.name}
        roleLabel={session.role === "ADMIN" ? "Administrator" : "Merchant"}
        nav={nav}
        waiting={desk ? { pharmacy: desk.waiting } : {}}
      />
      {/* page-enter: each new page's blocks rise in, one after another (globals.css). */}
      {/* The page is one rounded sheet floating on the pale ground (round 3); on a phone it fills the width. */}
      <main id="main" className="flex-1 min-w-0 md:p-3">
        <div className="md:rounded-[28px] md:bg-surface md:shadow-[0_24px_60px_rgba(20,20,20,0.08)] md:min-h-[calc(100vh-24px)]">
          <div className="page-enter max-w-6xl xl:max-w-[1560px] mx-auto">{children}</div>
        </div>
      </main>
    </div>
  );
}
