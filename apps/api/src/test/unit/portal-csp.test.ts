import { describe, it, expect } from "@jest/globals";
import { NextRequest } from "next/server";
import { proxy, config } from "../../../../merchant-portal/src/proxy";
import nextConfig from "../../../../merchant-portal/next.config";

/**
 * The portal's nonce-based Content-Security-Policy (threat model PA-6), tested
 * from the API suite because the portal has no test runner. Before December 2026
 * the portal had no proxy and set `script-src 'self' 'unsafe-inline'` from
 * `next.config.ts`: this file then fails to import, and the last test fails on
 * the config.
 */

const page = (path = "/login") => new NextRequest(`http://localhost:3001${path}`);

function scriptSrc(policy: string | null): string {
  const directive = (policy ?? "").split(";").map((d) => d.trim()).find((d) => d.startsWith("script-src "));
  if (!directive) throw new Error(`no script-src in ${policy}`);
  return directive;
}

function nonceOf(policy: string | null): string {
  const match = scriptSrc(policy).match(/'nonce-([^']+)'/);
  if (!match) throw new Error(`no nonce in ${policy}`);
  return match[1];
}

describe("portal proxy: Content-Security-Policy", () => {
  it("allows scripts by nonce and strict-dynamic, never 'unsafe-inline'", () => {
    const policy = proxy(page()).headers.get("content-security-policy");

    expect(scriptSrc(policy)).toMatch(/'nonce-[A-Za-z0-9+/]{22}==' 'strict-dynamic'/);
    expect(scriptSrc(policy)).not.toContain("'unsafe-inline'");
    // Outside development there is no eval either.
    expect(scriptSrc(policy)).not.toContain("'unsafe-eval'");
  });

  it("uses a fresh nonce on every request", () => {
    const nonces = Array.from({ length: 50 }, () => nonceOf(proxy(page()).headers.get("content-security-policy")));

    expect(new Set(nonces).size).toBe(50);
  });

  it("hands Next the same nonce on the request, so the scripts it renders carry it", () => {
    const res = proxy(page("/dashboard"));
    const sent = nonceOf(res.headers.get("content-security-policy"));

    // NextResponse.next({ request: { headers } }) passes overridden request
    // headers to the renderer as x-middleware-request-*.
    expect(res.headers.get("x-middleware-request-x-nonce")).toBe(sent);
    expect(nonceOf(res.headers.get("x-middleware-request-content-security-policy"))).toBe(sent);
  });

  it("keeps every other directive the portal's policy had", () => {
    const policy = proxy(page()).headers.get("content-security-policy") ?? "";

    for (const directive of [
      "default-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self'",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ]) {
      expect(policy).toContain(directive);
    }
  });

  it("runs on pages and server actions, not on built assets", () => {
    const [{ source }] = config.matcher;
    const matches = (path: string) => new RegExp(`^${source}$`).test(path);

    expect(matches("/login")).toBe(true);
    expect(matches("/dashboard/orders")).toBe(true);
    expect(matches("/_next/static/chunks/main.js")).toBe(false);
  });

  it("is the only policy: next.config.ts no longer sends the 'unsafe-inline' one", async () => {
    const rules = (await nextConfig.headers?.()) ?? [];
    const keys = rules.flatMap((rule) => rule.headers.map((h) => h.key.toLowerCase()));

    expect(keys).toContain("x-frame-options");
    expect(keys).not.toContain("content-security-policy");
  });
});
