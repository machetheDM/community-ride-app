# Kasi Move pamphlets

Two A4 tri-folds to hand out in person, made from HTML and CSS so they can be edited and printed
again. Kasi Move is the product name of this repository's ride and delivery platform (working
name in the code: Community Ride), a Businesses BlackBox solution. The pamphlets name the first
area, Leeuwfontein & surrounds; a later township gets "Kasi Move · <township> & surrounds", with
the same app and logo.

| File | For | Pages |
|---|---|---|
| [`drivers.pdf`](drivers.pdf) | Car, bakkie and minibus taxi drivers and vehicle owners | Outside, inside |
| [`delivery.pdf`](delivery.pdf) | Shops in a shopping centre, and scooter riders | Outside, inside |

Previews of every side are in [`preview/`](preview/).

**Status, as the pamphlets say it:** Kasi Move is still being built. Nothing is deployed and
nobody uses it yet. The pamphlets ask people to join early; they never say live, launched or
download, and answer "Can I get the app now?" with "Not yet".

## Phone numbers stay out of this repository

The repository was public until 23 December 2026 and its history may be copied, so the contact numbers and the WhatsApp QR codes are placeholders here
(the owner's decision, 19 December 2026). The real ones live in `contacts.local.json` on the
owner's laptop, which git ignores:

```json
{ "phasha_phone": "+27 ...", "vathi_phone": "+27 ...", "dm_phone": "+27 ..." }
```

With that file present, `python make.py` also writes `print/drivers.pdf` and
`print/delivery.pdf` with the numbers filled in and a QR code that opens WhatsApp to each contact
(`pip install segno` first). `print/` is ignored too. Print those, never the committed PDFs.

## How the words are written

The readers are drivers at a rank, shop owners behind a counter and scooter riders, many of them
reading English as a second or third language. So the pamphlets:

- talk to the reader as "you" and about the team as "we", the way a person would say it face to face;
- use everyday words: "join early", not "register your interest"; "ask for more once", not
  "counter-offer"; "locks your document numbers away", not "encrypted"; the "shop portal" is
  explained the first time it appears;
- keep sentences short, about 15 words or fewer, and put one idea in each;
- answer the reader's own questions as headings: "How you get paid", "Can I get the app now?";
- never promise more than the code does. Every sentence still has its evidence below.

## Before you print: fill the orange boxes

Every orange, dashed box is a placeholder. None may go to print as it is.

| Placeholder | Where | What to decide |
|---|---|---|
| Phone numbers and QR codes | Both, back panel | Filled from `contacts.local.json` in `print/` (above) |
| `[offer end date]` | Both, money panel | When the launch offer ends; it matches the promotion's end date in the owner console |
| `[reg. no.]` | Both, back panel | Businesses BlackBox's company registration number. Businesses BlackBox also holds the details people register with, under POPIA |
| `[R___ for one item]` | Delivery, money panel | The delivery fee for one item, set per shopping centre (`Complex.deliveryFee`). The discount steps beside it are decided |
| `[to agree with each shop]` | Delivery, money panel | How a shop gets paid for its goods. The rider collects the cash; nothing records passing the shop its share |
| `[to decide]` | Delivery, money panel | What it costs a shop to join, if anything. The R300 joining fee is for drivers and riders |

Already decided and printed: our fee is 30% of each completed trip and of each delivery fee
(15 December 2026; `PricingConfig.platformFeePercent`); new work pauses when an operator owes more
than R500 (`OWED_LIMIT_RANDS`); the delivery fee grows with the items at a falling rate, 40% off
for two items, 5% more for each further item, up to 60% (17 December 2026, backlog R4); joining
R300 and R150 a month, with the launch offer (19 December 2026, backlog R6). Change any of these
and the pamphlets change with them (`AGENTS.md`, "State").

## Before you print: check the name

Check "Kasi Move" with CIPC (company and trade mark search), and whether the matching domain and
social media names are free.

## Wording to confirm

1. **The headlines:** "Your car. Your kasi. Your money." (drivers) and "Local shops. Local riders.
   Delivered." (delivery).
2. **"A ride app made for the kasi, run from the kasi."** It names no competitor.
3. **"Mr Vathi"**, without initials, and the Technical Lead's degree line as the owner wrote it:
   "MSc Cyber Security (Cloud Security Architect)".
4. **"What happens next"**: contact us, we meet you, we set you up before we start in your area. A
   manual process: someone keeps the list of people who asked, and calls them.
5. **"We put your products and prices in for you."** True because we would do it by hand.
6. **"Coming later: sending parcels to people."** Planned, not built. Remove it if you prefer.
7. **"A person on our team reads every report."** True only while a person does (ADR 0011).

## Every claim, and the file behind it

### Both

| Claim | Evidence |
|---|---|
| The name, Kasi Move, and the area line, "Leeuwfontein & surrounds" | The owner's decision, 19 December 2026. The code still uses the working name Kasi Move; screenshots that show it are cropped |
| Joining fee R300 once; admin fee R150 a month | The owner's answers to backlog Q9 and Q10, 19 December 2026. Recorded in the app by R6 (owner console), being built: until it merges, the app does not yet charge them |
| Launch offer: R150 to join, first 3 months without the admin fee, until an end date | The owner's decision, 19 December 2026; built as a promotion with start and end dates in R6. The end date is a placeholder |
| A Businesses BlackBox solution; who you will work with; the contact addresses | The owner's instructions, 19 December 2026 |

### Drivers

| Claim | Evidence |
|---|---|
| A passenger can book one ride for friends; each person pays the fare; the driver may give the group 30% off; the price shows when the driver accepts | Backlog R1, PR #55; `docs/adr/0014-group-rides-priced-per-person.md` |
| We own no vehicles; operators do | `AGENTS.md`, "What this is"; `docs/PLAN.md` §1 |
| Passengers pay the driver directly; we never hold the money | `docs/adr/0002-never-hold-customers-money.md`; `AGENTS.md` non-negotiable 2 |
| Cars, minivans and bakkies take rides; any vehicle with enough seats can take a group trip | `VehicleType` in `packages/db/prisma/schema.prisma`; the seat check in `apps/api/src/lib/group-trips.ts` |
| No requests until our team approves you and your vehicle | `isApproved` on the driver and the vehicle in `apps/api/src/app/api/rides/available/route.ts` and `apps/api/src/app/api/drivers/me/route.ts` |
| Four documents for event trips, each checked against the original | `REQUIRED_OPERATOR_DOCUMENTS` in `packages/db/src/trips.ts`; `reviewDocument` in `apps/merchant-portal/src/lib/operator-actions.ts`; `apps/driver-app/app/operator.tsx` |
| Document numbers kept encrypted, last four shown | `packages/db/src/crypto.ts`; `referenceLast4` in `apps/driver-app/app/operator.tsx` |
| Sign in with your cellphone number and a code | `packages/db/src/otp.ts`. No SMS provider exists yet, which is why the pamphlet says "before we start in your area" |
| Position shared only while online | `apps/api/src/app/api/drivers/me/route.ts` clears `currentLat` and `currentLng` when the driver goes offline |
| A request shows distance and trip length; name and address come after accepting | `apps/api/src/app/api/rides/available/route.ts`; threat model RD-7 |
| Navigate opens your maps app; "I've arrived" shows on the passenger's app | `openNavigation` in `apps/driver-app/app/ride/[id].tsx`; `DRIVER_ARRIVED` in `apps/customer-app/app/ride/[id].tsx` |
| The app sets the fare before the ride | `apps/api/src/app/api/rides/quote/route.ts`; `AGENTS.md` refusal "`POST /api/rides` never accepts a price from the client" |
| Passengers offer a price per seat, above a minimum the app sets | `priceRefusal` in `packages/db/src/trips.ts`; threat model PL-1 |
| Accept, or counter once; 30 minutes to answer | `counterRefusal` and `COUNTER_WINDOW_MINUTES` in `packages/db/src/trips.ts` |
| The first to accept gets the trip; never two drivers | `bookTrip` in `apps/api/src/lib/group-trips.ts`; threat model PL-2, tested in `group-trips.int.test.ts` |
| Passengers board with a 4-digit code | `newCheckInCode` in `packages/db/src/trips.ts`; "Board a passenger" in `apps/driver-app/app/group-trip/[id].tsx` |
| Our fee is recorded as owed; pay by EFT or cash; the app shows what you owe | `FEE_DUE` and `FEE_PAID` in ADR 0002; `recordPayment` in `apps/merchant-portal/src/lib/operator-actions.ts`; `apps/driver-app/app/operator.tsx` |
| New work pauses above a limit | `owedRefusal` and `OWED_LIMIT_RANDS` in `packages/db/src/trips.ts` |
| No one can look up a list of drivers or where they are | `apps/api/src/app/api/drivers/route.ts` (admins only); threat model RD-6 |
| Passengers see the plate only from two hours before an event trip | `PLATE_WINDOW_HOURS` in `packages/db/src/reports.ts`; threat model PL-4 |
| Report a passenger; our team reads it; the passenger is not told who | `apps/driver-app/app/report.tsx`; `docs/adr/0011-trip-reports.md` |
| A report alone never pauses an account | ADR 0011; `AGENTS.md` refusal on `pauseRefusal` |
| A button to call 10111 | `apps/driver-app/app/report.tsx` |

### Delivery

| Claim | Evidence |
|---|---|
| The shop portal works on a tablet and can be added to its home screen | PR #58: the portal's web app manifest and its "Install this dashboard" menu item |
| The customer picks a shop, fills a cart and checks out | `apps/customer-app/app/store/[id].tsx` |
| Orders appear in the portal, which updates by itself | `apps/merchant-portal/src/app/dashboard/orders/page.tsx`; `AutoRefresh.tsx` |
| Accept, Reject, Start preparing, Mark ready for pickup | `apps/merchant-portal/src/components/OrderActions.tsx` |
| Once the shop accepts, riders nearby can see the delivery | `DISPATCHABLE_ORDER_STATUSES` in `apps/api/src/lib/delivery.ts`; `packages/db/src/dispatch.ts` |
| Once the shop accepts, the customer can't cancel in the app | `apps/api/src/app/api/orders/[id]/status/route.ts` (the customer may cancel only while pending) |
| The customer's app shows each step | Progress in `apps/customer-app/app/order/[id].tsx` |
| A rider can't collect before the shop marks the order ready | `apps/api/src/app/api/deliveries/[id]/status/route.ts` ("This order is not ready for pickup") |
| Close the shop to new orders with one switch | `toggleStoreOpen` in `apps/merchant-portal/src/lib/actions.ts` |
| Shops of any kind | `StoreCategory` in `packages/db/prisma/schema.prisma` |
| The rider sees the shop, distance and area; name and address after taking it | `apps/api/src/app/api/deliveries/available/route.ts`; threat model DL-3 |
| No delivered without the customer's 4-digit code; five wrong tries lock it | `checkHandover` in `apps/api/src/app/api/deliveries/[id]/status/route.ts`; `apps/api/src/lib/delivery.ts`; threat model DL-1 |
| Can't deliver? Say why, and our team follows up | `FAILED` with a reason in `apps/driver-app/app/delivery/[id].tsx` |
| The customer pays the rider in cash | "Collect in cash" in `apps/driver-app/app/delivery/[id].tsx`; ADR 0002 |
| Each extra item costs less: 40% off for two items, up to 60% off from six | `itemDeliveryFee` in `apps/api/src/lib/delivery.ts`; the steps on the "Delivery" `PricingConfig` row |
| Our fee is a share of the delivery fee, owed by the rider | The `FEE_DUE` row in `apps/api/src/app/api/deliveries/[id]/status/route.ts` |
| The phone number only while the delivery is under way | Threat model DL-3 |
| Customers see the rider only between the shop and the door; no history kept | Threat model DL-5; `apps/api/src/app/api/riders/me/route.ts` |
| One delivery at a time | `apps/api/src/app/api/deliveries/[id]/accept/route.ts`; threat model DL-4 |
| Our team approves every rider and scooter | `isApproved` on the rider and the vehicle in `apps/api/src/app/api/deliveries/available/route.ts` |
| Parcels between people: planned, not built | `docs/PLAN.md`, Lane 2, "Small extension"; no route or screen exists |

## The screenshots

The screenshots are real screens of the app, run locally on the fictional demo data (the light UI of PR #42). `make.py` lists exactly how each image in `img/` was cut.

- **Every rand amount is covered** with a plain grey pill, because no fare or delivery price is
  set. A printed amount would read as a promise. Each pamphlet says amounts are hidden. The one
  exception is "Paid work pauses above R500.00" on the fees card: that limit is decided and the
  page beside it prints it.
- **No screen shows a phone number.** The demo numbers fall in real South African mobile ranges,
  so the sign-in, profile and "driver accepted" screens are never used. `make.py` refuses them.
- **Names and places are made up:** "Sipho Driver", "Lerato", "Thandi", "Mama's Kitchen", "Demo
  Junction Shopping Centre", and places marked "TEST … (development stand-in)". The fine print
  says so.
- The browser preview draws a grey "map shows here" panel in place of the map. Every crop leaves it
  out.

## Rebuilding

You need Google Chrome or Microsoft Edge, Node 22 or later, and Python with Pillow and PyMuPDF
(and segno for the print copies). The fonts are in `fonts/` (Geist and Geist Mono, SIL Open Font
License), so the layout is the same on any machine.

```powershell
cd marketing\pamphlets
python make.py
```

That prints both PDFs from the HTML, redraws `preview/` and, with `contacts.local.json`, writes
`print/`. To cut `img/` again from fresh screenshots first:

```powershell
python make.py --screens "C:\path\to\ui-review"
```

`print.mjs` drives Chrome over its DevTools protocol, because Chrome's own `--print-to-pdf`
switch ignores the page size the CSS asks for. It refuses to print when text runs past the bottom
of a panel, which would otherwise vanish from the PDF without a word.

To edit in a browser, open `drivers.html` or `delivery.html`. Add `class="guides"` to `<body>` to
see the folds.

## Printing and folding

- **Paper:** A4, 120 to 170 g/m² for a firm fold. Print at **actual size (100%)**, never "fit to
  page".
- **Both sides, flip on the short edge.** Page 1 is the outside, page 2 the inside.
- **Fold:** with the inside facing you, fold the right-hand panel (the narrow one, 97 mm) in
  first, then fold the left-hand panel over it. The cover ends up on top.
- No text sits closer than 7 mm to the edge of the sheet, so an office printer prints it all.
- The dark panels run to the edge of the sheet. An office printer leaves a thin white margin
  there; for clean edges, ask a print shop for 3 mm bleed (extend the dark panels by 3 mm).

## Why it looks like this

The design follows the Businesses BlackBox family, after the Parlour Suite pamphlet: charcoal and
warm paper panels, phones with real depth, a yellow accent, Geist type, a "who you will work
with" panel and a contact card with a QR code. Kasi Move adds its own:

- **Colour:** charcoal `#111417`, the app's brand green `#0B6B4B` (and `#3FD18F` where it must
  read on charcoal), road-marking yellow `#F5C400`, warm paper `#F6F4EE`.
- **The road:** a dashed yellow centre line on the covers and in the section labels, and every set
  of steps drawn as the app's route, dots joined by a dashed line.
- **The mark:** a green dot, a dashed route and a white pin, in a rounded square.
- **Money as figures:** the launch offer as a dark card and each fee as a large number, so the
  costs are read at a glance; the per-item delivery price as bars.

The structure is the one established services use (a promise, reasons, numbered steps,
requirements, small print), from Uber's and Bolt's driver pages and Mr D's partner sign-up. There
are no earnings claims, because nothing here has earned anything yet.
