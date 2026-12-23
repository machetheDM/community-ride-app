import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import localFont from "next/font/local";
import "./globals.css";

/**
 * The heading letters, the customer app's (round 5): one weight, 25 KB, served by the portal
 * itself, so the CSP's `font-src 'self'` holds and no outside host sees a visit. SIL Open Font
 * License; `src/fonts/README.md`.
 */
const geist = localFont({ src: "../fonts/Geist-ExtraBold.ttf", weight: "800", variable: "--font-geist", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Kasi Move store dashboard", template: "%s | Merchant Portal" },
  description: "Manage your store, products, and orders on Kasi Move",
  // The manifest (app/manifest.ts) is linked by Next itself; this names the installed app on iOS.
  appleWebApp: { capable: true, title: "Kasi Move store", statusBarStyle: "default" },
};

/** The browser and an installed app colour their bar to match the portal's green top (--color-deep). */
export const viewport: Viewport = { themeColor: "#06281d" };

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
    <html lang="en" className={geist.variable} suppressHydrationWarning>
      <body className="min-h-screen text-ink antialiased">{children}</body>
    </html>
  );
}
