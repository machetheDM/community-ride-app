# Kasi Move: names, icons and screens

The apps renamed to **Kasi Move** and **Kasi Move Driver** (the owner's decision, 19 December 2026),
with the area from `apps/*/constants/brand.ts`, and their launcher artwork. How to build and publish
them: `docs/store-release.md`.

| File | What it shows | How it was made |
|---|---|---|
| `launcher.png` | Both apps' adaptive icons under three launcher masks, the Android 13 themed icons, the full icon and both splash screens | `launcher.html`, a mock-up built from the committed PNGs, screenshotted with headless Chrome. Not a phone: no build has run |
| `customer-sign-in.png`, `customer-home.png` | The customer app's sign-in ("Kasi Move · Leeuwfontein & surrounds") and home ("Kasi Move") | The browser preview (`npx expo start --web`) at a 390 × 844 phone size, against a local API and a throwaway Postgres seeded with the demo, 19 December 2026, after UI round 3 |
| `new-look/after-shop.png`, `new-look/after-move.png`, `new-look/after-errands.png` | The new look: welcome, home, stores, a store, a product and checkout; the splash, booking, a ride and an order; a shopping list, the agent's question, the handover code, your errands and the pharmacy. `new-look/before.png` is the same sign-in, home, stores and store on `main` the same day | The browser preview, 22 December 2026, demo data on a throwaway Postgres |
| `new-look/with-3d.png` | The first 14 picture slots filled with our own 3D renders: welcome, both home banners and the tiles, booking. The boards above were taken before them | The same; the renders' source is `marketing/brand/kasi-move/3d/` |
| `new-look/with-3d-objects.png` | Six more 3D objects in place: the Stores rows, the empty Orders, Events and Your errands screens, and the cash line on an order | The same, 22 December 2026 |
| `new-look/pharmacy-and-place.webp` | Booking with a red cross on each end; the exact spot on the map; the phone's position with its accuracy; the store checkout; the pharmacist's answer (22 December 2026) | The same, on a private copy with TEST places; the map is the browser's stand-in |
| `pharmacist-desk.webp` | The portal's pharmacy page: who waits, the conversation and its reply box beside the next step | A local portal at 1280 × 900 |
| `new-look/objects-on-forms.webp` | The sealed bag and the basket on their shop fronts, the cash on booking and checkout, and the rider's delivery with the customer's note | The same browser previews, on a private copy with TEST places, 22 December 2026 |
| `driver-sign-in.png`, `driver-home.png` | The driver app's sign-in ("Kasi Move Driver · Leeuwfontein & surrounds") and home (a greeting and the vehicle; it never showed the brand) | The same |
| `driver-profile.png` | "what you owe Kasi Move" and the footer with the area | The same |

## The artwork

The customer app's mark is **the K route** (the owner's choice, 22 December 2026, from
`new-look/`): a K whose arm is a route that runs from a person to a home with its light on, on the deep
green ground (`#06281d`), in white, live green (`#3fd18f`) and one yellow door (`#f5c400`). Its SVGs are
written from the logo's own grid by `new-look/src/app-icons.mjs`, which also writes the wordmark's
outlines for the app.

The driver app wears the same K on live green (the owner's choice, 28 December 2026), its route starting at a
steering wheel, so the two icons tell apart at a glance on one home screen. The screenshots and the launcher
mock-up in this folder are older and show its former icon: the pamphlets' mark
(`marketing/pamphlets/delivery.html`) with a yellow wheel badge, kept in `driver/mark.svg` for the Play banners.

`driver-new-look.webp` is the driver app since that day, from the browser preview with demo data: a driver above, a
scooter rider and an Errand Agent below.

- Sources: `marketing/brand/kasi-move/{customer,driver,portal}/*.svg` and `notification.svg`.
- Render: `node scripts/make-app-icons.mjs` writes `apps/*/assets/images/*.png` and the Play listing
  icons in `marketing/brand/kasi-move/play/`.
- The adaptive-icon foreground keeps everything inside Android's 66 dp safe circle, so a circle,
  squircle or rounded-square launcher never cuts the K route, the pin or the badge (`launcher.png`, first phone).
- The status-bar notification icon is the pin alone: Android draws it white at 24 dp, where the dashed
  route would blur.

## Not yet seen

On a real launcher or phone: no build has run (`docs/store-release.md`). Long names: some launchers
cut "Kasi Move Driver" to "Kasi Move…", as the mock-up shows; the ground and the wheel are what tell the two apart there.
