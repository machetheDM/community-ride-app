# 0025. A delivery costs more past three kilometres, and none goes past six

- Status: Accepted
- Decided: 30 December 2026, by the owner: around R10 for one small item, "Up to 3 km", then "Yes, charge more"
  and "Yes, R5 per km"

## Context

The delivery fee grew with the items and never with the distance (backlog R4). At R10 a rider keeps R7, which a
long trip spends on petrol. A store on its own had no limit at all; a store in a complex had the complex's radius.

## Decision

1. **No extra up to 3 km, then R5 for each further km or part of one, and no delivery past 6 km.** One kota from a R10
   store: R10 to 3 km, R15 to 4, R20 to 5, R25 to 6.
2. **Added once per order, after the items' discount**: the rider makes one trip. Our 30% is on the whole fee.
3. **Measured in a straight line** from the complex, or from a store on its own. A complex's shorter radius still holds.
4. **The three numbers are settings** (`DeliveryDistance`, one row, migration `9y_delivery_by_distance`), changed by an
   admin in the portal's Settings, with the old and new values in the audit row.
5. **Nobody is charged a fee they were not shown.** The app sends back the delivery fee on its screen; the server works out
   its own and refuses with 409 if they differ. An app from before this sends none, and is refused only where there is an
   extra. The fee sent is compared, never charged.
6. **Errands follow the same rule.** An Errand Agent's list is quoted and checked like an order. A pharmacy order's
   fee is on the errand's page before the customer pays the deposit.

## Alternatives considered

- **Distance by road.** Fairer where the road bends, and a billed Maps call for each change of address at checkout.
- **A fee per complex or store for each distance.** More to set up than one township needs.
- **Multiplying the distance by the items.** The rider rides the same way with two kotas as with one.

## Consequences

- An order needs a point: a typed address with none is geocoded, for a store on its own too, or answers 503 without Maps.
- The point is sent in the body of the quote, not its address, so it is not kept in the request log.
- The order keeps the rands for distance (`Order.deliveryDistanceFee`), not the kilometres.

## How we know it holds

`apps/api/src/test/unit/delivery.test.ts` (the owner's table) and `apps/api/src/test/integration/delivery-fee.int.test.ts`.
