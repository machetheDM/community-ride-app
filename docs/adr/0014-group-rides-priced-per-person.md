# 0014. A ride for several people costs the fare per person; the driver may give a group discount, and our fee is on what is paid

- Status: Accepted
- Decided: 18 December 2026, for the owner's request R1 (`docs/backlog/2026-12-17-owner-requests.md`).

## Context

The owner asked that a customer travelling with a friend can say so, that each person pays
("unlike in Uber, we charge the amount twice"), and that a 30% discount can be given if someone
approves it, shown to the customer as soon as the ride is accepted. Three things had to be decided:
who approves the discount, whether our 30% fee is taken before or after it, and where its size
lives. The client must still never send a price (`POST /api/rides` refusal in `AGENTS.md`).

## Decision

- **The client sends a count, `passengers`, never an amount.** The server multiplies its own
  one-person fare (after the minimum fare) by it (`fareForPassengers`, `apps/api/src/lib/fare.ts`)
  and refuses more people than the vehicle type carries (`maxPassengers`, from `DEFAULT_SEATS` in
  `@ride/db/trips`). A driver whose own vehicle has fewer seats is refused on accept (409).
- **The driver chooses, when accepting, whether to give the discount** (the owner's answer to the
  backlog's question 1). The request carries `groupDiscount: true | false`, never a percentage.
  It is refused on a ride for one, on any move but accepting, and from anyone but the driver.
- **Its size is a setting**, `PricingConfig.groupDiscountPercent` (30 by default, migration
  `9b_ride_passengers`), copied onto the ride when given, so a later change does not reprice an
  accepted ride. Configuration is clamped to 0 to 99%, and a CHECK constraint keeps a ride's
  discount at 0 unless it carries two or more people.
- **Our fee is on what is paid, after the discount** (question 2): R100 for two at 30% off is
  R70, and the `FEE_DUE` ledger event is R21. `fareActual` is the amount paid.
- **What is paid is derived, not stored twice.** `fareEstimate` stays the fare for everyone;
  every ride view carries `amountDue` (`fare`, `discountPercent`, `discount`, `payable`), worked
  out by `amountDue` on the server, so no app does sums of its own.

## Alternatives considered

- **A discount always on for two or more.** Simpler, but it takes 30% from every operator's
  group fare whether or not they want to give it, and the owner proposed the driver's choice.
- **The fee on the fare before the discount.** It would make the operator pay for a discount
  they gave alone: R30 fee on R70 collected is 43% of the takings.
- **A stored `farePayable` column.** A second truth beside `fareEstimate` and the discount, which
  non-negotiable 3 (derive, never store a balance) argues against for amounts too.

## Consequences

- An older app build that sends no `passengers` books one person, exactly as before.
- The quote prices every count a vehicle type carries in one billed Routes call (`byPassengers`),
  so the people counter on the booking screen spends nothing more (RD-13).
- The 30% the driver gives is theirs to give: the platform's share shrinks with it, by design.

## How we know it holds

- Unit tests: `apps/api/src/test/unit/fare.test.ts` (the owner's R100 → R70 → R21 example,
  rounding, clamping, seats).
- Integration tests against Postgres: `apps/api/src/test/integration/rides-group.int.test.ts`
  (booking, quote, the discount on accept, the fee in the ledger, refusals, the setting kept).
- The rehearsal books a ride for two and checks the discounted amount and fare
  (`scripts/rehearse-phone-flows.mjs`).
