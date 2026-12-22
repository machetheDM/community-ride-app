# The owner's requests after the first phone demo (17 December 2026)

The owner tried the customer app and the delivery flow on an Android phone (Expo Go over the
phone's own hotspot) and asked for the changes below. They are written here so that no session
forgets one. Each item keeps the owner's words, then how we read them, then the questions that are
still the owner's to answer.

A **proposed default** is used until the owner answers. It is a setting, never a constant buried
in code.

**Status:** each item's state is in this table. Update it as each piece lands.

| # | Area | Request | State |
|---|---|---|---|
| R1 | Rides | Travelling with others: choose how many people, charge per person, a 30% group discount | WIRED: `fareForPassengers` and `amountDue` in `apps/api/src/lib/fare.ts`, the driver's choice on accept, ADR 0014; not yet seen on a phone |
| R2 | Rides | "Use my current location" for the pickup | WIRED: `POST /api/maps/reverse-geocode`, the pickup row, note and draggable pin in `apps/customer-app/app/ride/book.tsx`; the pin drag only on a phone, not yet seen on one |
| R3 | Shops | A photo gallery for each food item | BUILT (18 December 2026): upload, order and remove in the portal, an admin review queue, the gallery in the customer app. Local disk in development; the Cloud Storage bucket is CONFIGURED, never applied. Not yet seen on a phone |
| R4 | Shops | The delivery fee grows with the number of items, with a discount that grows too | BUILT (18 December 2026): `itemDeliveryFee` in `apps/api/src/lib/delivery.ts`, steps on the "Delivery" `PricingConfig` row (migration `9c_delivery_fee_by_items`), the checkout quote. Not yet seen on a phone |
| R5 | Customer app | Machine learning from each customer's history: a "did you forget to order?" reminder, recommendations, what is popular now | BUILT as rules, labelled so (`docs/ai/customer-intelligence-plan.md`): reminder, Popular now, You might like, usual weekday ride, marketing consent. Models wait for their thresholds; the reminder's schedule is PLANNED |
| R6 | Owner | The owner's own web app: register drivers and riders, a joining fee, a small administration fee, a dashboard with analytics | BUILT (19 December 2026): the portal's Members, Fees and offer, and Owner dashboard pages; R300 to join and R150 a month as settings with history, the launch offer (R150, 3 months free); ledger events and the go-online gate (migration `9i_membership_fees`, ADR 0015, three points Proposed). Administration fees are raised from the portal; their schedule is PLANNED. Not yet seen on a phone |
| R7 | Rides | A night rate: rides from 19:30 cost more, "around R23" | PLANNED: the exact rule is the owner's to confirm (below) |
| R8 | Events | Venue deals: we promote venues' events free, they give a group entrance discount, we sell transport and entrance together and take a service fee of about 15% per person | PLANNED: the money flow must keep non-negotiable 2 (below) |
| R9 | Shopping complex | A shopper: one list across several stores, bought live with the customer watching, then delivered by a scooter rider ("Errand Agent") | BUILT in code (22 December 2026, #70), not yet seen on a phone: name, fees (R10 for one or two stores, R14 for three or more) and money rules decided; questions 19 to 22 answered (below); [ADR 0017](../adr/0017-errands-paid-to-the-payee-and-sealed-health-data.md) and threat model ER-1 to ER-14. Reading slips with a model and a price model are PLANNED |
| R10 | Pharmacy | Delivery from the area's pharmacy, sealed, with medicine questions answered only by the pharmacist | BUILT in code (22 December 2026, #70), not yet seen on a phone: over-the-counter and prescriptions, R10 service fee, cautious defaults until the pharmacist confirms the law; health data is POPIA special personal information (below); [ADR 0017](../adr/0017-errands-paid-to-the-payee-and-sealed-health-data.md). No pharmacy has joined yet |
| R11 | Calls | Calls between a rider or driver and the customer: over data first, then a masked number, never showing anyone's number | PLANNED (21 December 2026), [ADR 0018](../adr/0018-calls-without-showing-numbers.md) Proposed: provider, account and limits are the owner's. The interim fix is WIRED: no app screen shows a full number (`maskPhone`, `apps/api/src/test/unit/phone-on-screen.test.ts`); not yet seen on a phone |

The event flow was not finished in the demo. Walk through it on the phone again before building
anything that touches it.

---

## R1. Travelling with others

> "Have to choose the number of people because sometimes one could request while with a friend.
> In this case, unlike in Uber, we charge the amount twice and we can even provide a 30% discount of
> the total amount to be paid if the approves the discount, and the requester must be able to see it
> as soon as the ride is approved to come collect them. It should just be a toggle if not travelling
> solo, which a user can tap on and the extra menu opens for all these descriptions."

How we read it:

- **Booking screen:** a "Not travelling alone?" switch, off by default. When it is on, a short
  panel opens with a people counter (from 2 up to the vehicle's passenger seats) and a line that
  explains the price.
- **Price:** the server's fare times the number of people. The client still never sends a price
  (see the `POST /api/rides` refusal). It sends `passengers`, and the server checks that number
  against the vehicle's seats.
- **Discount:** a 30% discount on the total, which someone approves (see question 1). The customer
  sees the final amount, with any discount shown, as soon as the ride is accepted, on the "driver
  is on the way" screen.

Questions for the owner:

1. Who approves the discount: the driver, each time they accept a ride, or always on? **Answered
   (17 December 2026):** the driver chooses when accepting.
2. Is our 30% fee taken from the amount after the discount? **Answered (17 December 2026):** yes.
   For example, R100 for two people becomes R70, and our fee is R21.

## R2. "Use my current location" for the pickup

> "On the Pickup: where are you? should also have an option where when clicked means it writes the
> current live location without having to type it down because some of the streets are difficult
> to know them or are unlabelled."

How we read it:

- **The button:** a "Use my current location" row at the top of the pickup suggestions. The
  phone's GPS gives the point, and the server names it after the nearest place it can find.
- **No name nearby:** the pickup is kept as the point itself. The customer can add a note, such
  as "blue gate next to the spaza".
- **Correcting it:** the pin can be dragged on the map.
- **Cost:** turning a point into a place name is a billed Maps call, so it counts against the
  same limit per account as the other Maps calls (`chargeMaps`). The development stand-in answers
  it locally.

No question for the owner.

## R3. A photo gallery for food

> "The Food should also have gallery so customers can know what kind of food named and how they
> appeal."

How we read it:

- **Photos:** each product can have several photos. The store adds them and puts them in order in
  the portal.
- **Customer app:** the store page shows a photo on each item. Tapping an item opens its gallery.
- **Storage:** photos go in our own storage bucket on GCP. In development they are kept on disk.
- **No people in photos:** a photo of a person is personal data under POPIA.
- **Demo photos:** our own pictures, or clearly licensed ones, never copied from another
  business's menu.

Questions for the owner:

3. Should an admin check a store's photos before customers see them? **Proposed:** yes. A new
   photo stays hidden until it is approved.
4. How many photos per item, and how large? **Proposed:** up to 5, each up to 2 MB.

## R4. A delivery fee that grows with the items

> "The number of items order increases the delivery fees as the weight and volume would be
> increasing occupying more storage but there should be a discount of like 40% two items are
> orders and the discount increases as the number of item increases."

How we read it, using the same pattern as R1:

- **Fee:** the store's delivery fee × the number of items × (1 − the discount).
- **Discount:** 0% for one item, 40% for two, then 5% more for each further item, up to 60%. The
  fee still rises with every item.

| Items | Discount | Fee at a R18 base | Per item |
|---|---|---|---|
| 1 | 0% | R18.00 | R18.00 |
| 2 | 40% | R21.60 | R10.80 |
| 3 | 45% | R29.70 | R9.90 |
| 4 | 50% | R36.00 | R9.00 |
| 5 | 55% | R40.50 | R8.10 |
| 6 or more | 60% | R7.20 per item | R7.20 |

- **Setting:** the discount steps live in the `Delivery` pricing settings.
- **Checkout:** shows the sum, for example "R18 × 3 items, 45% off = R29.70".

The owner approved these defaults on 17 December 2026: an item is each unit, and there is no cap.

Questions for the owner (answered as proposed):

5. Does an "item" mean each unit, or each different product? **Proposed:** each unit, so 3 of the
   same plate count as 3 items.
6. Should the fee stop rising at some point? **Proposed:** no cap at first. A cap can be added as a
   setting later.

## R5. Machine learning in the customer app

> "As they keep on ordering or requesting, this creates a history database which we can use to
> predict the future trend of this customer, i.e. if a customer usually orders food Mon–Fri to be
> delivered at 11H00 since that is their break time, it might happen that on a certain day they
> forget to order. The trained model learned about this person's habit, so it should be able to send
> them a notification asking whether they have forgotten to order etc. and assist. Think of other AI
> and ML engineering that could be implemented in their apps, including recommendation and what most
> people are ordering right now."

How we read it, honestly. AGENTS.md says nothing rule-based is called AI (ML-6), and no model
trains below its data threshold.

**The "did you forget?" reminder**
- **First, a rule over the customer's own history:** if they ordered at about the same time on at
  least 3 of the last 4 same weekdays, and have not ordered today by that time plus 30 minutes,
  send one reminder.
- **Later, a trained model:** it replaces the rule once there is enough history. **Proposed
  threshold:** about 200 customers with 8 or more weeks of orders.

**"Popular now"**
- Counts of orders in the last hour and the last day near the customer, per store and per item.
- This is a query, not a model, and it is labelled as one.

**"You might like"**
- **First, a rule:** what you order most, plus what others buy at the same store with the same
  items.
- **Later, a recommendation model (collaborative filtering):** once the history is large enough.

**Rides:** the time of day you usually ask for a ride, so the app can offer a one-tap "ride to
work".

**Consent:** a reminder or recommendation sent as a notification counts as marketing. Under POPIA
it needs the customer's separate marketing consent. That consent is off by default, and the
customer can turn it off from their profile.

**Evidence:** before any model goes live, it gets an evaluation against the rule it replaces, a
model card, and a measured number, as the poster reader did.

Questions for the owner:

7. Should the reminder start off, so the customer turns it on? **Proposed:** yes, it starts off.
8. How many reminders, and at what times? **Proposed:** at most one a day, and none between 20:00
   and 06:00.

## R6. The owner's own web app

> "About me the owner of this entire solution/product, I must have my own web app where I can
> register transport members and delivery scooter members. There should be a joining fee with no
> monthly fee (or if we have one, we can call it administration fee and it is very less). I should
> have a dashboard that shows all these analytics and have the knowledge of data science applied to
> drive business solutions and improvements, this includes member amount generated and my cut and
> other distributions."

How we read it:

**Where it lives.** The portal's admin side already has Operators, Drivers, Riders, Payments and
Analytics. The owner's app grows from there rather than as a new site, so the sign-in, roles and
audit trail stay one system.

**Registering members.** The owner or staff add a driver or scooter rider, upload their documents
and approve them. Operators can still apply on their own from the driver app.

**Joining fee**
- Recorded as ledger events, `JOINING_FEE_DUE` then `JOINING_FEE_PAID`, never as a balance.
- The member pays us by EFT or cash, the same way as the trip fee.
- A member cannot go online until it is paid.

**Administration fee.** Optional and off by default. If it is set, it is the same kind of ledger
event, raised once a month.

**Dashboard**
- Per member: trips or deliveries, what they earned, our 30%, and what they owe.
- Per lane: rides, event trips and deliveries.
- Per period: day, week and month.
- Joining and administration fees collected.
- Who is near the R500 limit.

**Insights.** Each is labelled as a rule or a model:
- busiest hours and places
- where requests went unanswered (not enough drivers)
- members likely to stop working (a churn model, once there is data)
- event seat forecasts (already in Phase 7)

Questions for the owner:

9. How much is the joining fee? **Answered (19 December 2026):** R300 for each driver, minibus
   operator and scooter rider, once, when they are approved. They cannot go online until it is paid.
10. Is there an administration fee, and how much? **Answered (19 December 2026):** R150 a month for
    each active member. **Proposed** in ADR 0015, for the owner to confirm: only a month in which the
    member completed a job is "active"; an unpaid administration fee counts towards the R500 limit;
    operators approved before R6 pay no joining fee (grandfathered).
11. Who else signs in to the owner app: only you, or staff with smaller rights too? **Answered
    (19 December 2026):** only the owner, with the ADMIN role. The actions check capabilities, so a
    smaller staff role can be added later; none is built.

**Launch offer (the owner's decision, 19 December 2026):** members who join while it runs pay R150
to join instead of R300, and owe no administration fee for their first three months. They keep
these terms after it ends, and the record shows which offer applied to each member. Its start and
end dates are set in the portal (Fees and offer); the screens show "R300, now R150" and "3 months
free" from those settings. A free month raises nothing in the ledger (ADR 0015 says why).

How it was built (19 December 2026):

- **Members** (`/dashboard/members`): register a driver or rider with their vehicle and the
  documents in hand, approve them (which writes their terms and raises the joining fee), and record
  EFT or cash payments towards the joining and administration fees.
- **Fees and offer** (`/dashboard/fees`): the normal fees as versions, the offers, and raising a
  month's administration fees (idempotent; the monthly schedule is PLANNED).
- **Owner dashboard** (`/dashboard/owner`): by day, week and month; per member; per section
  (everyday rides by day and night, event trips, deliveries), each with what customers paid, our
  share and members' earnings; our share split into the running-cost reserve (5 points) and profit
  (25 points), the owner's decision of 19 December 2026; the
  fees collected and outstanding, the offer's cost, who is near R500, and the owner's cut against
  what went to members. Insights are rules, labelled so: busiest hours and areas, requests nobody
  answered, members working less. The churn model is PLANNED until 100 members have 12 weeks of
  history.

## Revenue decisions, 19 December 2026

**Running costs come out of our 30%.** The owner chose option A in the revenue calculator: operators
keep 70%, as the pamphlets say; of our 30%, 5 points are set aside for running costs (cloud, SMS,
maps, domain) and 25 are profit. Nothing changes for customers or operators. The owner console
(R6) shows the split and each section's figures: everyday rides (day and night), event trips and
deliveries. The calculator: `https://claude.ai/artifact/SUoEkvrGZsErJaWHcjRtxw` (private to the
owner).

**Built in R6 (19 December 2026):** the Owner dashboard shows our share split into the running-cost
reserve and profit, for the fees on the period's jobs and for trip fees paid in the period
(`REVENUE_SPLIT`, `@ride/db/owner`), and each section's customers' payments, our share and members'
earnings. Night there is 19:30 to 06:00 by when the ride started, a view only; question 13 decides
the night rate's end.

## R7. A night rate

> "Our ride can be booked even at night time, and that's where the amount increases to around R23
> from 7:30 pm."

How we read it: rides that start from 19:30 cost more. The fare is set by the server only
(`fare.ts`; the client never sends a price), so the night rate is one more line in the quote, shown
to the customer before booking, and saved on the ride.

Questions for the owner:

12. Is it R23 **added** to each night ride, or does the **base fare** rise from R15 to R23 at night?
13. Until what time does the night rate run (05:00? 06:00?)
14. Rides only, or deliveries and event trips too?

## R8. Venue deals for event trips

> "Create a Facebook page and work with the surrounding resorts, playgrounds and party clubs, and
> promote their events without charging them. The catch: ask for entrance discounts for a certain
> number of people, advertise the discounted price, and discount the transport too. From the
> discounted amount there is a service fee per person, around 15%, since these trips are usually
> above R150 per person for transport and entrance. Our only cost is Meta promotion. Someone should
> be a part-time employee who handles the promotion."

How we read it:

- **A deal per event:** the venue's normal entrance, the Kasi Move entrance price, how many people
  get it, and until when. It is recorded with the event (events and venues already exist, and a
  person approves every event and post: ADR 0008).
- **One price per person** on the event page and in the app: the discounted entrance plus a seat on
  a group trip. The calculator's first numbers: R150 a person, 15% fee, R600 a month on Meta and
  R3,000 a month for a part-time promoter. At 150 people a month the section loses about R225; it
  pays for itself from about 160 people.
- **The part-time promoter** needs their own sign-in to the console, limited to venues, events and
  post drafts. The owner answered "only me" for R6 (Q11), so this is a staff role R6 is structured
  to allow, added when the promoter starts.

**The money must not pass through us** (non-negotiable 2). Ways to collect a fee on a bundle without
holding the money:

- (a) The customer pays the operator for the seat (as today) and pays the venue at the door, showing
  a Kasi Move code. We record our fee as owed: by the operator on the transport, and by the venue on
  the entrance, invoiced monthly by the number of codes used. Needs each venue's written agreement.
- (b) Our fee on the transport only, and the entrance discount is the venue's own promotion cost.
  Simplest; no venue invoicing.
- (c) Later, a licensed payment provider that splits one payment between operator, venue and us
  (the same route card payments need).

Questions for the owner:

15. Which of (a), (b) or (c) for the first events?
16. Does the 15% replace the 30% fee on event-trip seats, or come on top of it?
17. Who checks the code at the venue's door: the venue, or the trip's operator?
18. What will the promoter be paid, and who approves Meta spend?

## R9. Errand Agent: a shopper in the shopping complex

Recorded 20 December 2026 from the owner's side chat. Named **Errand Agent** (the owner, 20 December
2026). A third service beside rides and store delivery. Errand Agents are a new team, not the
scooter riders.

How it works:

- The customer sends **one list across several stores** in the complex. A shopper visits each store
  and ticks items off live with the price paid; the customer watches and is asked about substitutes.
- The shopper **photographs each till slip**, the order is packed, and a scooter rider delivers it.
- **Charges:** the Errand Agent's fee, **R10 for one or two stores and R14 (40% more) for three or
  more** (the owner, 20 December 2026; settings, not constants), plus the existing delivery fee (R4). Goods are charged at the till price with nothing added. Our
  30% comes from the two fees only.

**Money, as the owner decided on 20 December 2026** (non-negotiable 2: we never hold it):

- Orders are limited to **R600**.
- The customer pays a **50% deposit by instant EFT** (PayShap or similar) **straight to the
  shopper's own bank account**, never ours. The shopper confirms it arrived before shopping starts.
- The rest is paid to the shopper on delivery. Our fee is recorded as owed, as operators' fees are
  today (`LedgerEntry`, FEE_DUE then FEE_PAID).
- A shopper's bank details are shown only to that order's customer, and only while the order is
  open. They are personal information under POPIA and are never shown anywhere else.

**Estimating the deposit, in three steps** (the owner's decision):

1. **Last known prices.** The last price recorded per item per store, from what shoppers enter. The
   deposit is 50% of the estimate, rounded up to R10; an item with no record shows "no price yet".
   The screen says the figures are estimates from our last records and may change.
2. **Reading the till slips** with Gemini on Vertex AI, as the poster reader does (ADR 0008). Needs
   a GCP project. The shopper confirms every reading before it is saved (non-negotiable 4). A slip
   that disagrees with the prices entered flags the order. No card digits or loyalty numbers are
   stored.
3. **A price-estimation model**, switched on only once it is measured to beat step 1 on held-out
   orders, the same rule as the other models.

Store prices are used to estimate, never published as a price list.

**Errand Agents' own fees** (the owner, 20 December 2026): the R300 joining fee with the same
launch offer as drivers and riders (R6), and a **R100** monthly administration fee instead of R150.

**Store managers:** no formal deal is needed to start. Ask first for small favours, such as an
express till.

The owner's answers, 20 December 2026 (each may change later):

19. The name is **Errand Agent**.
20. The fee is **R10 for one or two stores and R14 for three or more**; our 30% is R3 or R4.20.
21. Errand Agents are **a new team**, not the scooter riders.
22. Errand Agent orders are open only to **customers with at least one completed ride or delivery**.
    Event trips do not count. The number is a setting, 1 to start. (An earlier version of this line
    listed event trips; that was a mistake in recording the answer, not the owner's.)

## R10. Pharmacy delivery

Recorded 20 December 2026 from the owner's side chat. Delivery from the one pharmacy the area relies
on; the owner is confident the pharmacist will agree.

How it works:

- **Charges:** the medicine at the pharmacy's price, with the slip inside the sealed bag, plus our
  service fee, **R10** (the owner, 20 December 2026; our 30% is R3), and the delivery fee. Payment
  works as in R9.
- **Medical questions go to the pharmacist, always.** The chat takes the order and handles the
  address and status only; no model gives medical advice (non-negotiable 4, the same rule as ADR
  0013's support chat).
- **Prescription medicines only on a valid script,** which the customer photographs to the pharmacy
  and the pharmacist checks. We do not check scripts.
- **Sealed delivery:** the rider never sees the contents. Handover is by code or ID at the door.
  Cold-chain items are excluded (question 25).

**Health data is special personal information** (POPIA s26): encrypted, visible to the pharmacy and
that customer only, and kept for the shortest time. Its retention is the owner's decision, with the
open question on trips and orders (AGENTS.md "Open").

The owner's answers, 20 December 2026 (each may change later):

23. **Over-the-counter and prescription medicines from the start.**
24. The service fee is **R10**.
25. Until the pharmacist confirms what the law requires, **cautious defaults**:
    - the pharmacist approves every order before it is dispatched;
    - no controlled medicines (Schedule 5 and above) and no cold-chain items;
    - the pharmacist may require a call with the customer first;
    - the pharmacy, not Kasi Move, keeps the prescription records.

    The pharmacist's answer replaces these defaults where it differs.

**Threat-model pass, done before the merge** (`docs/threat-model.md` §6c, ER-1 to ER-14): R9 for the
deposit, the shopper's bank details and the slip photos; R10 for health data, scripts and the sealed
handover.

---

## R11. Calls that use no airtime and show no number

The owner's decision, 21 December 2026:

- **First, an in-app call over data:** no airtime used, and no number shown.
- **If the customer cannot be reached that way** (no answer, offline or no data), **a masked call:** both
  sides dial or see one Kasi Move number, and the platform pays per minute.
- **Until R11 is built,** keep today's calls, but never show the full number on screen: the last few
  digits at most.

**Built now (the interim fix).** App screens show at most the last four digits, and the call buttons
still work. The API sends a number only to the two screens whose button dials it, only during an active
job. The phone's own dialler and call log still show the number once a call is made; only R11 itself
closes that.

**The plan** is in [ADR 0018](../adr/0018-calls-without-showing-numbers.md) (Proposed), with the prices,
their sources, the fallback rules, POPIA and the limits. In short:

- **Data calls:** WebRTC through our own relay on GCP. It needs a development build of the apps, because
  Expo Go has no WebRTC, and the owner's Expo account.
- **Masked calls:** a voice provider, which is a new exception to GCP-only. Published prices read on
  21 December 2026 come to R0.57 to R0.82 a minute at CM.com and $0.0998 at Twilio when we phone both
  people.

Questions for the owner:

26. Accept our own relay on GCP for data calls, rather than a managed service? *Proposed: yes.*
27. Which voice provider? *Proposed: ask CM.com and Infobip for quotes, with Twilio as the fallback.* The
    account, the business documents and the money are the owner's.
28. Should the platform phone both people, so that neither uses airtime? *Proposed: yes; dialling in uses
    the caller's airtime and is only for a caller with no data.*
29. The limits: 3 minutes a call, 6 minutes and 3 masked calls a job, 200 masked minutes a day in total?
    *Proposed as written.*
30. How long do we keep call records (never sound, never numbers)? *Proposed: 90 days.*

---

## Proposed split for building

These pieces touch different files, so they can run at the same time, each in its own session and
pull request:

| Piece | Items | Files it touches |
|---|---|---|
| Rides | R1, R2 | `apps/api/src/lib/fare.ts`, the rides routes, the customer booking screen, the driver accept screen |
| Delivery pricing | R4 | `apps/api/src/lib/delivery.ts`, the `Delivery` pricing settings, the checkout screen |
| Food photos | R3 | the product schema, the portal's product pages, the store screen |
| Customer intelligence | R5 | the rules, the consent setting and its plan, until there is data |

R6 follows once R1 to R4 are in, because its dashboard reads what they record. Both R1 and R4
change prices, so `marketing/pamphlets/` must be checked when they land.
