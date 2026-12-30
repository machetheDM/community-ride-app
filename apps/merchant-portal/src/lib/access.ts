/**
 * Who may open which portal page: the one table both the pages and the sidebar
 * read, so the menu can never offer a page the guard refuses, or the reverse.
 *
 * Every page used to check only that some session existed, and the sidebar showed
 * the Administration menu to everyone, so any merchant could read every user's
 * phone number, every driver's licence and every payment (threat model PA-4).
 *
 * - **admin** pages show platform-wide data (people, money, configuration): ADMIN only.
 * - **merchant** pages show one merchant's orders and stores, scoped to the merchant
 *   id loaded from the database: a MERCHANT, or an ADMIN who also runs a store.
 * - **any** is the overview, which shows an admin overview to an ADMIN without a
 *   store.
 *
 * Pure: no Next.js or React import, so the API's test suite checks it directly
 * (the portal has no test runner of its own).
 */

export type PortalRole = "MERCHANT" | "ADMIN";
export type PageAccess = "any" | "merchant" | "admin";

/** What an authorisation decision needs, and nothing a cookie could supply. */
export interface PortalPrincipal {
  role: PortalRole;
  /** From the database on every request; null for an ADMIN who runs no store. */
  merchantId: string | null;
}

export type NavIcon =
  | "overview"
  | "orders"
  | "store"
  | "products"
  | "photos"
  | "faces"
  | "analytics"
  | "owner"
  | "members"
  | "fees"
  | "stores"
  | "complexes"
  | "venues"
  | "events"
  | "operators"
  | "drivers"
  | "riders"
  | "users"
  | "reports"
  | "help"
  | "support"
  | "payments"
  | "settings"
  | "security"
  | "pharmacy"
  | "errands";

export interface PortalPage {
  href: string;
  label: string;
  icon: NavIcon;
  access: PageAccess;
}

export const PORTAL_PAGES: readonly PortalPage[] = [
  { href: "/dashboard", label: "Overview", icon: "overview", access: "any" },
  { href: "/dashboard/orders", label: "Orders", icon: "orders", access: "merchant" },
  { href: "/dashboard/store", label: "My Store", icon: "store", access: "merchant" },
  { href: "/dashboard/products", label: "Products", icon: "products", access: "merchant" },
  // The partner pharmacy's orders (R10, ADR 0017); the page refuses a store that is not one.
  { href: "/dashboard/pharmacy", label: "Pharmacy orders", icon: "pharmacy", access: "merchant" },
  { href: "/dashboard/owner", label: "Owner dashboard", icon: "owner", access: "admin" },
  { href: "/dashboard/members", label: "Members", icon: "members", access: "admin" },
  { href: "/dashboard/fees", label: "Fees and offer", icon: "fees", access: "admin" },
  { href: "/dashboard/errands", label: "Errands", icon: "errands", access: "admin" },
  { href: "/dashboard/analytics", label: "Analytics", icon: "analytics", access: "admin" },
  { href: "/dashboard/stores", label: "Stores", icon: "stores", access: "admin" },
  { href: "/dashboard/complexes", label: "Complexes", icon: "complexes", access: "admin" },
  { href: "/dashboard/venues", label: "Venues", icon: "venues", access: "admin" },
  { href: "/dashboard/events", label: "Events", icon: "events", access: "admin" },
  { href: "/dashboard/operators", label: "Operators", icon: "operators", access: "admin" },
  { href: "/dashboard/reports", label: "Reports", icon: "reports", access: "admin" },
  { href: "/dashboard/support", label: "Support inbox", icon: "support", access: "admin" },
  { href: "/dashboard/help", label: "Help articles", icon: "help", access: "admin" },
  { href: "/dashboard/photos", label: "Product photos", icon: "photos", access: "admin" },
  { href: "/dashboard/profile-photos", label: "Profile photos", icon: "faces", access: "admin" },
  { href: "/dashboard/drivers", label: "Drivers", icon: "drivers", access: "admin" },
  { href: "/dashboard/riders", label: "Riders", icon: "riders", access: "admin" },
  { href: "/dashboard/users", label: "Users", icon: "users", access: "admin" },
  { href: "/dashboard/payments", label: "Payments", icon: "payments", access: "admin" },
  { href: "/dashboard/settings", label: "Settings", icon: "settings", access: "admin" },
  { href: "/dashboard/security", label: "Sign-in security", icon: "security", access: "admin" },
];

/**
 * What the owner's console lets someone do (backlog R6, ADR 0015). Only the owner
 * signs in today, with the ADMIN role, and ADMIN holds every capability. Actions
 * check a capability rather than the role, so a smaller staff role (say, one that
 * records payments but cannot change fees) is one new row here, not a hunt
 * through every action. No such role exists: the owner answered "only me" (Q11).
 */
export const CAPABILITIES = [
  "members.register",
  "members.approve",
  "stores.register",
  "stores.approve",
  "stores.products",
  "stores.edit",
  "fees.record",
  "fees.configure",
  "fees.raise",
  "owner.dashboard",
  "errands.configure",
  "errands.close",
  "services.switch",
] as const;
export type Capability = (typeof CAPABILITIES)[number];

export const ROLE_CAPABILITIES: Record<PortalRole, readonly Capability[]> = {
  ADMIN: CAPABILITIES,
  MERCHANT: [],
};

export function can(principal: PortalPrincipal, capability: Capability): boolean {
  return ROLE_CAPABILITIES[principal.role]?.includes(capability) ?? false;
}

export function mayOpen(principal: PortalPrincipal, access: PageAccess): boolean {
  switch (access) {
    case "any":
      return principal.role === "ADMIN" || principal.merchantId !== null;
    case "merchant":
      return principal.merchantId !== null && (principal.role === "MERCHANT" || principal.role === "ADMIN");
    case "admin":
      return principal.role === "ADMIN";
  }
}

/**
 * The access a path needs, by its longest matching page prefix. A dashboard path
 * no page claims needs admin: a page added later without a row here is closed
 * until someone decides otherwise, rather than open to every merchant.
 */
export function accessForPath(pathname: string): PageAccess | null {
  if (pathname !== "/dashboard" && !pathname.startsWith("/dashboard/")) return null;
  let best: PortalPage | undefined;
  for (const page of PORTAL_PAGES) {
    const matches = pathname === page.href || pathname.startsWith(`${page.href}/`);
    if (matches && (!best || page.href.length > best.href.length)) best = page;
  }
  if (!best || (best.href === "/dashboard" && pathname !== "/dashboard")) return "admin";
  return best.access;
}

export interface NavSections {
  main: PortalPage[];
  admin: PortalPage[];
}

/** The links this principal may open, split the way the sidebar draws them. */
export function navFor(principal: PortalPrincipal): NavSections {
  const visible = PORTAL_PAGES.filter((page) => mayOpen(principal, page.access));
  return {
    main: visible.filter((page) => page.access !== "admin"),
    admin: visible.filter((page) => page.access === "admin"),
  };
}

/**
 * Statuses a merchant may set on their own order. Never DELIVERED or
 * OUT_FOR_DELIVERY: those belong to the rider and the customer's handover code,
 * and a store marking its own order delivered is how a dispute gets lost.
 */
export const MERCHANT_SETTABLE_ORDER_STATUSES = ["CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "CANCELLED"] as const;
export type MerchantSettableOrderStatus = (typeof MERCHANT_SETTABLE_ORDER_STATUSES)[number];

export function isMerchantSettableOrderStatus(value: unknown): value is MerchantSettableOrderStatus {
  return typeof value === "string" && (MERCHANT_SETTABLE_ORDER_STATUSES as readonly string[]).includes(value);
}
