# 0017. Shopper and pharmacy errands are paid straight to the payee, and a pharmacy order's contents are sealed to the pharmacy and the customer

- Status: Accepted (the owner's decisions of 20 December 2026: the money flow, then the name, the
  fees, the Errand Agents team and prescriptions, relayed by the main session the same day).
- Decided: 20 December 2026, for backlog R9 (the shopping-complex shopper) and R10 (pharmacy
  delivery).

## Context

The owner agreed two services on 20 December 2026. In R9 a customer makes one list across several
stores of a shopping complex; a shopper buys it, ticking items off with the till price, asks about
substitutions, photographs every till slip, and a scooter rider delivers the bags. In R10 the one
partner pharmacy prepares an order, sends it sealed with the slip inside, and a rider delivers it.

Both handle goods worth far more than a delivery fee, paid before the goods are bought. The
platform never holds customers' money (non-negotiable 2, ADR 0002), so the goods money must go
somewhere that is not us. R10 adds health data: what medicine a person takes is special personal
information under POPIA s26.

## Decision

**The name.** The shopper and the service are "Errand Agent" (the owner's decision), kept in each
app's `constants/brand.ts` as `SHOPPER_SERVICE`.

**One errand, two kinds.** `Errand` (migration `9k_errands`) is a request with kind `SHOPPER` or
`PHARMACY`. A shopper's list is `ErrandItem` rows grouped by store; a pharmacy order is one
encrypted text (`requestEnc`) the pharmacist reads.

**The money, as the owner decided.**

- An errand's goods are limited to R600 (`ErrandConfig.orderLimit`, a setting).
- The customer pays a 50% deposit (`depositPercent`) by instant EFT **straight to the payee's own
  bank account**: the shopper's for R9, the pharmacy's for R10. The account is `PayeeAccount`,
  encrypted, and shown only to that errand's customer while the errand is open.
- The payee confirms receipt in the app (shopper) or portal (pharmacy) before shopping or packing
  starts. Nothing can be ticked, packed or sealed before.
- The rest is paid to the payee at the door, and the payee confirms it. No route takes, holds or
  moves money; we record what was confirmed.
- Goods are charged at the till price, nothing added. The customer pays the payee the goods and
  the shopping fee (R9) or service fee (R10), less the deposit, at the door; the delivery fee goes
  to the rider as for any delivery.
- Ours is 30% of the shopping fee (R9: R3 or R4.20) and of the service fee (R10: R3), recorded as `FEE_DUE`
  against the payee when the delivery completes (`sourceType` `ERRAND`), and the existing 30% of the
  delivery fee against the rider. Paid off as `FEE_PAID`, as for every operator.

**The deposit estimate, step 1 of 3.** For a shopper's list, the deposit is 50% of the estimate,
rounded up to the next R10. The estimate uses the last price a shopper recorded for an item of that
name at that store (`ShopperPrice`, written when an item is ticked). An item with no record is
flagged "no price yet" and adds nothing. The screen says: "An estimate from our last records. The
final amount is what the till charges; you'll see each slip." Step 2 (reading slips with Gemini on
Vertex AI, the shopper confirming each reading) and step 3 (a model, once it beats step 1) are
PLANNED. Store prices are never published as a list: the quote answers a total and the unpriced
lines, and per-line estimates appear only inside the customer's own errand. A pharmacy order's
deposit is 50% of the pharmacist's quote, rounded the same way.

**Delivery reuses the delivery flow.** When the shopper packs (or the pharmacy seals), the errand
creates an ordinary `Order` in READY_FOR_PICKUP with a `Delivery` and a handover code, linked by
`Order.errandId`. Riders see it in the usual list and complete it with the customer's code. The
order carries the delivery fee only, no items and no notes: for a pharmacy order the rider's views
have nothing to show. A shopper's order is placed on the first store of the list, the point where
the rider collects the bags; the pharmacy's on the pharmacy's own store. Completing the delivery
completes the errand in the same transaction.

**Health data.** A pharmacy order's text, its messages and any script photo are encrypted with
`encryptField` (or kept in the private photo store), decrypted only for the customer and the
pharmacy's merchant. Admins see states and counts only. Nothing about an errand's contents is
logged or sent to analytics.

**The pharmacist, not a model.** Every message in a pharmacy errand goes to the pharmacy as written
and is answered by its merchant account, the hand-over of ADR 0013. The app's own lines are fixed
text about the order's status and address. No model is called anywhere in R9 or R10.

**Known customers first.** An Errand Agent list needs at least one completed ride or delivery on
the customer's account (the owner's answer to question 22). The number is a setting
(`ErrandConfig.minCompletedJobs`, default 1, on the portal's Errands page), so a stranger cannot send
a first order straight to an agent who will spend their own time on it.

**The pharmacist's cautious defaults (question 25). Status: PENDING the pharmacist's confirmation.**
The owner accepted these on 20 December 2026 until the pharmacist says what the law requires; each
point below is replaced where the pharmacist's answer differs.

- *Pending:* the pharmacist approves every order in the portal before dispatch, and the approval is
  audited (`errand.pharmacy.approve`, with who approved, whether the script was checked and whether
  a call took place). Nothing reaches a rider unapproved: only the pharmacy can seal an order.
- *Pending:* no Schedule 5, 6 or other controlled medicines and no cold-chain items. This is an
  exclusion the pharmacist applies at approval: they tick that the order has none, or decline it
  (`CONTROLLED`, `COLD_CHAIN`). We keep no list of medicines.
- *Pending:* the pharmacist can require a call with the customer before approving. Approval is
  refused until they record that the call took place; what was said is not stored. While a call is
  waiting, the customer's phone number shows on that order in the portal, and the customer's app
  says to expect the call.
- *Pending:* we keep only what delivery and fees need. The pharmacy's own system keeps the
  prescription records. Once an order is sealed, declined or cancelled, we delete the order's text
  and the script photo, and keep only the state, the amounts and the audit rows. The conversation's
  messages stay until the owner sets their retention (POPIA s14); no app role can delete them yet.

**Prescriptions from the start.** The pharmacy takes over-the-counter and prescription medicines
(the owner's decision). `PHARMACY_PRESCRIPTIONS_ENABLED` stays as a switch, on unless `false`, so a
pharmacist's or regulator's objection can turn prescriptions off without a release. The customer
photographs the script in the app (type from its bytes, metadata stripped, as product photos); it is
kept in the private photo store under a key, never at a public or signed address, and only the
pharmacy's merchant can open it (`/dashboard/pharmacy/script/[id]`). The pharmacist records the
check, and the order cannot be priced before it. Cold-chain items are refused by the pharmacy with
the `COLD_CHAIN` reason.

**Errand Agents, their own team.** Shoppers are not the scooter riders (the owner's decision). They
are a separate operator role, `ERRAND_AGENT`, registered and approved through the R6 Members flow
(`registerMember`, `approveMember`; `ride.register_member_user` now allows the role), with no vehicle.
Their standing is `ShopperProfile`. They pay their own versioned plan: `FeeSchedule.plan`
`ERRAND_AGENT`, R300 to join with the same launch offer and R100 a month (migration `9k_errands`
writes the first version). Like every member, an agent cannot take a list until the joining fee is
paid. A delivered errand counts as a month worked for the administration fee.

## The settings (the owner's decisions, 20 December 2026)

`ErrandConfig`, editable on the portal's Errands page:

| Setting | Value |
|---|---|
| `shopperFeeBase` | R10 an order, for one or two stores |
| `shopperFeeBigListStores`, `shopperFeeBigListPercent` | from 3 stores, 40% more: R14 |
| `pharmacyServiceFee` | R10, of which our 30% is R3 |
| `orderLimit` | R600 |
| `depositPercent` | 50 |

"40% more for 3 or more stores" is built as **one step**: three, four or five stores all pay R14,
not 40% more for each store past two. Both numbers are settings, so the other reading is a change
of the formula, not of the data; the owner should confirm this reading.

## Alternatives considered

- **A licensed payment provider splitting the payout.** The right end state (ADR 0002), not
  available yet; this flow keeps us out of the money until then.
- **The deposit to us, passed on.** Refused: it is holding customers' money.
- **Riders marked as shoppers.** Built first, before the owner decided Errand Agents are their own
  team; replaced by the `ERRAND_AGENT` role so their fees, approval and screens are their own.
- **A separate delivery table for errands.** Would duplicate dispatch, handover codes and the rider's
  fee; one `Order` per errand reuses all of it.
- **Answering simple medicine questions from approved articles.** Refused for now: a person
  approves every model output, and here the person must be a pharmacist; ADR 0013's articles are
  not reviewed by one.

## Consequences

- A shopper and the pharmacy carry the goods money; a dispute about it is between them and the
  customer, with the slips as evidence. The platform's support can see states, not amounts paid.
- The estimate is only as good as the last prices recorded; the first lists in a store have none.
- A pharmacist must answer every question; slow answers are a staffing problem, not a model one.

## How we know it holds

- `errands.test.ts` (the deposit rounding, the R10 and R14 fees, the limit, who sees the account,
  the prescription default) and `errands.int.test.ts` (the whole flow as `ride_api`, a rider seeing
  nothing of a pharmacy order, the script checked before pricing, an Errand Agent registered and
  approved as `ride_portal` on their own plan and held back until the joining fee is paid).
- `db-roles.int.test.ts`: the new tables' grants.
- The rehearsal (`scripts/rehearse-phone-flows.mjs`) runs both errands through the API.
- Threat model §6c, ER-1 to ER-8.
