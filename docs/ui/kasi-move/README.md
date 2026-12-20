# Kasi Move: names, icons and screens

The apps renamed to **Kasi Move** and **Kasi Move Driver** (the owner's decision, 19 December 2026),
with the area from `apps/*/constants/brand.ts`, and their launcher artwork. How to build and publish
them: `docs/store-release.md`.

| File | What it shows | How it was made |
|---|---|---|
| `launcher.png` | Both apps' adaptive icons under three launcher masks, the Android 13 themed icons, the full icon and both splash screens | `launcher.html`, a mock-up built from the committed PNGs, screenshotted with headless Chrome. Not a phone: no build has run |
| `customer-sign-in.png`, `customer-home.png` | The customer app's sign-in ("Kasi Move · Leeuwfontein & surrounds") and home ("Kasi Move") | The browser preview (`npx expo start --web`) at a 390 × 844 phone size, against a local API and a throwaway Postgres seeded with the demo, 19 December 2026, after UI round 3 |
| `driver-sign-in.png`, `driver-home.png` | The driver app's sign-in ("Kasi Move Driver · Leeuwfontein & surrounds") and home (a greeting and the vehicle; it never showed the brand) | The same |
| `driver-profile.png` | "what you owe Kasi Move" and the footer with the area | The same |

## The artwork

The mark is the pamphlets' (`marketing/pamphlets/delivery.html`): a charcoal square (`#1c2128`), a
green start dot (`#3fd18f`), a dashed yellow route (`#f5c400`) and a white map pin. The driver app adds
a yellow badge with a steering wheel at the end of the route, so the two icons tell apart at a glance
on one home screen, in colour and in the themed (one-colour) version.

- Sources: `marketing/brand/kasi-move/{customer,driver}/*.svg` and `notification.svg`.
- Render: `node scripts/make-app-icons.mjs` writes `apps/*/assets/images/*.png` and the Play listing
  icons in `marketing/brand/kasi-move/play/`.
- The adaptive-icon foreground keeps everything inside Android's 66 dp safe circle, so a circle,
  squircle or rounded-square launcher never cuts the pin or the badge (`launcher.png`, first phone).
- The status-bar notification icon is the pin alone: Android draws it white at 24 dp, where the dashed
  route would blur.

## Not yet seen

On a real launcher or phone: no build has run (`docs/store-release.md`). Long names: some launchers
cut "Kasi Move Driver" to "Kasi Move…", as the mock-up shows; the badge is what tells the two apart there.
