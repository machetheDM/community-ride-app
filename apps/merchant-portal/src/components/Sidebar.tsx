"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Pill,
  ShoppingBasket,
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
  Gauge,
  IdCard,
  ReceiptText,
} from "lucide-react";
import { signOut, signOutEverywhere } from "@/lib/actions";
import { AREA, BRAND } from "@/lib/brand";
import type { NavIcon, NavSections } from "@/lib/access";
import { Avatar } from "@/components/ui/Avatar";
import { InstallButton, useInstallPrompt } from "@/components/InstallApp";

const icons: Record<NavIcon, React.ElementType> = {
  overview: LayoutDashboard,
  orders: ShoppingBag,
  store: Store,
  products: Package,
  photos: Images,
  analytics: BarChart3,
  owner: Gauge,
  members: IdCard,
  fees: ReceiptText,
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
  pharmacy: Pill,
  errands: ShoppingBasket,
};

type NavLinkProps = { href: string; label: string; icon: NavIcon; active: boolean; waiting?: number };

/** How many wait behind a link: a number on amber, and in words for a screen reader. */
function Waiting({ count, className = "" }: { count?: number; className?: string }) {
  if (!count) return null;
  return (
    <span className={`min-w-5 h-5 px-1.5 rounded-pill bg-warn text-on-ink text-[11px] leading-5 font-semibold text-center tabular-nums ${className}`}>
      {count}
      <span className="sr-only"> waiting for you</span>
    </span>
  );
}

/** A row in the sidebar and the menu sheet: 44 px high, the current page marked in brand green. */
function NavLink({ href, label, icon, active, waiting }: NavLinkProps) {
  const Icon = icons[icon];
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`press flex items-center gap-3 px-3 h-11 rounded-xl text-sm ${
        active ? "bg-brand-soft text-brand-strong font-semibold" : "text-muted hover:text-ink hover:bg-surface"
      }`}
    >
      <Icon size={18} strokeWidth={active ? 2.25 : 1.75} aria-hidden />
      {label}
      <Waiting count={waiting} className="ml-auto" />
    </Link>
  );
}

/**
 * A button on the tablet rail: an icon in a circle with its name under it. A tablet has no
 * hover, so a name in a tooltip would never be seen; the label is always there.
 */
function RailLink({ href, label, icon, active, waiting }: NavLinkProps) {
  const Icon = icons[icon];
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`press group w-16 min-h-14 py-1.5 flex flex-col items-center justify-center gap-1 rounded-2xl text-[11px] leading-tight text-center ${
        active ? "text-brand-strong font-semibold" : "text-muted hover:text-ink"
      }`}
    >
      <span
        className={`relative w-10 h-8 rounded-pill flex items-center justify-center transition-colors duration-200 ${
          active ? "bg-brand-soft" : "group-hover:bg-surface"
        }`}
      >
        <Icon size={19} strokeWidth={active ? 2.25 : 1.75} aria-hidden />
        <Waiting count={waiting} className="absolute -top-1.5 -right-1.5" />
      </span>
      {label}
    </Link>
  );
}

/**
 * Shows only the links the signed-in role may open (`navFor` in `lib/access.ts`).
 * Hiding a link is a courtesy, not a control: every page enforces its own access.
 *
 * Three shapes (docs/ui/round-2-direction.md):
 * - under `md` (a phone): a top bar, and the menu as a sheet that slides over the page;
 * - `md` to `xl` (a tablet either way round, 768 to 1279 px): a rail of labelled icons, with
 *   the account and sign-out in the same sheet, opened from the rail's menu button;
 * - `xl` and over: the full sidebar, as a floating panel.
 * The sheet closes when a link is followed, on Escape, or on a tap outside it.
 */
export function Sidebar({ name, roleLabel, nav, waiting = {} }: {
  name: string;
  roleLabel: string;
  nav: NavSections;
  /** Work waiting behind a link, by its icon's name. */
  waiting?: Partial<Record<NavIcon, number>>;
}) {
  const pathname = usePathname();
  // Open "at" a path: following a link changes the path, which closes the menu with no effect.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const setOpen = (value: boolean) => setOpenAt(value ? pathname : null);
  const isActive = (href: string) => pathname === href || (href !== "/dashboard" && pathname.startsWith(href));
  const product = roleLabel === "Administrator" ? "Admin console" : "Merchant portal";
  const current = [...nav.main, ...nav.admin].find(({ href }) => isActive(href))?.label ?? product;
  const { canInstall, install } = useInstallPrompt();

  // Escape closes the menu.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenAt(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const menuButton = (extra: string) => (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label="Open the menu"
      aria-expanded={open}
      aria-controls="portal-menu"
      className={`press w-11 h-11 rounded-pill flex items-center justify-center text-ink hover:bg-surface ${extra}`}
    >
      <Menu size={20} aria-hidden />
    </button>
  );

  const panel = (
    <>
      <nav aria-label="Portal" className="flex-1 p-3 space-y-1 overflow-auto">
        {nav.main.map(({ href, label, icon }) => (
          <NavLink key={href} href={href} label={label} icon={icon} active={isActive(href)} waiting={waiting[icon]} />
        ))}

        {nav.admin.length > 0 && (
          <div className="pt-4">
            <p className="px-3 pb-2 text-[11px] font-semibold text-muted uppercase tracking-wider">Administration</p>
            <div className="space-y-1">
              {nav.admin.map(({ href, label, icon }) => (
                <NavLink key={href} href={href} label={label} icon={icon} active={isActive(href)} waiting={waiting[icon]} />
              ))}
            </div>
          </div>
        )}
      </nav>

      <div className="p-3 border-t border-line">
        {canInstall && <InstallButton onInstall={install} />}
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
            className="press w-full flex items-center gap-3 px-3 h-11 rounded-xl text-sm text-muted hover:text-ink hover:bg-surface"
          >
            <LogOut size={16} strokeWidth={1.75} aria-hidden />
            Sign out
          </button>
        </form>
        <form action={signOutEverywhere}>
          <button
            type="submit"
            title="Ends every portal session and signs this number out of the apps"
            className="press w-full flex items-center gap-3 px-3 h-11 rounded-xl text-sm text-muted hover:text-danger hover:bg-danger-soft"
          >
            <ShieldOff size={16} strokeWidth={1.75} aria-hidden />
            Sign out everywhere
          </button>
        </form>
      </div>
    </>
  );

  const brand = (
    <div className="flex items-center gap-3 min-w-0">
      {/* eslint-disable-next-line @next/next/no-img-element -- our own small, already-sized icon */}
      <img src="/icons/icon-192.png" alt="" width={36} height={36} className="w-9 h-9 rounded-xl shrink-0" />
      <div className="min-w-0">
        <p className="font-bold text-ink text-[15px] tracking-tight leading-tight">{BRAND}</p>
        <p className="text-[11px] text-muted truncate" title={`${product}, ${AREA}`}>{product}</p>
      </div>
    </div>
  );

  return (
    <>
      {/* Phones: a top bar, and the navigation as a sheet over the page. */}
      <header className="md:hidden sticky top-0 z-30 h-14 bg-canvas/95 backdrop-blur border-b border-line flex items-center gap-3 px-4">
        {menuButton("-ml-2")}
        <p className="font-semibold text-ink truncate">{current}</p>
        <span className="ml-auto"><Avatar name={name} size="sm" /></span>
      </header>

      {/* Phones and tablets: the menu sheet, with the account and sign-out. */}
      {open && (
        <div className="xl:hidden fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close the menu" onClick={() => setOpen(false)} className="scrim-enter absolute inset-0 bg-ink/40" />
          <aside id="portal-menu" className="sheet-enter absolute inset-y-0 left-0 w-80 max-w-[85%] bg-canvas flex flex-col shadow-xl rounded-r-panel">
            <div className="px-5 h-16 flex items-center justify-between border-b border-line">
              {brand}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close the menu"
                className="press -mr-2 w-11 h-11 rounded-pill flex items-center justify-center text-ink hover:bg-surface"
              >
                <X size={20} aria-hidden />
              </button>
            </div>
            {panel}
          </aside>
        </div>
      )}

      {/* Tablets, either way round: a floating rail of labelled icons. */}
      <div className="hidden md:block xl:hidden sticky top-0 h-screen shrink-0 p-3 pr-0">
        <aside className="h-full w-[88px] rounded-panel bg-canvas border border-line shadow-[0_1px_2px_rgba(20,20,20,0.04)] flex flex-col items-center py-3 gap-2">
          {menuButton("")}
          <nav aria-label="Portal" className="flex-1 w-full overflow-y-auto overflow-x-hidden [scrollbar-width:thin] flex flex-col items-center gap-1 py-1">
            {[...nav.main, ...nav.admin].map(({ href, label, icon }) => (
              <RailLink key={href} href={href} label={label} icon={icon} active={isActive(href)} waiting={waiting[icon]} />
            ))}
          </nav>
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label={`${name}: account and sign out`}
            className="press rounded-pill"
          >
            <Avatar name={name} size="sm" />
          </button>
        </aside>
      </div>

      {/* Wide screens: the full sidebar, floating. */}
      <div className="hidden xl:block sticky top-0 h-screen shrink-0 p-3 pr-0">
        <aside className="h-full w-60 rounded-panel bg-canvas border border-line shadow-[0_1px_2px_rgba(20,20,20,0.04)] flex flex-col overflow-hidden">
          <div className="px-5 h-16 flex items-center border-b border-line">{brand}</div>
          {panel}
        </aside>
      </div>
    </>
  );
}
