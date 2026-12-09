import { NextResponse, type NextRequest } from "next/server";
import { contentSecurityPolicy, newNonce } from "./lib/csp";

/**
 * Runs before every portal page (Next 16 renamed Middleware to Proxy). Its one
 * job is the nonce-based Content-Security-Policy (`lib/csp.ts`, threat model
 * PA-6): a fresh nonce per request, put on the request so Next stamps it on the
 * scripts it renders, and on the response so the browser enforces it.
 *
 * It decides nothing about who may see a page; every page and server action
 * checks the session itself (`lib/access.ts`). The other security headers stay in
 * `next.config.ts`, which applies them to every path, static files included.
 *
 * A nonce only exists at request time, so every page must render dynamically: the
 * root layout calls `connection()` (`app/layout.tsx`).
 */
export function proxy(request: NextRequest) {
  const nonce = newNonce();
  const policy = contentSecurityPolicy(nonce, process.env.NODE_ENV === "development");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", policy);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  matcher: [
    // Every path except built assets and the image optimiser, which are not
    // documents and carry no script to protect. Router prefetches are skipped as
    // the guide recommends: they fetch an RSC payload, never a document, and the
    // page they lead to gets its own nonce when it is opened.
    {
      source: "/((?!_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
