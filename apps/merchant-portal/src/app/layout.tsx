import type { Metadata } from "next";
import { connection } from "next/server";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Community Ride — Merchant", template: "%s | Merchant Portal" },
  description: "Manage your store, products, and orders on Community Ride",
};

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
      <body className="min-h-screen bg-[#0f172a] text-slate-100 antialiased">{children}</body>
    </html>
  );
}
