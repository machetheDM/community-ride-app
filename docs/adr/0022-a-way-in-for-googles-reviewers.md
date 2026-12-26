# 0022. Google's app reviewers sign in with a fixed code, on numbers nobody can own, in a world of their own

- Status: **Proposed.** Built and off. The owner accepts it by merging it, and again by switching it on.
- Proposed: 26 December 2026

## Context

Google Play reviews an app by using it, and asks for sign-in details that are "accessible at all
times, reusable, and valid regardless of user location", in English, and that get past a one-time code
([requirements](https://support.google.com/googleplay/android-developer/answer/15748846), read
26 December 2026). Without them the app may be rejected. Our sign-in is a code by SMS to a South African
mobile (ADR 0016), and a reviewer has no such phone.

A fixed code is a standing way past a sign-in check, on a live system with real customers. And a reviewer
does what a reviewer does: books rides, and accepts them. On the live system that would send a real
driver to an empty pickup, or strand a real customer who thinks a driver is coming.

## Decision

1. **Two numbers that cannot be anyone's.** After +27 a South African number never starts with 0, so
   `+27 099 NNN NNN` reaches no phone. The API takes such a number only while `REVIEW_SIGN_IN` names
   it; the portal never does. The number itself marks the account, so there is no flag that
   somebody could set on a real person, and no migration.
2. **A fixed code in place of a random one**, and nothing else changed: the send cap, five guesses, the
   lockout, the audit rows and the 15-minute token all apply. No SMS is sent. The numbers and the
   code are one secret, `review-sign-in`, which only the API reads.
3. **Matched only with each other.** The review customer's ride is offered to the review driver alone,
   and the review driver sees no real ride (`sameWorld`). So both apps can be reviewed from booking to
   completion. Such a ride records no fee and is left out of the owner's figures and of analytics.
4. **Stopped where a real person would be reached.** A store order, a shopping list, a pharmacy order
   and a seat on an event trip answer "This is a review account, so it stops here". Browsing works.
5. **A person opens and closes them** with `scripts/review-accounts.ts`, as the schema's owner. New
   numbers close the old ones; "off" closes them all and signs them out.

## Alternatives considered

- **Give Google a real SIM's number and forward codes.** Fails "at all times": somebody has to answer.
- **A demo mode in the app that signs in without the server.** Google would review an app that customers do
  not get, and the bypass would ship inside every copy of it.
- **A separate review build pointed at a test server.** The same objection, and a second system to run.
- **A flag on `User`.** Works, but it is a switch that turns a real account into a bypass; a number nobody
  can hold needs no such switch.
- **A demo store, pharmacy and Errand Agent**, so those can be reviewed to the end too. Not built. It is the
  next step if Google asks: its rule is access to "all app functionality", and point 4 falls short of it.

## Consequences

- Google may ask for the parts point 4 stops. The instructions we give say plainly what stops and why.
- Whoever holds the two numbers and the code gets two empty accounts, and can spend their share of the Maps
  limits (`chargeMaps`) and send our help team a message. They reach nobody else.
- Switched off, the numbers are refused in the words any foreign number gets.
- The apps must accept `099…` on their sign-in screens, so the build that goes to Google has to be newer than
  26 December 2026.

## How we know it holds

`apps/api/src/test/unit/review.test.ts` and `apps/api/src/test/integration/review-accounts.int.test.ts`
(real routes, as `ride_api`). Threat model RV-1 to RV-6. State: **CONFIGURED**. The live version has it since 26 December 2026, switched off, and no
reviewer has used it.
