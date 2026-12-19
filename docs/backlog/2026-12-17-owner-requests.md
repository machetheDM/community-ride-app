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
| R6 | Owner | The owner's own web app: register drivers and riders, a joining fee, a small administration fee, a dashboard with analytics | BUILT (19 December 2026): the portal's Members, Fees and offer, and Owner dashboard pages; R300 to join and R150 a month as settings with history, the launch offer (R150, 3 months free); ledger events and the go-online gate (migration `9g_membership_fees`, ADR 0015, three points Proposed). Administration fees are raised from the portal; their schedule is PLANNED. Not yet seen on a phone |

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
