import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Community Ride — Merchant", template: "%s | Merchant Portal" },
  description: "Manage your store, products, and orders on Community Ride",
  // The manifest (app/manifest.ts) is linked by Next itself; this names the installed app on iOS.
  appleWebApp: { capable: true, title: "CR Dashboard", statusBarStyle: "default" },
};

/** The browser and an installed app colour their bar to match the portal's top bar (--color-canvas). */
export const viewport: Viewport = { themeColor: "#ffffff" };

/**
 * `connection()` makes every page render per request. The CSP's nonce
 * (`src/proxy.ts`) is new on each request, and a page prerendered at build time
 * would carry scripts with no nonce, which the policy blocks: the page would
 * show but never hydrate. Nearly every page read the session cookie and rendered
 * per request already; this adds the root redirect and the not-found page.
 */
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await connection();
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-surface text-ink antialiased">{children}</body>
    </html>
  );
}
