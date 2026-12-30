# 0024. Deliveries first, with rides and event trips behind a switch

- Status: Accepted
- Decided: 30 December 2026, by the owner ("start with the food and parcel delivery part first since there
  is already one client that bought a scooter")

## Context

One scooter is ready and there are no drivers. Rides and event trips are built, live and offered on the home
screen, so a customer could ask for one that nobody will ever answer.

## Decision

1. **A row per service in `ServiceSwitch`** (`RIDES`, `EVENT_TRIPS`; migration `9x_service_switches`). Both start
   off, on the live database too. An admin turns each on or off in the portal's Settings, with an audit row.
2. **The API refuses, not only the screen**: a booking, a quote and a request for a seat answer 409 with words for
   the person, before any billed Maps call. An installed app from before this change gets the same answer.
3. **It stops new requests only.** A ride or trip already asked for runs to its end.
4. **The apps ask `GET /api/services`** when they are opened, remember the last answer, and show neither service
   until they have one. A missing row is off.
5. **Store orders, errands and deliveries have no switch.**

## Alternatives considered

- **An environment variable.** Every change would be a deploy by the owner, and nothing would record who did it.
- **Taking the code out.** It works, is tested, and is wanted later.
- **Hiding by "is any driver online".** Rides would come and go on the home screen by the minute.

## Consequences

- A phone sees a change the next time the app is opened, not at once.
- Closing event trips hides the Events tab, also from someone with a seat. The portal says to close it when none are waiting.
- The help chat's approved articles still explain rides. The owner can take those back to draft until rides open.
- The demo seed turns both on.

## How we know it holds

`apps/api/src/test/integration/services.int.test.ts`; the suite's own set-up fails unless both start off in a new database.
