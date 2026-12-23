# The look: review and changes, 17 December 2026

Round 2 (18 December 2026), from two video references, the tablet dashboard and the transport
apps' motion: `round-2-direction.md`.

What was wrong with the three surfaces after the demo-ready look of 15 December (PR #42), what
was changed, and what is left. Screens were captured in the browser previews against a local
database of demo data only.

| Picture | What it shows |
|---|---|
| `before-customer-app.webp`, `after-customer-app.webp` | Every customer screen, before and after |
| `before-driver-app.webp`, `after-driver-app.webp` | Driver (Sipho) and scooter rider (Thandi) |
| `before-portal.webp`, `after-portal.webp` | Merchant and admin pages at 1360 pixels |
| `before-portal-phone.webp`, `after-portal-phone.webp` | The portal at phone width (390) |
| `after-click-through.webp` | The ride flow and the store-delivery flow, clicked through end to end |
| `customer-app.webp`, `driver-app.webp`, `portal.webp` | The 15 December look, kept for history |
| `round2-before-portal-tablet.webp`, `round2-after-portal-tablet.webp` | Round 2 (18 December): the portal on a tablet, portrait (768) and landscape (1180) |
| `round2-before-apps.webp`, `round2-after-apps.webp` | Round 2, part two (19 December): 22 screens of both apps in the web preview |
| `round2-before-portal-overview.webp`, `round2-after-portal-overview.webp` | Round 2, part two: the admin overview's figure chips, at 768 and 1180 |
| `round2-before-feature-panel.webp`, `round2-after-feature-panel.webp` | The merchant overview's one dark feature panel (owner's decision, 19 December 2026), at 768 and 1180 |
| `round2-before-ride.webp`, `round2-after-ride.webp` | Round 2: the booking, ride and driver home screens (R1, R2), with a demo ride in progress |
| `round3-before-apps.webp`, `round3-after-apps.webp` | Round 3 (19 December): every app screen, layered and pictorial (map first, frosted panels, drawn vehicles) |
| `round3-before-portal.webp`, `round3-after-portal.webp` | Round 3: the portal's layered shell, drawn data and the orders board, at 768 and 1180 |
| `round4-desktop-before-after.webp` | Round 4 (22 December): the store owner's four screens on a desktop, 1440 by 900, before and after |
| `portal-round-5/desktop-before-after.webp`, `portal-round-5/tablet-before-after.webp`, `portal-round-5/phone-before-after.webp` | Round 5 (23 December): the store owner's portal, before and after, with the same sample day |
| `portal-round-5/accept-before-after.webp` | Round 5 motion: pressing Accept on the board, before and after |
| `round3-booking-motion.gif`, `round3-portal-motion.gif` | Round 3 motion: booking and a live ride; the portal overview and board |

## How the screens were checked

- Each screen at 390 by 844 (a common phone) in the Expo web previews, and the portal at 1360
  and 390 pixels wide.
- A scripted click-through, every step a click or a keystroke in the page: a customer books a
  Sedan, the driver accepts, arrives, starts and completes it, and the customer sees each change by
  itself; a customer orders from Mama's Kitchen, the merchant accepts, prepares and marks it ready
  in the portal, the rider takes it, collects it, and completes it with the customer's code.
  19 of 19 steps passed.
- `node scripts/rehearse-phone-flows.mjs`: 31 of 31.
- Contrast measured with the WCAG 2.2 formula against canvas, surface and sunken.

## Problems found, most valuable first

| # | Problem | Where | Fixed |
|---|---|---|---|
| 1 | The portal at phone or tablet width kept its 240-pixel sidebar, leaving about 150 pixels for the page: order cards were unreadable | Portal, every page | Yes: a top bar and a slide-over menu below 1024 pixels |
| 2 | In the browser, `Alert.alert` does nothing: sign out, cancel and every error message silently vanished in web demos | Both apps | Yes: `Alert` in `components/ui` uses the browser's own dialog on web |
| 3 | Blank screens with a lone spinner while loading; the Events tab said "No events are listed yet" until the list arrived | Customer store, order, ride, event; Events tab; both homes | Yes: skeletons shaped like the content, and empty states only after loading |
| 4 | Screens that showed what was not true: History rendered a hard-coded empty list ("No trips yet" after a trip), a Reorder button did nothing, the rider's profile said "Driver Partner", "You earned" on the fare | Driver app, customer orders | Yes: History reads the server's rides or deliveries; the rest removed or corrected |
| 5 | Booking hid ride types in a sideways scroll (Bicycle off screen), showed the fare three times, and offered a "choice" of one payment method | Customer booking | Yes: a vertical list with each quote, one sticky request button, cash stated once |
| 6 | Touch targets under 44 points: quantity buttons 28, add 32, back 36, "Go offline" and "See all" as small text links, portal order buttons about 32 | Both apps, portal | Yes: 44 points or more everywhere touched |
| 7 | Contrast: muted grey was 4.24:1 on the sunken surface and subtle grey 3.43:1 on white, both used for small text | Both apps | Yes: 5.07:1 and 4.51:1; `subtle` kept for icons and placeholders |
| 8 | 32 screen files wrote their own hex colours, with 8-digit alpha variants of the brand green | Both apps | Yes: every colour is a token, and `scripts/check-app-look.mjs` fails CI otherwise |
| 9 | A closed store and the minimum order were refused only after checkout | Customer store | Yes: said before checkout, and the basket button says how much more is needed |
| 10 | The rider's offline home was an empty screen under the button | Driver app | Yes: says why and what to do |
| 11 | Two main actions per screen: green "Accept ride" and green navigate buttons beside the ink one | Driver app | Yes: ink is the one next step; navigation is outlined |
| 12 | The Next.js development badge covered "Sign out everywhere" in every portal demo | Portal | Yes: `devIndicators: false` |
| 13 | No visible keyboard focus in the portal; no feedback while a page rendered on the server | Portal | Yes: a focus ring on every control, a loading skeleton |
| 14 | The admin overview showed totals but not what needed doing | Portal | Yes: "Waiting on you" with documents, reports, stores and draft events, each linked |
| 15 | Raw enum text ("READY FOR PICKUP", "PENDING"), role badges in many hues with Admin in red, and a wallet total for a wallet that does not exist | Portal | Yes: words, neutral role labels, wallet removed |

## What the shared pieces are

`apps/*/components/ui` (identical in both apps, like `constants/theme.ts`): `Button` (ink for the
one main action, outline, ghost, danger; a spinner and no second press while loading),
`IconButton`, `ScreenHeader`, `PageTitle`, `SectionHeader`, `Card`, `ListRow`, `Badge`,
`BottomBar`, `KeyValue`, `EmptyState`, `ErrorState`, `Skeleton`, `SkeletonList`, `Banner`,
`FadeIn`, `PulseDot`, `TextField`, `OptionRow`, `Sheet` and `Alert`. The operator app adds
`components/OperatorKit.tsx`: the online switch, job cards and the job in hand.

## Left to do

- Not seen on a phone: every change was checked in the browser previews only. Shadows, the
  pulsing dot and the bottom sheet need a look in Expo Go.
- The customer's trip detail, report, sign-in and code screens, and the operator's event trips,
  group trip, documents and earnings screens, took only the colour and contrast changes, not the
  new components.
- Most portal pages beyond Overview, Orders and Users (events, operators, venues, complexes,
  reports, payments) keep their layout; they gained the phone shell, focus ring and loading state.
- No icon or splash artwork: the store and event pictures are letters and posters.
- No dark theme.
- The browser click-through ran with Playwright from a scratch folder; it is not in CI.
