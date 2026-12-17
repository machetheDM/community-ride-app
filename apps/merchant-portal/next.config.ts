import type { NextConfig } from "next";
import path from "node:path";

/**
 * The Content-Security-Policy is not set here. It needs a fresh nonce on every
 * request, so `src/proxy.ts` sets it (`src/lib/csp.ts`). Setting a second, looser
 * policy here as well would not loosen the nonce policy (a browser enforces
 * both), but it would leave two policies to keep in step.
 */

/**
 * The portal sent no security headers at all (threat model PA-6): it could be
 * framed to trick a merchant into clicking an order button, and nothing told the
 * browser to insist on HTTPS. Applied to every path, including the Server Action
 * POSTs, which are requests to the page's own URL.
 */
const securityHeaders = [
  // Two years, the preload list's minimum. Browsers ignore it over plain HTTP,
  // so `next start` on localhost is unaffected.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // frame-ancestors in the CSP is the modern control; this covers older browsers.
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
];

const nextConfig: NextConfig = {
  // The development badge sat over the sidebar's "Sign out everywhere" and showed in every
  // demo, since demos run `next dev`. Off: compile and runtime errors still surface.
  devIndicators: false,
  images: {
    remotePatterns: [{ protocol: "https", hostname: "**.supabase.co" }],
  },
  // The trace exporter and its auth client stay outside the bundle and resolve
  // credentials at runtime (src/instrumentation.ts loads them only when tracing
  // is on).
  serverExternalPackages: ["@prisma/client", "@opentelemetry/exporter-trace-otlp-proto", "google-auth-library"],
  // Standalone output for the Cloud Run image (apps/merchant-portal/Dockerfile):
  // a server with only the traced dependencies. Tracing starts at the monorepo
  // root, or the workspace packages this app imports as TypeScript are left out
  // and the image crashes on its first request (docs/cloud-run-deployment.md).
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, "../../"),
  experimental: {
    serverActions: {
      // Up from the 1 MB default for the event poster upload (2 MB poster plus the
      // form around it). Every action still checks the admin session itself, and
      // sanitizePoster refuses anything over 2 MB.
      bodySizeLimit: "3mb",
    },
  },
  // Says which framework served the page, and nothing a merchant needs.
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
