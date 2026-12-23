# 0019. Deleting an account erases the person and keeps the records without them

- Status: **Accepted for what is built** (the owner asked for it on 23 December 2026). What is kept,
  and for how long, is marked *proposed*: it is the owner's decision under POPIA s14.
- Decided: 23 December 2026

## Context

Google Play requires an app where people create an account to let them delete it and its data **in the
app and from a web page** that does not send them back to the app; freezing an account does not count,
and what is kept must be disclosed (support.google.com/googleplay/android-developer/answer/13327111 and
/10144311, read on 23 December 2026). POPIA s24 gives the same right. Personal details sit in about
twenty tables, next to records that other people need: a store's sales, an operator's fees, a safety
report. No app role may `DELETE` (ADR 0012).

## Decision

1. **The person is erased at once, in one transaction**, by `ride.delete_account` (migration
   `9o_delete_account`). The `User` row stays, emptied, because other records point at it. The number is
   free again: signing in with it later makes a new account.
2. **The proof is a fresh SMS code**, in the app and at `/delete-account` alike, never a signed-in
   session. A copied access token cannot erase anyone, and a person without the app uses the same route.
3. **Some things are finished first**: an open ride, order, delivery, event trip or errand, and fees
   owed (`ride.account_deletion_blocks`). Merchants, admins, suspended accounts and anyone with an open
   report or a hold go through our team, under one neutral sentence (PL-4).
4. **One list of words** (`@ride/db/account-deletion`) feeds the apps, the deletion page and `/privacy`.
5. **`/privacy` is a draft until the owner sets who is responsible** (`PRIVACY_*`, four settings): it
   says so on the page and asks search engines to skip it. No name is invented.

| Kept (*proposed*) | Why | Until |
|---|---|---|
| Rides, orders and deliveries: date, price, shop, products, area to about 1 km | The store's sales and our fee refer to them | No end date set |
| `LedgerEntry`, `Membership` | Financial records | No end date set; the owner's accountant or attorney to say |
| Safety reports, and the places and route of a reported ride | They protect the other person | No end date set |
| `AuditLog`: user id, internet address, masked number | Security | No end date set |
| BigQuery rows, under a salted hash | Counting use | 400 days (`analytics_table_expiration_days`) |
| Sign-in codes with the number | They hold the daily SMS limit | 48 hours (`prune.ts`) |
| Server logs; database backups | Operation | 30 days; about 15 days |

## Alternatives considered

- **Delete every row.** Rejected: a store would lose its sales and the ledger would no longer add up.
- **A request our team handles by hand.** Google accepts it. Rejected: one person runs this, and an
  automatic deletion is quicker and leaves evidence that it happened.
- **A waiting period with undo.** Rejected for now: the data would have to stay, and somebody would have
  to explain a deletion that did not happen. The code and a second question guard against a slip.
- **Let the signed-in session delete.** Rejected: see 2.

## Consequences

- Someone who takes over the phone number (a SIM swap) can erase the account as well as open it.
  Accepted, like sign-in's own SIM-swap risk (threat model section 7).
- Deletion costs one SMS and counts against the platform's daily ceiling (AU-9).
- An agent who still has a deposit to return can delete the account: nothing records its return yet
  (ADR 0017), so blocking on it would hold them for ever.
- A driver whose account goes at the very moment they accept a ride leaves that ride with nobody; the
  customer cancels it. The other direction is closed: `refuse_deleted_customer` refuses the insert.
- PLANNED: a way for our team to delete a merchant's or a suspended account from the portal. Until then
  it needs a person with database access.
- A restored backup brings back people who left since. They must be deleted again; the
  API's logs name the user ids for longer than a backup lives (`docs/deploy.md`, "Roll back").

## How we know it holds

`apps/api/src/test/integration/account-deletion.int.test.ts`, through the routes as `ride_api`. It fills
an account, deletes it, and searches **every table** for the person, so a column added later that holds
them fails the build. `apps/api/src/test/unit/privacy.test.ts` holds the policy to its date and lists.
