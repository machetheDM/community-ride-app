# 0017. Shopper and pharmacy errands are paid straight to the payee, and a pharmacy order's contents are sealed to the pharmacy and the customer

- Status: Accepted for the money flow (the owner's decisions of 20 December 2026). **Proposed**:
  the fee amounts, who the shoppers are, and prescriptions (below), until the owner decides.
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
- Goods are charged at the till price, nothing added. Ours is 30% of the shopper fee (R9) and the
  whole service fee (R10), recorded as `FEE_DUE` against the payee when the delivery completes
  (`sourceType` `ERRAND`), and the existing 30% of the delivery fee against the rider. Paid off as
  `FEE_PAID`, as for every operator.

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

**Prescriptions behind a switch.** `PHARMACY_PRESCRIPTIONS_ENABLED`, off unless `true`. Off, a
request marked as needing a script is refused ("over-the-counter only for now"). On, the customer
uploads a script photo (type from its bytes, metadata stripped, as product photos), the pharmacist
records the check, and the order cannot be quoted before it. Cold-chain items are refused by the
pharmacy with the `COLD_CHAIN` reason.

**Shoppers.** Until the owner decides who they are, a shopper is an approved scooter rider whom an
admin marks as a shopper (`ShopperProfile`). This needs no new role, so `ride_portal` still creates
no user (OC-1).

## Placeholders the owner must set

`ErrandConfig` holds these, editable on the portal's Errands settings page, each marked
PLACEHOLDER on the page until the owner sets it:

| Setting | Placeholder | Owner's decision |
|---|---|---|
| `shopperFeeBase` | R25 | the fixed part of the shopper fee |
| `shopperFeePerStore` | R10 | added for each store on the list |
| `pharmacyServiceFee` | R15 | our service fee on a pharmacy order |
| `orderLimit` | R600 | decided |
| `depositPercent` | 50 | decided |

## Alternatives considered

- **A licensed payment provider splitting the payout.** The right end state (ADR 0002), not
  available yet; this flow keeps us out of the money until then.
- **The deposit to us, passed on.** Refused: it is holding customers' money.
- **A new `SHOPPER` role.** Would need `ride_portal` to create users of a new role or a new
  register function; an approved rider marked as a shopper is enough until the owner decides.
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

- `errands.test.ts` (the deposit rounding, the fees, the limit, who sees the account) and
  `errands.int.test.ts` (the whole flow as `ride_api`, a rider seeing nothing of a pharmacy order,
  the switch, the payee's confirmation before shopping).
- `db-roles.int.test.ts`: the new tables' grants.
- The rehearsal (`scripts/rehearse-phone-flows.mjs`) runs both errands through the API.
- Threat model §6c, ER-1 to ER-8.
