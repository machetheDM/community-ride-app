import { requireSession } from "@/lib/session";
import { navFor } from "@/lib/access";
import { Sidebar } from "@/components/Sidebar";

/**
 * The shell only. This check decides what the sidebar shows; it does not protect
 * any page, because a layout neither re-runs on navigation nor stops its pages
 * from rendering. Each page calls `requireAdmin()` or `requireMerchant()` itself.
 *
 * From `md` (a tablet) the navigation is a column beside the page; below it, a top bar.
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();

  return (
    <div className="min-h-screen md:flex">
      <Sidebar
        name={session.name}
        roleLabel={session.role === "ADMIN" ? "Administrator" : "Merchant"}
        nav={navFor(session)}
      />
      {/* page-enter: each new page's blocks rise in, one after another (globals.css). */}
      <main id="main" className="flex-1 min-w-0"><div className="page-enter max-w-6xl mx-auto">{children}</div></main>
    </div>
  );
}
