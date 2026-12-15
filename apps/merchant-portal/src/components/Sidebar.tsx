"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ShoppingBag,
  Store,
  Users,
  Car,
  Bike,
  CreditCard,
  Settings,
  LogOut,
  Building2,
  BarChart3,
  ShieldOff,
  Landmark,
  MapPinned,
  CalendarDays,
  BadgeCheck,
  Flag,
} from "lucide-react";
import { signOut, signOutEverywhere } from "@/lib/actions";
import type { NavIcon, NavSections } from "@/lib/access";
import { Avatar } from "@/components/ui/Avatar";

const icons: Record<NavIcon, React.ElementType> = {
  overview: LayoutDashboard,
  orders: ShoppingBag,
  store: Store,
  analytics: BarChart3,
  stores: Building2,
  complexes: Landmark,
  venues: MapPinned,
  events: CalendarDays,
  operators: BadgeCheck,
  reports: Flag,
  drivers: Car,
  riders: Bike,
  users: Users,
  payments: CreditCard,
  settings: Settings,
};

function NavLink({ href, label, icon, active }: { href: string; label: string; icon: NavIcon; active: boolean }) {
  const Icon = icons[icon];
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-3 px-3 h-9 rounded-lg text-sm transition-colors ${
        active ? "bg-sunken text-ink font-semibold" : "text-muted hover:text-ink hover:bg-surface"
      }`}
    >
      <Icon size={17} strokeWidth={active ? 2.25 : 1.75} />
      {label}
    </Link>
  );
}

/**
 * Shows only the links the signed-in role may open (`navFor` in `lib/access.ts`).
 * Hiding a link is a courtesy, not a control: every page enforces its own access.
 */
export function Sidebar({ name, roleLabel, nav }: { name: string; roleLabel: string; nav: NavSections }) {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || (href !== "/dashboard" && pathname.startsWith(href));

  return (
    <aside className="w-60 bg-canvas border-r border-line flex flex-col shrink-0 h-screen sticky top-0">
      <div className="px-5 h-16 flex items-center border-b border-line">
        <div>
          <p className="font-bold text-ink text-[15px] tracking-tight leading-tight">Community Ride</p>
          <p className="text-xs text-muted">{roleLabel === "Administrator" ? "Admin console" : "Merchant portal"}</p>
        </div>
      </div>

      <nav className="flex-1 p-3 space-y-0.5 overflow-auto">
        {nav.main.map(({ href, label, icon }) => (
          <NavLink key={href} href={href} label={label} icon={icon} active={isActive(href)} />
        ))}

        {nav.admin.length > 0 && (
          <div className="pt-4">
            <p className="px-3 pb-2 text-[11px] font-semibold text-subtle uppercase tracking-wider">Administration</p>
            <div className="space-y-0.5">
              {nav.admin.map(({ href, label, icon }) => (
                <NavLink key={href} href={href} label={label} icon={icon} active={isActive(href)} />
              ))}
            </div>
          </div>
        )}
      </nav>

      <div className="p-3 border-t border-line">
        <div className="flex items-center gap-3 px-2 py-2">
          <Avatar name={name} size="sm" />
          <div className="min-w-0">
            <p className="font-medium text-ink text-sm truncate">{name}</p>
            <p className="text-xs text-muted">{roleLabel}</p>
          </div>
        </div>
        <form action={signOut}>
          <button
            type="submit"
            className="w-full flex items-center gap-3 px-3 h-9 rounded-lg text-sm text-muted hover:text-ink hover:bg-surface transition-colors"
          >
            <LogOut size={16} strokeWidth={1.75} />
            Sign out
          </button>
        </form>
        <form action={signOutEverywhere}>
          <button
            type="submit"
            title="Ends every portal session and signs this number out of the apps"
            className="w-full flex items-center gap-3 px-3 h-9 rounded-lg text-sm text-muted hover:text-danger hover:bg-danger-soft transition-colors"
          >
            <ShieldOff size={16} strokeWidth={1.75} />
            Sign out everywhere
          </button>
        </form>
      </div>
    </aside>
  );
}
