"use client";

import { useEffect, useState } from "react";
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
  BookOpenCheck,
  LifeBuoy,
  Package,
  Images,
  Menu,
  X,
} from "lucide-react";
import { signOut, signOutEverywhere } from "@/lib/actions";
import type { NavIcon, NavSections } from "@/lib/access";
import { Avatar } from "@/components/ui/Avatar";

const icons: Record<NavIcon, React.ElementType> = {
  overview: LayoutDashboard,
  orders: ShoppingBag,
  store: Store,
  products: Package,
  photos: Images,
  analytics: BarChart3,
  stores: Building2,
  complexes: Landmark,
  venues: MapPinned,
  events: CalendarDays,
  operators: BadgeCheck,
  reports: Flag,
  help: BookOpenCheck,
  support: LifeBuoy,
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
      className={`relative flex items-center gap-3 px-3 h-10 rounded-lg text-sm transition-colors ${
        active
          ? "bg-sunken text-ink font-semibold before:absolute before:left-0 before:top-2 before:bottom-2 before:w-0.5 before:rounded-full before:bg-ink"
          : "text-muted hover:text-ink hover:bg-surface"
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
 *
 * On a wide screen the navigation is a fixed column. Below `lg` it was the same 240-pixel
 * column, which left a phone about 150 pixels for the page; there it is a top bar with a
 * menu that slides over the page and closes when a link is followed.
 */
export function Sidebar({ name, roleLabel, nav }: { name: string; roleLabel: string; nav: NavSections }) {
  const pathname = usePathname();
  // Open "at" a path: following a link changes the path, which closes the menu with no effect.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const setOpen = (value: boolean) => setOpenAt(value ? pathname : null);
  const isActive = (href: string) => pathname === href || (href !== "/dashboard" && pathname.startsWith(href));
  const product = roleLabel === "Administrator" ? "Admin console" : "Merchant portal";
  const current = [...nav.main, ...nav.admin].find(({ href }) => isActive(href))?.label ?? product;

  // Escape closes the menu.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenAt(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const panel = (
    <>
      <nav aria-label="Portal" className="flex-1 p-3 space-y-0.5 overflow-auto">
        {nav.main.map(({ href, label, icon }) => (
          <NavLink key={href} href={href} label={label} icon={icon} active={isActive(href)} />
        ))}

        {nav.admin.length > 0 && (
          <div className="pt-4">
            <p className="px-3 pb-2 text-[11px] font-semibold text-muted uppercase tracking-wider">Administration</p>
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
            className="w-full flex items-center gap-3 px-3 h-10 rounded-lg text-sm text-muted hover:text-ink hover:bg-surface transition-colors"
          >
            <LogOut size={16} strokeWidth={1.75} />
            Sign out
          </button>
        </form>
        <form action={signOutEverywhere}>
          <button
            type="submit"
            title="Ends every portal session and signs this number out of the apps"
            className="w-full flex items-center gap-3 px-3 h-10 rounded-lg text-sm text-muted hover:text-danger hover:bg-danger-soft transition-colors"
          >
            <ShieldOff size={16} strokeWidth={1.75} />
            Sign out everywhere
          </button>
        </form>
      </div>
    </>
  );

  const brand = (
    <div>
      <p className="font-bold text-ink text-[15px] tracking-tight leading-tight">Community Ride</p>
      <p className="text-xs text-muted">{product}</p>
    </div>
  );

  return (
    <>
      {/* Phones and tablets: a top bar, and the navigation as a sheet over the page. */}
      <header className="lg:hidden sticky top-0 z-30 h-14 bg-canvas/95 backdrop-blur border-b border-line flex items-center gap-3 px-4">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open the menu"
          aria-expanded={open}
          aria-controls="portal-menu"
          className="-ml-2 w-11 h-11 rounded-lg flex items-center justify-center text-ink hover:bg-surface"
        >
          <Menu size={20} />
        </button>
        <p className="font-semibold text-ink truncate">{current}</p>
        <span className="ml-auto"><Avatar name={name} size="sm" /></span>
      </header>
      {open && (
        <div className="lg:hidden fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close the menu" onClick={() => setOpen(false)} className="absolute inset-0 bg-ink/40" />
          <aside id="portal-menu" className="absolute inset-y-0 left-0 w-72 max-w-[85%] bg-canvas flex flex-col shadow-xl">
            <div className="px-5 h-14 flex items-center justify-between border-b border-line">
              {brand}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close the menu"
                className="-mr-2 w-11 h-11 rounded-lg flex items-center justify-center text-ink hover:bg-surface"
              >
                <X size={20} />
              </button>
            </div>
            {panel}
          </aside>
        </div>
      )}

      {/* Wide screens: a fixed column. */}
      <aside className="hidden lg:flex w-60 bg-canvas border-r border-line flex-col shrink-0 h-screen sticky top-0">
        <div className="px-5 h-16 flex items-center border-b border-line">{brand}</div>
        {panel}
      </aside>
    </>
  );
}
