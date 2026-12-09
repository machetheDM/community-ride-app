/**
 * The portal's Content-Security-Policy, built per request around a nonce
 * (`src/proxy.ts`; Next 16's CSP guide, node_modules/next/dist/docs/01-app/
 * 02-guides/content-security-policy.md, "Adding a nonce with Proxy").
 *
 * `script-src` allows only scripts carrying this request's nonce, and whatever
 * those scripts load (`'strict-dynamic'`). Next reads the nonce from the
 * request's CSP header and puts it on its own framework scripts and the inline
 * RSC payload, so the page hydrates without `'unsafe-inline'` (threat model
 * PA-6). An injected `<script>` has no nonce and does not run. `'self'` stays
 * for browsers too old to know `'strict-dynamic'`; browsers that know it ignore
 * `'self'`. `'unsafe-eval'` is added in development only, where React uses eval
 * to rebuild server error stacks.
 *
 * Every other directive is the policy the portal had before (`next.config.ts`
 * until December 2026). `style-src` still allows inline styles: Tailwind and
 * React's `style` props need them, and a style cannot run script.
 * `img-src` allows any HTTPS host because avatars come from arbitrary hosts
 * (`components/ui/Avatar.tsx`).
 */
export function contentSecurityPolicy(nonce: string, isDev: boolean): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/**
 * 128 random bits, base64. A nonce only works if an attacker cannot guess the
 * next one, so it comes from the platform's CSPRNG and is never reused.
 */
export function newNonce(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64");
}
