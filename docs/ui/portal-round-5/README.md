# Round 5: the store owner's portal (23 December 2026)

**Decision (the owner, 23 December 2026): direction A, "Green counter", as drawn, with the K logo.** The logo
is the one part marked as still open to change: `marketing/brand/kasi-move/portal/` keeps the former icon.

| Picture | What it shows |
|---|---|
| `desktop-before-after.webp` | All six pages at 1440 by 900, the same sample day in the old portal and the new |
| `tablet-before-after.webp`, `phone-before-after.webp` | Upright tablet (820) and phone (390) |
| `blends-before-after.webp` | The flat cards of the first version beside the blended ones the owner chose |
| `accept-before-after.webp` | Pressing Accept: the card used to jump, now it travels (filmed with the flat cards) |

## Five look rules that changed with the choice

Recorded in `AGENTS.md` ("The look") and held by `scripts/check-app-look.mjs`, which was shown to fail on
planted cases.

1. The deep green ground, with its one soft light, is used in the portal as well as the customer app.
2. That green top replaces the black panel on the overview. It is the one dark field a page may have.
3. Yellow may also mark how many orders are waiting: the counts in the menu, and nothing else.
4. Our 3D renders and the bold heading letters (Geist ExtraBold) are used in the portal.
5. The "no gradients" rule no longer holds for the portal's cards and panes. The owner, on seeing the first
   version: "avoid one color painting of the background color of cards, panes etc, make them stylish, blending and
   respecting the color theory principles and modernized look and feel of nowadays app". Shown two strengths, they
   chose **Richer** (`blends-before-after.webp`). The apps' own rule is unchanged.

## What was built

- **Shell.** Menu and page top are one green ground; the page is a light sheet on it. The menu is a route and
  the pages are its stops. A count of waiting orders is on every page and refreshes every 30 seconds.
- **Overview.** Today's sales against yesterday's by the same time, drawn as two running lines; what waits, longest
  first, with its buttons; best sellers, 14 days of goods sold, and the stores with their switches.
- **Orders.** The four stages as a route, each over its own column. A wait turns amber at more than twice the
  store's own usual time to ready, from five finished orders up. Before that nothing is called late.
- **My Store, Products, Pharmacy orders, Sign in** in the same language. Admin pages take the shell; their content is unchanged.
- **A picture for the business** (the owner's decision, later the same day).
  Overview and Orders show what the merchant sells: a kota, a grocery basket, a pharmacy bag, a fashion bag or a
  paint tin, and a parcel for several kinds. The kind comes from the pharmacy mark, then the same category words the
  customer app's home tiles use (`src/lib/business-kind.ts`, tested). On Orders the picture follows the store filter.
  The scooter stays only where it means delivery: over "With a rider", while an order is ready or on the road.
  Sign-in shows the goods with the scooter small behind them: your shop sells, we deliver.
- **Blended surfaces.** Seventeen named blends, tokens in `globals.css`: neighbouring greens (mint to teal) with a little
  warm sand to balance them, a fine edge and a green-tinted shadow. One or two cards lead a page (what waits, the
  pharmacy's conversation) and the rest are quiet. The check fails any other gradient, and any stop on which the text
  that sits there is under 4.5:1. Colour never stands alone: a wait also has its clock, a stage its name, a switch its word.
- **The install name** on a tablet is now "Kasi Move store" (it was "CR Dashboard").

Every figure is counted by the server (`src/lib/store-figures.ts`). None counts up on screen: that would show
numbers the server never sent.

## Motion, with no library

The portal uses free tools it already had: Tailwind CSS, Lucide's icons, and React 19.3's `<ViewTransition>` with
the browser's own view transitions. An animation library (Motion, GSAP) would add a download to every page for what
the browser now does itself.

- An accepted order travels to its next column, and the cards behind it close up. A rejected one shrinks away.
- The menu's green stop rides to the page you open, whose name is there at once.
- A count that changes pops, cards and photos lift under a mouse, and today's line draws itself once.
- `prefers-reduced-motion` stops all of it. A browser without view transitions shows the same change at once.

## How it was checked

In Chrome against a throwaway Postgres with sample orders: an ordinary day (4 stores), a busy one (214 orders, 64
on the go, a long store name) and a store with nothing yet, at 390, 768, 820, 1024, 1180, 1280, 1440 and 1920 px
(not every page at every width); all 21 admin pages at 390 and 1440.

- No sideways overflow, no control under 44 px on a touch screen (a tick box is 24 px), no console or CSP error.
- Accept, Start preparing, Ready for pickup, Reject and the store switch were pressed, and the rows read back. A
  press on an order that had already been cancelled was refused, with its message on the page.
- The production build was laid out as the Dockerfile does it and opened under the strict security policy.
- The keyboard's focus ring is seen on green (white) and on the sheet (ink).
- Text contrast is 4.5:1 or more by the WCAG 2.2 formula; the lowest on green is 5.8:1.

- After the pictures of what a business sells and the blends: the same checks again for every kind of business, and
  Accept pressed once more. The look check works out each blend's text contrast at every stop.

**Not checked:** a real tablet or phone, Safari or Firefox, a screen reader, and how smooth the motion is on a cheap tablet.

## The three directions

The owner found the dashboard plain beside the redesigned customer app. Three directions were drawn as
static mock-ups before any code: the Overview on a desktop (1440) and an upright tablet (820), and the
Orders board.

- `directions.html`: the page shown to the owner, with what each direction costs and which look rules it changes.
- `a-*`, `b-*`, `c-*`: A Green counter (recommended), B Bright tiles, C Night counter. `before.webp` is the Overview before this round.
- `src/`: the drawings' source. Every figure is added up from the sample orders in `src/data.mjs`, which stops the
  build if today's orders do not add up. Draw again: `node docs/ui/portal-round-5/src/build.mjs "<path to chrome.exe>" [a|b|c|a-board ...]`.

Dribbble was read on 23 December 2026 for principles only (searches: restaurant merchant dashboard, food
delivery dashboard, green logistics dashboard): one solid field for the main thing, very large figures with a
small drawing beside them, unequal tiles, one owned 3D object, and order stages drawn as a flow. No design, artwork or text was copied.

Contrast was computed with the WCAG 2.2 formula for the new pairs: all text 5.0:1 or more, chart columns 3.1:1 or more.
