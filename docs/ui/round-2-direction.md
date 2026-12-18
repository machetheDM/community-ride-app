# UI round 2: direction (18 December 2026)

The owner asked for a second pass after the first phone demo, from two video references:

1. **The store dashboard on a tablet.** Grocery and parcel vendors with no laptop are told to run
   the merchant portal on a tablet. Reference: a studio-dashboard concept reel (56 seconds,
   watched frame by frame in the built-in browser, not downloaded).
2. **The transport apps.** The rider's booking flow and the driver app. Reference: a
   self-drive booking concept on Dribbble (19 seconds, watched the same way).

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
| Dark green "feature" panel | **proposed, not built** (P1 below) | would add a second dark surface |
| Multicolour gradient "ask AI" chip | **refused**: a gradient, and the booking flow has no assistant | no gradients |
| Vehicle photographs in the list | **refused**: we have no vehicle artwork we own; the list keeps icons | no copied artwork |

### Proposal for the owner (not built)

**P1. One dark feature panel per portal page.** The dashboard reel's strongest move is one dark
panel among white ones (a live timer, a highlighted item). Our rule reserves `ink` for the one main
action, so a dark panel would compete with the main button. The apps already have an ink surface
for live trips (`onInk`, `onInkMuted`, `live` in `theme.ts`), so the apps would not change. In the
portal it would mean adding `--color-on-ink-muted` and allowing one `bg-ink` panel for "what is
happening now" (for a store: the order being prepared). **Left to the owner**; until a yes, the
portal has no dark panels and the "Look" rule is unchanged.

No other rule needs to change, so AGENTS.md's "Look" convention gains only the new motion helpers
and the tablet layout, not a new rule.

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

## Order of work

1. **Shared layer (this round's first pull request).** Portal: tokens, motion and touch rules in
   `globals.css`; the shell (`dashboard/layout.tsx`, `Sidebar.tsx`: layout classes only, leaving
   the icon map and nav list that R3 and the support chat add to); `Card`, `StatCard`,
   `PageHeader`, `Badge`, `DataTable`, `EmptyState`. Apps: `theme.ts` motion tokens and
   `components/ui/Motion.tsx`, identical in both apps.
2. **Later, after R1 to R5 merge.** `ride/book.tsx` and `ride/[id].tsx` (customer), the driver home
   and ride screens (R1, R2, #55) take the booking reference's stacked cards and step motion; the
   portal overview (`dashboard/page.tsx`, edited by R3 and the support chat) takes figure chips;
   checkout, settings and orders after R4.

Screenshots: `round2-before-*.webp` and `round2-after-*.webp` beside this note.
