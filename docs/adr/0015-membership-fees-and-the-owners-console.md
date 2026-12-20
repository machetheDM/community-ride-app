# 0015. Members pay a joining fee and a monthly administration fee, recorded as ledger events; the owner runs them from the portal

- Status: Accepted for the fees and the offer (the owner's answers of 19 December 2026). Three
  points are **Proposed**, marked below, until the owner confirms them.
- Decided: 19 December 2026, for the owner's request R6 (`docs/backlog/2026-12-17-owner-requests.md`).

## Context

The owner asked for his own web app to register transport members and scooter riders, a joining
fee, a small administration fee, and a dashboard of what members earn and what his cut is. On
19 December 2026 he answered the backlog's questions:

- **Q9:** the normal joining fee is R300.
- **Q10:** the normal administration fee is R150 a month.
- **Q11:** only he signs in.
- **Launch offer:** R150 to join, and the first three months free of the administration fee.

The portal's admin side already had operators, their documents and their fee ledger, so the
console grows from it rather than as a new site: one sign-in, one role model, one audit trail.
Two things stood in the way. Money is events, never a stored balance (non-negotiable 3), and the
portal's database role was tested to be unable to create a user or approve a driver (ADR 0012).

## Decision

**Fees are settings with history.**

- `FeeSchedule` holds the normal plan as versions: a change inserts a row from a chosen time, never
  edits one, and never reaches into the past. `ride_portal` has SELECT and INSERT on it, no UPDATE.
  Migration `9i_membership_fees` writes the first version: R300 and R150.
- `Promotion` holds an offer: its joining fee, free months, start and end. The launch offer's
  dates are the owner's to set in the portal; no migration invents them. An offer's changes are
  audited with the values before and after.
- `Membership` copies a member's terms when they are approved (the plan, the offer, what they were
  charged, their free months, their first billable month) and is never changed. A member who joins
  while an offer runs keeps its terms after it ends, and the record shows which offer applied.

**Money is ledger events**, four new kinds of `LedgerEntry`:

- `JOINING_FEE_DUE` is raised in the same transaction as the approval, keyed (JOINING, member), so
  it is raised once. `JOINING_FEE_PAID` is recorded by an admin, with `paymentMethod` EFT or CASH
  and a reference. Never more than is outstanding.
- `ADMIN_FEE_DUE` is raised by `raiseAdminFees` (`@ride/db/membership`), keyed
  (ADMIN_FEE, "member:YYYY-MM"), so a second run raises nothing. It bills a month that has ended,
  at the plan in force on that month's first day. `ADMIN_FEE_PAID` as for the joining fee.
- `owedBalance` now gives each kind an explicit sign. It used to count every kind but `FEE_PAID`
  as owed, so a joining fee payment would have *raised* a member's debt.

**A member cannot go online until the joining fee is paid.** `PATCH /api/drivers/me` and
`/api/riders/me` refuse `isOnline: true` while `JOINING_FEE_DUE` exceeds `JOINING_FEE_PAID`,
derived from the ledger on the request. The joining fee does not count towards the R500 limit: it
is a separate gate, and counting it would pause a member for a fee they have not yet worked.

**A free month raises nothing.** We considered a R0 waiver row. A waived fee is neither owed nor
paid, so it is not a ledger event, and every balance function would have to learn to skip it, the
same mistake `owedBalance` had. The waiver is a fact of the member's terms (`freeAdminMonths`). The
offer's cost is worked out from those terms and the months the member worked: the joining
discounts, plus the administration fee for each free month in which they completed a job.

**Registering and approving from the portal**, with the narrowest grants that do it:

- `ride_portal` may INSERT drivers, riders, vehicles and operator documents, and UPDATE only
  `isApproved` (and a vehicle's `seats`). It still may not put a driver online, change a licence
  number or approve a store owner.
- It still may not insert a user. It adds a member's account through
  `ride.register_member_user`, a `SECURITY DEFINER` function that refuses any role but DRIVER and
  RIDER, so a portal compromised or misused cannot create an admin.
- Documents an admin records from the originals are stored as checked by that admin. Nobody
  approves themselves.

**Only the owner signs in**, with the existing ADMIN role. Actions check a capability
(`members.register`, `members.approve`, `fees.record`, `fees.configure`, `fees.raise`,
`owner.dashboard`; `can` in the portal's `lib/access.ts`) rather than the role, so a smaller
staff role later is one row in `ROLE_CAPABILITIES`. None is built.

**The dashboard and insights are counts, never estimates.** `@ride/db/owner` reads completed rides,
event trips and deliveries, the `FEE_DUE` row each wrote, and the ledger. The three insights are
rules, labelled as such (PRACTICES ML-6): busiest hours and ~1 km squares (never an address; under
three not shown), requests nobody answered, and members whose jobs fell by half
(`activity-drop-v1`). A churn model is PLANNED and waits for 100 members with 12 weeks of history.

**Our share, split (the owner's decision, 19 December 2026).** Operators keep 70%. Of our 30
points, 5 are a reserve for running costs (cloud, SMS, maps, domain) and 25 are profit. The
dashboard shows the split of the fees on the period's jobs (`FEE_DUE`) and of trip fees paid in the
period (`FEE_PAID`), as `REVENUE_SPLIT` in `@ride/db/owner`. It is a view: no ledger kind, no money
moved. The figures are shown per section: everyday rides by day and by night (19:30, the owner's words in R7, to 06:00 by
when the ride started, for this view only; a ride with no start time is shown apart), event trips,
and deliveries. The night rate (R7) and venue deals (R8) are PLANNED and not built.

### Proposed, for the owner to confirm

1. **Operators approved before R6 are grandfathered**: no joining fee. Migration 9i writes them a
   `Membership` with `grandfathered = true`; they owe the administration fee from the month after
   the migration. (No real operator exists today, so this costs nothing yet.)
2. **An unpaid administration fee counts towards the R500 limit**, like a trip fee.
3. **Only members who worked in a month owe its administration fee**: at least one completed
   ride, event trip or delivery. A member who did nothing that month owes nothing for it. The month
   a member joins counts as their first month.

## Alternatives considered

- **A separate owner site.** A second sign-in, a second role model and a second audit trail, for
  the same tables.
- **Balances on the member.** Faster to read, and the thing non-negotiable 3 forbids: a ledger of
  events explains every rand; a number does not.
- **Fees in code or `.env`.** The owner asked to change them himself, and history would be lost.
- **Table-wide INSERT on `User` for the portal.** One line, and it would let the portal create an
  ADMIN. A trigger checking `current_user` breaks with IAM sign-in users, whose name is not the
  group role's.
- **The monthly job as its own role and Cloud Run job now.** It is the right end state (ADR 0012),
  but it needs Terraform and a schedule that cannot be tried without GCP. Until then the owner
  raises a month from the portal (idempotent), and the schedule is PLANNED.

## Consequences

- The portal can now create driver and rider accounts and approve them. Threat model rows OC-1 to
  OC-4 cover what that opens.
- `raiseAdminFees` must be run each month. Until a schedule exists, a month nobody raises is a
  month not billed.
- A member converting from a customer account is refused ("That phone number already has an
  account"); converting one is not built.
- The driver app's sign-up is unchanged: a driver still sends documents from the app, and an
  account becomes a driver only through the portal or the seed.

## How we know it holds

- `apps/api/src/test/integration/membership.int.test.ts`, as `ride_portal` and `ride_api`:
  registration, the function refusing ADMIN, the offer's terms and a single joining fee, terms kept
  after the offer changes, the 403 until paid and the 200 after, the monthly fee raised once and
  never in a free or idle month, the fee counting towards the limit, and the dashboard's reads.
- `db-roles.int.test.ts`: what `ride_portal` still may not do on drivers, members and fees.
- `apps/api/src/test/unit/membership.test.ts`, `member-forms.test.ts`, `portal-access.test.ts` and
  `trips.test.ts`: months in South African time, the terms, "R300, now R150" and "3 months free"
  from the values, the signs of each ledger kind, the rules, and the capabilities.
