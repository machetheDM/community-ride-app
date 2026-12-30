"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronUp,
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
  UserRoundCheck,
  ShieldCheck,
} from "lucide-react";
import { signOut, signOutEverywhere } from "@/lib/actions";
import { AREA, BRAND } from "@/lib/brand";
import type { NavIcon, NavSections } from "@/lib/access";
import { KMark } from "@/components/brand/KMark";
import { Avatar } from "@/components/ui/Avatar";
import { CountBadge } from "@/components/ui/CountBadge";
import { HereDot } from "@/components/HereDot";
import { InstallButton, useInstallPrompt } from "@/components/InstallApp";

const icons: Record<NavIcon, React.ElementType> = {
  overview: LayoutDashboard,
  orders: ShoppingBag,
  store: Store,
  products: Package,
  photos: Images,
  faces: UserRoundCheck,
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
  security: ShieldCheck,
  pharmacy: Pill,
  errands: ShoppingBasket,
};

type NavLinkProps = { href: string; label: string; icon: NavIcon; active: boolean; waiting?: number };

/** The round stop a page's icon sits in: live green where you are (`here` in globals.css, and HereDot). */
const stop = (active: boolean) =>
  `relative shrink-0 rounded-full flex items-center justify-center transition-colors duration-200 ${
    active ? "here text-ink" : "bg-deep-stop text-on-deep group-hover:bg-deep-line group-hover:text-canvas"
  }`;

/** A stop in the sidebar and the menu sheet, on the line that joins them; `tight` where the list is long. */
function NavLink({ href, label, icon, active, waiting, tight }: NavLinkProps & { tight: boolean }) {
  const Icon = icons[icon];
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`press group relative flex items-center gap-3 pl-2 pr-3 rounded-pill text-[14.5px] ${tight ? "h-11" : "h-[52px]"} ${
        active ? "text-canvas font-bold" : "text-on-deep hover:text-canvas"
      }`}
    >
      <span data-stop className={`${stop(active)} ${tight ? "w-9 h-9 mx-1" : "w-11 h-11"}`}>
        <Icon size={tight ? 17 : 19} strokeWidth={active ? 2.25 : 1.75} aria-hidden />
      </span>
      {label}
      <CountBadge count={waiting} className="ml-auto" />
    </Link>
  );
}

/**
 * A stop on the tablet rail, with its name under it. A tablet has no hover, so a name in a
 * tooltip would never be seen; the label is always there, on the ground so the line passes behind.
 */
function RailLink({ href, label, icon, active, waiting }: NavLinkProps) {
  const Icon = icons[icon];
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`press group relative w-20 py-1.5 flex flex-col items-center gap-2 text-[11.5px] leading-tight text-center ${
        active ? "text-canvas font-bold" : "text-on-deep hover:text-canvas"
      }`}
    >
      <span data-stop className={`${stop(active)} w-12 h-12`}>
        <Icon size={20} strokeWidth={active ? 2.25 : 1.75} aria-hidden />
        <CountBadge count={waiting} className="absolute -top-1.5 -right-2.5" />
      </span>
      <span className="bg-deep px-1 py-0.5">{label}</span>
    </Link>
  );
}

/** The line the stops sit on: decoration, behind them. */
const RouteLine = ({ className }: { className: string }) => <span aria-hidden className={`absolute w-[3px] rounded-pill bg-deep-line ${className}`} />;

/**
 * Shows only the links the signed-in role may open (`navFor` in `lib/access.ts`).
 * Hiding a link is a courtesy, not a control: every page enforces its own access.
 *
 * The menu is a route on the green ground and the pages are its stops (round 5, the owner's
 * choice A, docs/ui/portal-round-5/README.md). Three shapes (docs/ui/round-2-direction.md):
 * - under `md` (a phone): a top bar, and the menu as a sheet that slides over the page;
 * - `md` to `xl` (a tablet either way round, 768 to 1279 px): a rail of labelled stops, with
 *   the account and sign-out in the same sheet, opened from the rail's menu button;
 * - `xl` and over: the full menu beside the page.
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
  const tight = nav.main.length + nav.admin.length > 8;
  const allWaiting = Object.values(waiting).reduce((sum, n) => sum + n, 0);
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
      className={`press relative w-11 h-11 rounded-pill flex items-center justify-center text-canvas hover:bg-deep-line ${extra}`}
    >
      <Menu size={20} aria-hidden />
    </button>
  );

  const links = (pages: NavSections["main"]) => (
    <div className={`route relative ${tight ? "space-y-0.5" : "space-y-1.5"}`}>
      {pages.length > 1 && <RouteLine className="left-[28.5px] inset-y-6" />}
      <HereDot at={pathname} />
      {pages.map(({ href, label, icon }) => (
        <NavLink key={href} href={href} label={label} icon={icon} active={isActive(href)} waiting={waiting[icon]} tight={tight} />
      ))}
    </div>
  );

  const rowClass = "press w-full flex items-center gap-3 px-3 h-11 rounded-pill text-sm text-on-deep hover:text-canvas hover:bg-deep-line";
  const signOutForms = (
    <div className="py-2">
      {canInstall && <InstallButton onInstall={install} />}
      <form action={signOut}>
        <button type="submit" className={rowClass}>
          <LogOut size={16} strokeWidth={1.75} aria-hidden />
          Sign out
        </button>
      </form>
      <form action={signOutEverywhere}>
        <button type="submit" title="Ends every portal session and signs this number out of the apps" className={rowClass}>
          <ShieldOff size={16} strokeWidth={1.75} aria-hidden />
          Sign out everywhere
        </button>
      </form>
    </div>
  );
  const person = (line: string) => (
    <>
      <Avatar name={name} size="md" className="bg-brand-soft text-brand-strong shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-canvas text-sm truncate">{name}</span>
        <span className="block text-xs text-on-deep-muted">{line}</span>
      </span>
    </>
  );

  /** `sheet`: the account is why a tablet opens it, so there it is already unfolded. */
  const panel = (sheet: boolean) => (
    <>
      <nav aria-label="Portal" className="flex-1 px-3 py-4 overflow-auto [scrollbar-width:thin] [scrollbar-color:var(--color-deep-line)_transparent]">
        {links(nav.main)}
        {nav.admin.length > 0 && (
          <div className="pt-5">
            <p className="px-3 pb-2 text-xs font-semibold text-on-deep-muted">Administration</p>
            {links(nav.admin)}
          </div>
        )}
      </nav>
      <div className="mx-4 mb-3 pt-3 border-t border-deep-line">
        {sheet ? (
          <>
            <div className="flex items-center gap-3 px-1 h-14">{person(roleLabel)}</div>
            {signOutForms}
          </>
        ) : (
          <details className="group/me flex flex-col">
            <summary className="press flex items-center gap-3 px-1 h-14 rounded-pill cursor-pointer list-none hover:bg-deep-line [&::-webkit-details-marker]:hidden">
              {person("Account and sign out")}
              <ChevronUp size={16} className="mr-2 text-on-deep-muted transition-transform group-open/me:rotate-180" aria-hidden />
            </summary>
            {signOutForms}
          </details>
        )}
      </div>
    </>
  );

  const brand = (
    <div className="flex items-center gap-2.5 min-w-0">
      <KMark size={42} />
      <div className="min-w-0">
        <p className="font-display font-extrabold text-canvas text-[20px] tracking-[-0.03em] leading-tight">{BRAND}</p>
        <p className="text-xs text-on-deep-muted truncate" title={`${product}, ${AREA}`}>{product}</p>
      </div>
    </div>
  );

  return (
    <div className="on-deep contents">
      {/* Phones: a top bar, and the navigation as a sheet over the page. */}
      <header className="md:hidden sticky top-0 z-30 h-14 bg-deep flex items-center gap-1.5 px-3">
        {menuButton("")}
        <KMark size={32} />
        <p className="font-display font-extrabold text-canvas text-[17px] tracking-[-0.03em]">{BRAND}</p>
        <span className="ml-auto flex items-center gap-3">
          <CountBadge count={allWaiting} />
          <Avatar name={name} size="sm" className="bg-brand-soft text-brand-strong" />
        </span>
      </header>

      {/* Phones and tablets: the menu sheet, with the account and sign-out. */}
      {open && (
        <div className="xl:hidden fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close the menu" onClick={() => setOpen(false)} className="scrim-enter absolute inset-0 bg-ink/50" />
          <aside id="portal-menu" className="sheet-enter absolute inset-y-0 left-0 w-80 max-w-[85%] bg-deep flex flex-col shadow-xl rounded-r-panel">
            <div className="px-5 pt-3 h-[72px] flex items-center justify-between">
              {brand}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close the menu"
                className="press -mr-2 w-11 h-11 rounded-pill flex items-center justify-center text-canvas hover:bg-deep-line"
              >
                <X size={20} aria-hidden />
              </button>
            </div>
            {panel(true)}
          </aside>
        </div>
      )}

      {/* Tablets, either way round: a rail of labelled stops. */}
      <aside className="hidden md:flex xl:hidden sticky top-0 h-screen w-[98px] shrink-0 bg-deep flex-col items-center py-4 gap-3">
        <KMark size={46} />
        {menuButton("")}
        <nav aria-label="Portal" className="flex-1 w-full overflow-y-auto overflow-x-hidden [scrollbar-width:none]">
          <div className="route relative flex flex-col items-center gap-2.5 py-2">
            <RouteLine className="left-1/2 -translate-x-1/2 inset-y-8" />
            <HereDot at={pathname} />
            {[...nav.main, ...nav.admin].map(({ href, label, icon }) => (
              <RailLink key={href} href={href} label={label} icon={icon} active={isActive(href)} waiting={waiting[icon]} />
            ))}
          </div>
        </nav>
        <button type="button" onClick={() => setOpen(true)} aria-label={`${name}: account and sign out`} className="press rounded-pill w-11 h-11 flex items-center justify-center">
          <Avatar name={name} size="md" className="bg-brand-soft text-brand-strong" />
        </button>
      </aside>

      {/* Wide screens: the full menu. */}
      <aside className="hidden xl:flex sticky top-0 h-screen w-[256px] shrink-0 bg-deep flex-col">
        <div className="px-5 pt-6 pb-3">{brand}</div>
        {panel(false)}
      </aside>
    </div>
  );
}
