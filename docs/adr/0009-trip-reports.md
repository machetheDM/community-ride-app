# 0009. A report never pauses an operator by itself; an admin's hold does

- Status: Accepted
- Decided: 1 December 2026, for threat model row PL-4.

## Context

Passengers on group trips and rides, and operators, need a way to report each other
(PLAN.md §5, passenger safety; threat model PL-4). The fee ledger already pauses an operator
who owes more than R500 (`owedRefusal`, ADR 0003), so the question was whether an open
report should pause the reported operator too.

The adversary PL-4 is written about is someone who books a seat to learn which operator
drives a route, and the threat model's adversaries include people linked to taxi associations
who compete with these operators (§4). A report costs nothing to file. If filing one paused
an operator, that adversary would get a switch: book a seat, report, and the competitor is off
the road until an admin catches up, on a Friday night before an event.

## Decision

- **Filing never pauses anyone.** A report is recorded (`TripReport`, migration
  `6_trip_reports`), audited, and shown to admins on `/dashboard/reports`.
- **An admin may hold the operator** from the report, while it is reviewed. A hold is a flag
  on the report (`holdsOperator`), set and released in the portal with an audit row each time.
  `pauseRefusal` (`apps/api/src/lib/group-trips.ts`) refuses a held operator new rides,
  deliveries and group trips, beside the fee limit, with a message that says a report is under
  review and nothing about who sent it.
- **Resolving as not upheld releases the hold** in the same write, so a cleared operator is
  not left paused by mistake. Upheld leaves the hold as the admin set it; a permanent removal
  is the existing operator approval, not this flag.
- **Nothing approves itself.** An admin cannot resolve or hold on a report they filed or one
  about them.
- **The reporter learns only "received" or "reviewed"**, never the outcome or whether the
  other person was held: that is the other person's information under POPIA, and an outcome
  a reporter can show is one they can be pressed to show.

## Alternatives considered

- **Pause on any open report.** Fastest protection for passengers, and the most abusable: one
  account per pause.
- **Pause automatically at N open reports from different passengers.** Harder to abuse, but
  still cheap for a group that can book several seats (PL-3), and the threshold would be a
  guess until the pilot has data. Revisit with the pilot's numbers (Phase 6).
- **Never pause on reports.** Leaves an admin who believes a passenger is in danger with only
  the blunt tool of withdrawing the operator's approval.

## Consequences

- A dangerous operator keeps driving until an admin reads the report. The portal lists open
  reports oldest first and counts open reports per person, and the app tells a reporter in
  danger to call 10111 or 112 first. Who reads the reports, and how fast, is an operating
  decision for the pilot, not code.
- On a ride, the reporter is the only passenger, so a held driver can guess who reported
  them. The portal says so beside the hold button.
- The portal now decrypts report notes, so it needs `FIELD_ENCRYPTION_KEY` (server side only)
  wherever it runs.

## How we know it holds

- `reports.int.test.ts`: "does not pause the reported operator; an admin's hold does, and
  lifting it restores them"; a non-participant is refused with a 404 and audited; one report
  per trip; the daily cap.
- `reports.test.ts`: `heldRefusal`, the categories each side may use, and the portal's form
  parsers.
