# UI round 2: direction (18 December 2026)

The owner asked for a second pass after the first phone demo, from two video references:

1. **The store dashboard on a tablet.** Grocery and parcel vendors with no laptop are told to run
   the merchant portal on a tablet. Reference: a studio-dashboard concept reel (56 seconds,
   watched frame by frame in the built-in browser, not downloaded).
2. **The transport apps.** Reference: a self-drive booking concept on Dribbble (19 seconds,
   watched the same way). The owner confirmed on 19 December that its design and motion cover
   **the whole customer app and the whole driver app**, not only the ride-booking screens.
3. **Installing.** Store owners should be able to have the dashboard "installed" on their tablet
   (the owner's word, 19 December). See "Installing" below.

We take the *style* only: proportions, rhythm, motion. No artwork, icons, text, names or code
from either video is copied, and neither product is named in the apps.

This note was written before any code. Where it says "shared layer" it means what this round's
first pull request changes; "later" means screens that open pull requests are editing (R1 to R5),
restyled only after those merge.

## What the references do

**Dashboard reel.** A light grey canvas with large, soft-cornered panels (about 20 to 24 px),
generous gaps, and a page title set very large in a pill-shaped bar at the top. Navigation is a
narrow floating rail of round icon buttons on the left; the active one is a filled circle. Each
page opens with a short summary line and two or three figure chips (an icon in a circle, a number,
a two-word label). Motion: on a page change the old page fades out and the panels of the new one
rise and fade in one after another, left to right, in well under half a second; figures count to
their value and progress rings fill. Accents are one dark green; one panel per page is a dark
"feature" panel.

**Booking concept.** Monochrome light greys, one dark pill-ended button at the bottom for the next
step, and stacked cards: "from" and "to" with a pin icon each, a time row with an arrow between
departure and arrival, a small map preview card, then a list of vehicles with one row highlighted.
Motion: each step slides up from below while the previous one blurs and fades; the map pans to the
route and the route line draws; at the end a "ride on the way" card slides up over a full-screen
map and stays there with the trip summary under it.

## How it maps onto our look rules

AGENTS.md ("The look") says: one palette from `constants/theme.ts` and the portal's `@theme`
tokens; `ink` is the one main action on a screen; brand green marks state; warm greys are surfaces;
no gradients or emoji. Both references fit inside those rules almost entirely:

| Reference trait | Our version | Rule touched |
|---|---|---|
| Light grey canvas, white panels | `surface` canvas, `canvas` panels (already ours) | none |
| Dark pill button for the next step | `ink` primary `Button`, once per screen (already ours) | none |
| One accent green for state, rings, active nav | `brand` / `brand-soft` | none |
| Large soft corners | new `radius-panel` (20 px) in the portal; apps already have `radius.xl` 24 | none (new token) |
| Very large page title | portal page titles 28 px on a tablet, 32 px from `xl` | none (type scale) |
| Floating icon rail | the portal's tablet rail (below) | none |
| Frosted top bar | `bg-canvas/95` with `backdrop-blur` (already ours) | none: translucency, not a gradient |
| Staggered rise on page change, sheet slides | CSS keyframes (portal), `Animated` helpers (apps) | none (new motion tokens) |
| Counting figures, filling rings | **not done**: a number that changes on screen reads as "live" when our figures are a snapshot at page load; the portal's `AutoRefresh` already reloads them | none |
| Dark green "feature" panel | one `ink` panel per portal page, **approved 19 December 2026** (P1 below) | the look rule now allows it |
| Multicolour gradient "ask AI" chip | **refused**: a gradient, and the booking flow has no assistant | no gradients |
| Vehicle photographs in the list | **refused**: we have no vehicle artwork we own; the list keeps icons | no copied artwork |

### P1: approved by the owner on 19 December 2026

**Replaced on 23 December 2026.** The owner chose round 5's direction A, whose green page top takes the
dark panel's place (`portal-round-5/README.md`). `FeaturePanel` is gone, and the check now holds the green top
to one per page. What follows is kept as the record of the earlier decision.

**P1. One dark feature panel per portal page.** The dashboard reel's strongest move is one dark
panel among white ones (a live timer, a highlighted item). Our rule reserves `ink` for the one main
action, so a dark panel would compete with the main button. The apps already have an ink surface
for live trips (`onInk`, `onInkMuted`, `live` in `theme.ts`), so the apps would not change. In the
portal it would mean adding `--color-on-ink-muted` and allowing one `bg-ink` panel for "what is
happening now" (for a store: the order being prepared).

**Decision (19 December 2026, the owner):** yes, with three conditions: at most one dark panel per
portal page, made from the existing `ink` token, with no gradient, and text that meets WCAG AA.

- **Component:** `components/ui/FeaturePanel.tsx`.
- **Colours:** plain `bg-ink`. The title is `on-ink`, 18.4:1. Secondary text uses the new `--color-on-ink-muted` (`#c9c8c2`, the apps' `onInkMuted`), 11.0:1. Both were measured on 19 December 2026 with the WCAG 2.2 formula. The dot is `--color-live`, decoration only. Its one button is white, so the panel's action is the page's main action and no second `ink` button competes with it.
- **Where:** the merchant overview, when orders are waiting. It shows how many orders are waiting, the one that has waited longest, and "Open orders". It replaces the green "orders need your attention" banner, so the page gains no extra block.
- **Check:** `scripts/check-app-look.mjs` (CI's lint job) fails a portal file that renders `<FeaturePanel` twice. It also fails any gradient in the apps or the portal. Both checks were shown to fail on a planted case.

Screenshots: `round2-before-feature-panel.webp` and `round2-after-feature-panel.webp`. The live dot's pulse stops under `prefers-reduced-motion`, by the global rule in `globals.css`.

AGENTS.md's "Look" convention records the rule. The apps are unchanged: they already had an ink surface for live trips.

## Layout: the portal on a tablet

Vendors hold the tablet either way round, so the portal is designed for **768 to 1280 px wide**
(iPad mini 744 to 768 portrait, common Android tablets 800 portrait and 1280 landscape, iPad 1024
to 1180 landscape).

| Width | Tailwind | Navigation | Content |
|---|---|---|---|
| under 768 | (none) | top bar and slide-over menu (round 1) | one column, 16 px gutters |
| 768 to 1279 | `md` to `xl` | **rail**: 88 px column of icon-and-label buttons, each at least 56 px high, the active one a filled `ink` circle; the account and sign-out live in the slide-over sheet opened from the avatar at the rail's foot | 24 px gutters, two-column grids |
| 1280 and over | `xl` | the full 240 px sidebar, now a floating rounded panel inset from the edges | 32 px gutters, up to four columns |

Why a rail with labels rather than the reference's icons alone: a tablet has no hover, so an
icon's name cannot appear in a tooltip, and the admin has fifteen destinations whose icons are not
self-explanatory. The rail scrolls in landscape when all fifteen are shown (an admin), never for a
merchant (four).

**Touch.** On a coarse pointer (a finger), every button, select and text field in the portal is at
least 44 px high and every button 44 px wide (CSS `@media (pointer: coarse)`), whatever size the
page gave it; check boxes get a 24 px box. On a mouse nothing changes size.

## Installing on a tablet

The portal is a web app, so it is installed from the browser, not from an app store.

- `apps/merchant-portal/src/app/manifest.ts` (served as `/manifest.webmanifest`, linked by Next on
  every page): name "Kasi Move store dashboard", short name "CR Dashboard", `display:
  standalone`, `start_url` and `id` `/dashboard`, any orientation, `theme_color` `--color-canvas`
  (matches the portal's top bar), `background_color` `--color-surface`.
- Icons: the Kasi Move mark on charcoal (round 4; a "CR" lettermark before), 192 and 512 px, a
  maskable 512 with the mark in the safe middle, and a 180 px `apple-icon.png` for iPads. Drawn by
  `scripts/make-app-icons.mjs` from the apps' own SVGs.
- **Android Chrome:** once the manifest is read, Chrome offers "Install app" (older versions: "Add
  to home screen") in its menu. When Chrome also hands the page its install offer
  (`beforeinstallprompt`), the menu sheet and the wide sidebar show **"Install this dashboard"**
  (`components/InstallApp.tsx`); Chrome then shows its own confirmation. Where no offer comes
  (Safari, Firefox, already installed) the button is not shown and the browser's menu still works.
  On an iPad: Share, then "Add to Home Screen".
- **No service worker.** Current Chrome offers to install without one (Next 16's own guide,
  `node_modules/next/dist/docs/01-app/02-guides/progressive-web-apps.md`: install prompts work
  without offline support), and one that
  cached pages would keep a signed-in store's orders on the device after sign-out. Every page still
  comes from the server per request; offline, the installed app shows the browser's offline page.
  Adding a worker later needs its own decision (what it may cache, and never a signed-in page).
- **CSP unchanged.** The manifest is a JSON document and the icons are images from `'self'`; the
  button is part of the portal's bundle, so it runs under the request's nonce. No inline script,
  no `'unsafe-inline'`, no new source in `src/lib/csp.ts`.

Checked on 19 December 2026 in a local portal (127.0.0.1:3701, demo data): the manifest and icons
are served, the page links the manifest and theme colour, and the console shows no CSP violation.
**Not yet checked:** Chrome's own installability report (the headless check hung) and an install on
a real Android tablet; the owner's first tablet test should do both.

## Type

Unchanged faces (system UI). In the portal: page titles 28 px (32 px from `xl`), semibold, tight
tracking, with the subtitle under them at 15 px; panel headings 15 px semibold; figures 30 px. In
the apps the existing `type` scale stays: the booking reference's sizes match `title`, `heading`
and `body` already.

## Colour

No new colour. New tokens are for shape and motion only: `--radius-panel` (20 px), `--radius-pill`,
`--ease-out`, `--duration-fast|base|slow` in the portal; `motion.ease`, `motion.stagger`,
`motion.spring` and `shadow.float` in the apps. The contrast measurements of round 1 still hold,
because no foreground or background colour changed.

## Motion

Short and quiet: feedback 120 ms, content arriving 200 to 320 ms, one curve (`cubic-bezier(0.2, 0,
0, 1)`, fast out, gentle in). Nothing loops except loading skeletons and the live dot. Nothing
moves more than 12 px except sheets, which come in from the edge they belong to.

**Reduce motion is honoured everywhere.** In the portal every animation and transition collapses to
0.01 ms under `prefers-reduced-motion: reduce` (the rule from round 1, kept). In the apps a new
`useReduceMotion()` hook reads the system setting (`AccessibilityInfo`, which follows
`prefers-reduced-motion` in the web preview) and listens for changes; every shared animation
(`FadeIn`, `Rise`, `SlideUp`, `StepSwap`, `PressScale`, `Skeleton`, `PulseDot`, `Sheet`) shows its
final state at once when it is on. Round 1's helpers did not check it; this round fixes that.

| Where | What moves | How |
|---|---|---|
| Portal, page change | the page's blocks rise 8 px and fade in, 40 ms apart, first six only | CSS keyframes on `main` children |
| Portal, rail and sidebar | the active marker cross-fades; a press scales to 0.97 | CSS transitions |
| Portal, menu sheet | slides in from the left over a fading scrim | CSS keyframes |
| Apps, a booking step | the new step's cards rise in order (`Rise` with an index); the old step fades (`StepSwap`) | `Animated`, native driver |
| Apps, the live-trip card | slides up from below over the map (`SlideUp`) | `Animated.spring` |
| Apps, cards and rows | scale to 0.98 while pressed (`PressScale`) | `Animated.spring` |
| Apps, sheets | slide up; fade only under reduce motion | `Modal` |

The app rows of this table apply to every screen of both apps, not only booking.

## Order of work

1. **Shared layer (this round's first pull request).** Portal: tokens, motion and touch rules in
   `globals.css`; the shell (`dashboard/layout.tsx`, `Sidebar.tsx`: layout classes only, leaving
   the icon map and nav list that R3 and the support chat add to); `Card`, `StatCard`,
   `PageHeader`, `Badge`, `DataTable`, `EmptyState`. Apps: `theme.ts` motion tokens and
   `components/ui/Motion.tsx`, identical in both apps.
2. **Later, after R1 to R5 merge.** The booking reference's stacked cards, dark pill action and
   step motion go across **every screen of both apps**: first `ride/book.tsx` and `ride/[id].tsx`
   (customer) and the driver home and ride screens (R1, R2, #55); the customer home (R5, #53); the
   store and its photos (R3, #54); checkout and the order and delivery screens (R4, #56); then the
   screens no open pull request touches (events, group trips, history, profile, sign-in, the
   operator's documents and earnings). Most of it arrives through the shared components (`Button`,
   `Card`, `ListRow`, `Sheet`) and the motion helpers, so each screen's own change is small. The
   portal overview (`dashboard/page.tsx`, edited by R3 and the support chat) takes figure chips
   after those merge.

Screenshots: `round2-before-*.webp` and `round2-after-*.webp` beside this note.

## Progress (19 December 2026)

- **Shared layer:** merged in #58.
- **Part two (this branch):** every screen of both apps that #55 does not edit.
  - **Shared components:** pill-ended `Button`. A `raised` tone for `Card`. `RouteCard`: from and to on a rail, with optional times and a header. `ListGroup`: rows in one white card. `ScreenHeader` takes the page's colour. `BottomBar` has rounded top corners. Tab bars are lifted by a shadow instead of a rule.
  - **Screens:** move to the grey page with white raised cards, and their blocks rise in order.
  - **Route cards:** the order, the delivery, the event trip, the group trip and the operator's job cards are built around one.
  - **Slide up:** codes and live jobs.
  - **Admin overview:** the platform totals become figure chips (`components/ui/FigureChip.tsx`). The figures an admin acts on stay cards.
  - **Before and after:** `round2-before-apps.webp`, `round2-after-apps.webp`, `round2-before-portal-overview.webp`, `round2-after-portal-overview.webp`. All 22 screens were captured from the same demo data.
- **Found in the captures and fixed:**
  - The report screens' answer options were grey on the grey page.
  - The group trip's Board button ran off its card. It did before round 2 too.
  - The tablet rail scrolled sideways once #54 and #57 added three destinations. The rail buttons are now 64 px wide.
- **iOS shadows:** iOS drops the shadow of a view that clips its children. `RouteCard` and `ListGroup` therefore use two views. The order screen's map, which must clip, keeps a hairline edge instead of a shadow.
- **Ride screens (prepared 19 December, on top of #55):**
  - **Booking:** the from-and-to card is white and raised, and stays unclipped so the address suggestions hang over it. The group and cash cards are raised, and the vehicle list rises in again once real prices arrive (`StepSwap`).
  - **Both ride screens:** the live status slides up on `ink`, the trip is a `RouteCard` with the pickup note, and blocks rise in order.
  - **Driver home:** only the grey page; it is built from `OperatorKit`.
  - **Driver's call button:** grey, so the bottom bar's `ink` button stays the one main action.
  - **Fixes found in the captures:** the "Your ride" headers sit on the grey page, `RouteCard` shows addresses on two lines, and the empty state's icon disc uses `sunken`.
  - **Before and after:** `round2-before-ride.webp` and `round2-after-ride.webp`.
- **Not checked yet:** any of this on a phone. Every capture is the Expo web preview.

## Round 3: layered and pictorial (19 December 2026)

The owner said round 2 still read as flat white cards on grey, where both references are layered
and pictorial. Round 3 reworks both apps and the portal against a list the coordinating session
drew from the videos (tessel at 1.5, 12 and 28 s; the booking concept at 2, 7, 12.5 and 16 s).
Screenshots: `round3-before-apps.webp`, `round3-after-apps.webp`, `round3-before-portal.webp`,
`round3-after-portal.webp`. Motion: `round3-booking-motion.gif`, `round3-portal-motion.gif`.

### Blur and translucency are now part of the look

The rules never forbade them; round 3 makes them deliberate:

- **Frosted panel.** `FrostPanel` (`components/ui/Frost.tsx`) is the map blurred behind translucent white (`color.frost`, 88%) with a brighter hairline as its bevel (`color.frostEdge`).
- **Contrast, worst case.** Measured on 19 December 2026 for 88% white over an `ink` map feature, with no blur: muted text 4.72:1, ink 14:1. `subtle` is not used for text on it.
- **Why `expo-blur`.** It was not a dependency before. It is Expo's own module, versioned with the SDK (`~58.0.7`, installed with `npx expo install`). In a browser it uses CSS `backdrop-filter`.
- **No colour gradient.** Still none, and `check-app-look.mjs` fails one.

### Apps

- **Map first.**
  - Booking, both ride screens and the rider's delivery are the map, full screen.
  - The route, the trip and the ride choice float over it as frosted panels, and the header is transparent.
  - Where no live map is shown (before a pickup is chosen, after a trip, and in the browser), `MapCanvas` draws an abstract town of our own. The browser's map stand-in draws the same town, labels itself a stand-in, and now throws in a production bundle like the other stand-in.
  - One exception keeps R2 working: with a GPS pickup the draggable map stays in the page, because a scroll view over a background map would take the drag.
- **Pictures.**
  - `VehicleArt` draws our own top-down sedan, minivan, bakkie, minibus, scooter and bicycle in greys with a soft shadow. We own no vehicle photographs, and nothing is traced from the reference.
  - They lead the sign-in screens, the home tiles and the ride choice. The ride choice shows the chosen vehicle large, and it slides in when the choice changes.
- **One red pin.** The destination pin is the new `color.pin`. It has the same value as `danger` but is named apart, so `danger` keeps meaning a problem. It is never text.
- **Type.**
  - The intro headline uses `type.hero`: large, uppercase and tight.
  - Small uppercase captions (`type.caps`) sit under the addresses ("YOUR LOCATION", "YOUR DESTINATION").
  - The route card's time band carries only figures the server sends: the routed distance and minutes.
- **Motion.** Everything below honours reduce motion.
  - `FocusIn`: a step comes into focus from behind a blur that fades away, and `StepSwap` uses it. The vehicle list comes into focus again when real prices arrive.
  - `SlideIn`: the chosen vehicle slides into place.
  - `Sheet`: springs up.
  - Cards still rise in order (`Rise`), and live cards slide up.

### Portal

- **Scope.** The shell and the merchant pages only: another session is changing the admin pages, so they take the shared shell (sheet and capsule) and nothing else.
- **Layered shell.** The page is one rounded sheet (28 px, a large soft shadow) on a pale ground (`sunken`). The page name sits in a floating frosted capsule in very large light type (36 to 60 px). The tablet rail still floats at the left.
- **Data drawn, not typed.** On the merchant overview:
  - a ring for today's orders that are delivered (part and whole are the same orders);
  - a ring for stores open;
  - lollipop bars for orders per hour today (06:00 to 21:00, South African time);
  - pill chips for new, preparing, ready and with a rider.

  Every figure is a server count or a ratio of two. "Accepted on time" was left out: the server records no promised time, so any threshold would be invented.
- **Hero.** The one dark panel (P1) is now the overview's hero. It carries an approved product photo of what the oldest waiting order holds, or of any of the merchant's products, served by `/product-photo/[id]` to that merchant only. With nothing waiting, it says "All caught up".
- **Orders as a board.**
  - Columns are New, Preparing, Ready and With rider, each with a count and a total.
  - Cards show a progress bar, the time placed and how long ago. Accept, Reject and the next-step buttons are unchanged.
  - Two columns on a tablet held upright, four from 1024 px.

### Fixed after the first review (19 December 2026, at 768 px)

- **The Orders board faded every 8 seconds.** Its `AutoRefresh` could mount the page's blocks again, which replayed the rise-in, the ring and the bars. `components/PageSettle.tsx` now marks `<html data-settled>` once the entrance motion is over and clears the mark only on a navigation, and the entrance classes apply only while unsettled. A 22-second screencast of the board at 768 px showed its contrast steady across two refreshes.
- **The hero photo box was empty in portrait.** The image now loads eagerly (`loading="eager"`, as Next 16's image docs advise for a hero). The first capture had also caught the photo route still compiling in development.
- **Ring captions wrapped one word per line.** The rings and the hour bars sit side by side only from 1024 px; on a tablet held upright each takes the full width.

### Left out, and why

- **Floating pill tab bar at the bottom.** The tablet already has a floating rail, so a second navigation would repeat it. A dark dock would also be a second dark surface on every page, beside the one feature panel the owner allowed. That would need its own decision.
- **Animated route drawing on the map.** The live map is Google's on a phone, and the browser preview has none to draw on.

### Checked

- Before and after: 26 app screens and 3 portal pages at both tablet orientations, from the same local demo data. Today's orders were made by `scripts/rehearse-phone-flows.mjs` against the local API.
- The GIFs were recorded from the browser previews with Chrome's screencast.

**Not checked:** any of this on a phone or a tablet, or the blur's cost on a low-end Android phone.

## Round 4: the store owner's desktop (22 December 2026)

The owner asked for a better-looking vendor dashboard on a desktop. Rounds 2 and 3 were drawn for a
tablet, and a desktop only stretched them. Seen at 1440 by 900 with 160 sample orders: about a third
of the screen was the page's name, the overview took two screens in one column and nothing on it could
be acted on, Products was 8,546 px tall with one product per row, and My Store had never been redrawn.

### What changed

- **Shell.** From `xl` the page's name is one line instead of the capsule, and the content may be
  1,560 px wide. The sidebar carries the Kasi Move mark and name. Tablets and phones keep round 3's
  capsule.
- **Overview.** Four figures, then the dark panel beside a **work queue**: the longest-waiting orders
  with their Accept, Start and Ready buttons. Then goods sold per day for 14 days beside the best
  sellers with their photos, and orders by hour beside the store switches.
- **Orders.** The longest wait comes first, and the wait is the figure on each card. A filter shows one
  store. Finished orders are a table.
- **Products.** A photo grid. Managing photos folds away under each product.
- **My Store.** Each store has its own approved photos, today's figures and its switch.

### Figures, and what they mean

- **Goods sold** is the goods on delivered orders, on the day they were delivered. The old figure
  included the delivery fee, which is the rider's.
- **Today** starts at midnight in South Africa. It used the server's midnight, which on Cloud Run (UTC)
  is 02:00 here (`src/lib/store-figures.ts`, tested).
- **By this time yesterday** compares like with like: yesterday up to the same time of day.
- **Order to ready** is the middle value of placed-to-ready over 14 days. It is a measurement, not a
  target: the server records no promised time, so nothing is called late.
- Waiting orders are read apart from finished ones. One list of 50 held both, so a busy day could push a
  waiting order off the board.

### Charts

One component, `ColumnChart`: one brand green, a zero baseline, three quiet grid lines, the highest
column labelled, every column's figure on hover or keyboard focus, and the same figures in a table for a
screen reader. It replaces the lollipop bars and the rings.

### How it was checked

In Chrome at 1440, 768 and 390 px against a throwaway database with sample orders: no sideways overflow
and no small controls. Accept and a store's switch were clicked and their rows read back. The store filter
was given another merchant's store id: it showed the signed-in merchant's own stores and nothing else.
Pictures: `round4-desktop-before-after.webp`. Not yet seen on a real tablet.
