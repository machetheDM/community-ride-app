# Architecture decision records

Short records of the decisions that shape this codebase: what was decided, what else was on
the table, what it costs, and how we know it still holds (PRACTICES ARC-1). The long form
lives in [`docs/PLAN.md`](../PLAN.md) §3 and [`docs/threat-model.md`](../threat-model.md).

Records 0001 to 0004 and 0007 were written on 19 November 2026 from decisions already in the
plan of 4 November. 0005 and 0006 were written when they were made, during Phase 3. A new
decision gets a new record at the time it is made.

| # | Decision | Status | Decided |
|---|---|---|---|
| [0001](0001-one-platform-two-lanes.md) | One platform, two lanes, one customer app and one operator app | Accepted | 4 Nov 2026 |
| [0002](0002-never-hold-customers-money.md) | We never hold customers' money; operators owe us our fee | Accepted | 4 Nov 2026 |
| [0003](0003-money-as-events.md) | Money is recorded as events; balances are derived | Accepted | 4 Nov 2026, built 19 Nov 2026 |
| [0004](0004-negotiated-event-trips.md) | Passengers offer for event trips, above a server floor, with one counter | Accepted | 4 Nov 2026, built 19 Nov 2026 |
| [0005](0005-public-event-pages-in-the-api-app.md) | The API app serves the public event pages; no `apps/web` yet | Accepted | 19 Nov 2026 |
| [0006](0006-posters-in-postgres.md) | Posters live in Postgres, stripped of metadata, until there is a bucket | Accepted | 18 Nov 2026 |
| [0007](0007-gcp-only.md) | GCP is the only cloud; Meta is the only outside service | Accepted | 4 Nov 2026 |
| [0008](0008-poster-reader.md) | A language model proposes an event's details; an admin applies them, and it never publishes | Accepted | 19 Nov 2026 |
| [0009](0009-cloud-sql-private-ip.md) | The production database is Cloud SQL in africa-south1, with no public address | Accepted | 26 Nov 2026 |
| [0010](0010-short-access-tokens-rotating-refresh-tokens.md) | Mobile sign-in is a 15-minute access token and a rotating, revocable refresh token | Accepted | 1 Dec 2026 |
| [0011](0011-trip-reports.md) | A report never pauses an operator by itself; an admin's hold does | Accepted | 1 Dec 2026 |
| [0012](0012-one-database-identity-per-workload.md) | Each workload signs in to Postgres as itself, and every connection verifies the server | Accepted | 6 Dec 2026 |
| [0013](0013-support-chat-shows-approved-articles.md) | The support chat shows only articles a person approved, word for word, or hands over to a person | Accepted | 18 Dec 2026 |
| [0014](0014-group-rides-priced-per-person.md) | A ride for several people costs the fare per person; the driver may give a group discount, and our fee is on what is paid | Accepted | 18 Dec 2026 |
| [0015](0015-membership-fees-and-the-owners-console.md) | Members pay a joining fee and a monthly administration fee, recorded as ledger events; the owner runs them from the portal | Accepted (three points Proposed) | 19 Dec 2026 |
| [0016](0016-how-sign-in-codes-are-sent.md) | Sign-in codes go out through a South African SMS gateway, as a named exception to GCP-only (recommended; Identity Platform is the alternative) | Accepted, 19 December 2026: SMSPortal | — |
| [0017](0017-errands-paid-to-the-payee-and-sealed-health-data.md) | Shopper and pharmacy errands are paid straight to the payee, and a pharmacy order's contents are sealed to the pharmacy and the customer | Accepted | 20 Dec 2026 |
| [0018](0018-calls-without-showing-numbers.md) | Calls between an operator and a customer go over data first, then through a masked number | Proposed; the interim fix is built, 21 Dec 2026 | — |
| [0019](0019-deleting-an-account.md) | Deleting an account erases the person and keeps the records without them | Accepted, 23 Dec 2026; what is kept, and how long, proposed | — |
| [0020](0020-private-before-the-first-customers.md) | The repository goes private before the first real customers, with a separate showcase | Accepted; not carried out yet | 23 Dec 2026 |
| [0021](0021-reporting-blocking-and-terms.md) | People can report and block wherever they write to each other, and accept the terms of use first | Accepted; the words of the terms are a draft | 23 Dec 2026 |
| [0022](0022-a-way-in-for-googles-reviewers.md) | Google's app reviewers sign in with a fixed code, on numbers nobody can own, in a world of their own | Proposed; built, off | — |
| [0023](0023-an-authenticator-app-for-admins.md) | An admin also shows a code from an authenticator app | Accepted | 28 Dec 2026 |
| [0024](0024-deliveries-first-rides-behind-a-switch.md) | Deliveries launch first; rides and event trips each have a switch, off until there are drivers | Accepted | 30 Dec 2026 |
| [0025](0025-a-delivery-costs-more-past-three-kilometres.md) | A delivery costs R5 more for each km past 3 km, and none goes past 6 km | Accepted | 30 Dec 2026 |

## Template

```markdown
# NNNN. Title as a statement

- Status: Proposed | Accepted | Superseded by NNNN
- Decided: date

## Context
## Decision
## Alternatives considered
## Consequences
## How we know it holds
```
