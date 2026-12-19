# Community Ride pamphlets

Two A4 tri-folds to hand out in person, made from HTML and CSS so they can be edited and printed
again.

| File | For | Pages |
|---|---|---|
| [`drivers.pdf`](drivers.pdf) | Car, bakkie and minibus taxi drivers and vehicle owners | Outside, inside |
| [`delivery.pdf`](delivery.pdf) | Shops in a shopping centre, and scooter riders | Outside, inside |

Previews of every side are in [`preview/`](preview/).

**Status, as the pamphlets say it:** Community Ride is still being built. Nothing is deployed and
nobody uses it yet. The pamphlets ask people to join early; they never say live, launched or
download, and answer "Can I get the app now?" with "Not yet".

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
| `[WhatsApp number]`, `[Phone number]`, `[Website address]` | Both, back panel | The contact details for registering |
| `[QR code: link to …]` | Both, back panel | Where the QR code points (a WhatsApp link or a sign-up page), then put the code in its place |
| `[Company name, reg. no.]` | Both, back panel | Who runs Community Ride. It is also who holds the details people register with, under POPIA |
| `[R___ for one item]` | Delivery inside (Money) | The delivery fee for one item. It is set per shopping centre (`Complex.deliveryFee`) and no figure is decided. More items cost more at a falling rate; the discount steps beside it are decided (below) |
| `[to agree with each shop]` | Delivery inside (Money) | How a shop gets paid for its goods. The rider collects the cash; the repository records nothing about passing the shop its share |
| `[to decide]` | Delivery inside (Money) | What it costs a shop to join, if anything |

Already decided and printed: our fee is 30% of each completed trip and of each delivery fee
(the owner's decision, 15 December 2026; `PricingConfig.platformFeePercent`), and new work pauses
when an operator owes more than R500 (`OWED_LIMIT_RANDS`). The delivery fee grows with the items:
the fee for one item × items × (1 − discount), 40% off for two items, 5% more for each further item,
up to 60% (the owner's approval, 17 December 2026, backlog R4; the `itemDiscount…` settings on the
"Delivery" `PricingConfig` row). Change any of these and the pamphlets change with them
(`AGENTS.md`, "State").

## Wording to confirm

These are choices I made; change any of them in the HTML.

1. **The status line on both covers:** "Still being built · Join early".
2. **The headlines:** "Your vehicle. Your town. Our app." (drivers) and "Local shops. Local riders.
   Delivered." (delivery).
3. **"A ride app for townships and small towns, where the big apps don't come."** It follows
   `docs/PLAN.md`. It names no competitor.
4. **The back panels' invitation:** "We are still building Community Ride, and nobody is using it
   yet. We want to meet drivers now, before we start in your area." It is plain on purpose. Soften
   it only if it stays true.
5. **"What happens next":** contact us, we meet you and check your vehicle and documents, and we
   set up your account before we start in your area. That is a promise of a manual process.
   Nothing in the app does it. The same goes for "Can I get the app now? Not yet… we will contact
   you first": someone has to keep the list of people who asked, and call them.
6. **"We put your products and prices in for you. You don't type them in."** The portal has no product editor, so
   this is true only because we would do it by hand (products are rows in the database).
7. **"Riders… we look at your scooter."** The app needs an approved rider and an approved vehicle
   before it shows any delivery. It asks for no rider documents, so the pamphlet names none.
8. **Cash only.** The pamphlets say passengers and customers pay in cash. ADR 0002 also allows
   EFT to the operator. The booking screens offer cash only since PR #42.
9. **"Coming later: sending parcels to people."** It is planned (`docs/PLAN.md`, Lane 2, "Small
   extension") and not built. Remove the box if you would rather not mention it.
10. **"A person on our team reads every report."** True only while a person does: reports go to
    `/dashboard/reports` and nothing reads them automatically (ADR 0011).

## Every claim, and the file behind it

### Drivers

| Claim | Evidence |
|---|---|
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

The screenshots are real screens of the app, run locally on the fictional demo data (the light UI
of PR #42). `make.py` lists exactly how each image in `img/` was cut.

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

You need Windows (for the Bahnschrift and Segoe UI fonts), Google Chrome or Microsoft Edge, Node
22 or later, and Python with Pillow and PyMuPDF.

```powershell
cd marketing\pamphlets
python make.py
```

That prints both PDFs from the HTML and redraws `preview/`. To cut `img/` again from fresh
screenshots first:

```powershell
python make.py --screens "C:\path\to\ui-review"
```

`print.mjs` drives Chrome over its DevTools protocol, because Chrome's own `--print-to-pdf`
switch ignores the page size the CSS asks for and prints US Letter. It also refuses to print
when text runs past the bottom of a panel: panels clip what does not fit, so a long sentence would
otherwise vanish from the PDF without a word.

To edit in a browser, open `drivers.html` or `delivery.html`. Add `class="guides"` to `<body>` to
see the folds.

## Printing and folding

- **Paper:** A4, 120 to 170 g/m² for a firm fold. Print at **actual size (100%)**, never "fit to
  page".
- **Both sides, flip on the short edge.** Page 1 is the outside, page 2 the inside.
- **Fold:** with the inside facing you, fold the right-hand panel (the narrow one, 97 mm) in
  first, then fold the left-hand panel over it. The cover ends up on top.
- Nothing sits closer than 7 mm to the edge of the sheet, so an office printer prints it all. For
  a print shop that wants bleed, the coloured block on each cover would need extending to the edge.
- The headings embed as Type 3 outlines (Chrome does that with Windows' variable Bahnschrift).
  They print and search normally. If a print shop's preflight rejects Type 3 fonts, ask them to
  convert the text to outlines.

## Why it looks like this

Before designing, I looked at how established services present the same thing:

- [Uber's driver page](https://www.uber.com/za/en/drive/) and
  [requirements](https://www.uber.com/za/en/drive/requirements): one plain headline, three short
  reasons, then "sign up, check requirements, get a vehicle" as steps.
- [Bolt's driver page](https://bolt.eu/en-za/driver/): the same pattern ("Step 1, 2, 3", "how the
  driver app works": accept, pick up, drive), with the small print on earnings at the bottom.
- Mr D's partner sign-up, as [SME South Africa describes it](https://smesouthafrica.co.za/how-to-join-mr-delivery-south-africa):
  a short form, then a representative who loads the menu and prices. Our "we add your shop and
  products for you" is the same promise.

From those I kept the structure: a promise, reasons, numbered steps, requirements and the small
print. I left out the earnings claims, because nothing here has earned anything yet.

The look is the app's own (`constants/theme.ts`):
- **Colour:** white; ink `#141414` for headings and the one dominant shape; brand green `#0B6B4B`
  for state; warm grey `#F4F4F1` for surfaces.
- **Type:** Bahnschrift (a DIN, the lettering of road signs) for headings, and Segoe UI for text.
- **Steps:** drawn as a route of numbered stops, like the trip screens.
- **Left out on purpose:** gradients, shadows, emoji, stock photos and clip-art.
