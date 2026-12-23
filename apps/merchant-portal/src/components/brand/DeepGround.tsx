/**
 * The green ground's one soft light and its faint map grid (round 5, the owner's choice A, 23
 * December 2026): the same ground the customer app wears, and the only dark one of the portal's
 * blends, from `deep-light` to `deep`. It fills its nearest positioned parent. Decoration only.
 */
export function DeepGround() {
  return (
    <svg className="absolute inset-0 w-full h-full bg-deep" aria-hidden>
      <defs>
        <radialGradient id="soft-light" gradientUnits="userSpaceOnUse" cx="60%" cy="42%" r="56%">
          <stop offset="0" className="[stop-color:var(--color-deep-light)]" />
          <stop offset="1" className="[stop-color:var(--color-deep)]" />
        </radialGradient>
        <pattern id="map-grid" width="26" height="26" patternUnits="userSpaceOnUse">
          <circle cx="13" cy="13" r="1.2" className="fill-live" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#soft-light)" />
      <rect width="100%" height="100%" fill="url(#map-grid)" opacity="0.14" />
    </svg>
  );
}
