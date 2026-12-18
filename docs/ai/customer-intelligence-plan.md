# Customer intelligence: honest rules now, models later

Backlog R5 (`docs/backlog/2026-12-17-owner-requests.md`), built 18 December 2026. The owner
approved the proposed defaults on 17 December 2026.

**The short version.** Everything the customer app does with history today is a **rule** or a
**count**, labelled as one on the screen and in the API (`basis`). Nothing is called AI
(PRACTICES ML-6). Each rule below names the model that may replace it, the data that model needs,
the threshold below which it is not trained, the rule it must beat and how that is measured. No
model exists yet: there are no real customers (AGENTS.md, State).

## What is built (WIRED, tested locally)

| Feature | What it is | Code | Tests |
|---|---|---|---|
| "Did you forget to order?" | Rule `habit-rule-v1` | `packages/db/src/habits.ts` (`decideReminder`), job `packages/db/src/remind.ts`, entry point `apps/api/scripts/send-order-reminders.ts` | `habits.test.ts`, `customer-intelligence.int.test.ts` |
| Popular now | Count `popular-count-v1` | `packages/db/src/suggest.ts` (`popularNow`), `GET /api/suggestions/popular` | `suggest.test.ts`, integration |
| You might like | Rule `co-purchase-rule-v1` | `youMightLike`, `GET /api/suggestions/for-you` | `suggest.test.ts`, integration |
| Your usual weekday ride | Rule `ride-habit-rule-v1` | `findRideHabit`, same route | `habits.test.ts`, integration |
| Marketing consent | A field and an audit trail | `User.marketingConsentAt`, `PUT /api/users/marketing-consent`, the profile switch | integration |
| Habit model training | A script that refuses | `scripts/train_habit_model.py` | `scripts/tests/test_train_habit_model.py` (CI, Unit Tests job) |

**Not built or not run:**

- The reminder job's Cloud Run job and Cloud Scheduler trigger are PLANNED. The job runs by hand
  (below), and only with `REMINDERS_ENABLED=true`. It needs an image that holds `apps/api/scripts`
  and its role `ride_remind` given to a sign-in user (`DATABASE_ROLE_MEMBERS`).
- No push has gone to a phone: push is off locally (no token is registered in the demo).
- "Ride to work" opens the booking screen; it does not yet fill in the destination. The booking
  screen (`apps/customer-app/app/ride/book.tsx`, being changed for R1 and R2) has to read the
  `dropoffAddress`, `dropoffLat` and `dropoffLng` it is sent. Until then it is a reminder of the
  usual trip, not one tap.

Run the job by hand against a local database:

```powershell
$env:REMINDERS_ENABLED = "true"; $env:DATABASE_URL = "postgresql://ride:ride_secret@127.0.0.1:5432/ride_r5"; npx tsx apps/api/scripts/send-order-reminders.ts
```

## The rules, exactly

### habit-rule-v1: the reminder

All times South African (UTC+2, no daylight saving). The settings are `REMINDER_RULE`:

1. Only customers with marketing consent, active, with a push token. Nobody else is read.
2. Look at the last 4 same weekdays (for a Friday: the four Fridays before it).
3. A habit is a time with an order within 45 minutes of it on at least 3 of those 4 days. The
   usual time is the median of those orders.
4. No reminder if the customer has ordered today, from 20:00 to 06:00, or if a reminder was already
   recorded for today.
5. Remind from the usual time plus 30 minutes, for 90 minutes. After that, not today.
6. The day is claimed in `OrderReminder` (unique per customer and day) before the push is sent.

The message says when the customer usually orders and how to turn it off.

### popular-count-v1

Distinct orders per item and per store in the last hour and the last 24 hours, at approved
stores within 10 km of the customer (the point the app sends, else their latest delivery address,
else every store). A count under 3 is never shown, an hour's included: in a small place a count of
one can say who ordered (threat model MK-2).

### co-purchase-rule-v1

The customer's 3 most-ordered items over 90 days, then the items other customers put in the same
order as one of them at the same store, in at least 2 orders. Unavailable items and unapproved
stores are left out.

### ride-habit-rule-v1

A weekday ride to the same drop-off (within 500 m) at about the same time (within 45 minutes) on at
least 3 different days in the last 28. The most recent of them gives the addresses.

## The models that may replace them

Each model is trained only above its threshold, evaluated on held-out **later** weeks (split by
time, never at random), and shipped only if it beats its rule on the metric below. A person reads
the numbers and the model card before anything changes. Until then the rule stays.

| Model | Replaces | Data it needs | Threshold | Metric (held out: the last 2 weeks) | Must beat |
|---|---|---|---|---|---|
| Order habit (logistic regression on per-day features, `train_habit_model.py`) | habit-rule-v1 | `customer,ordered_at` per order, pseudonymous | About 200 customers, each with orders in 8 or more weeks | F1 of "will order today" per customer-day; then, live, the share of reminders followed by an order within 2 hours | The rule's F1 on the same days; live, the rule's follow-up rate |
| Recommendations (implicit-feedback matrix factorisation, e.g. ALS) | co-purchase-rule-v1 | Order lines (pseudonymous customer, product, quantity, time) | About 1,000 orders over 300 customers and 50 products, at least 8 weeks | Recall@5 and NDCG@5 on each customer's next order | The rule's Recall@5 |
| Popular now | Nothing: a count is the honest answer | — | — | — | — |
| Ride time | ride-habit-rule-v1 | Ride requests (pseudonymous customer, time, rounded drop-off) | About 200 customers with 15 or more weekday rides | Precision of "rides to this place in this hour" | The rule's precision |

**Why these thresholds.** Below about 200 customers, one household's routine moves the score; the
held-out two weeks would hold a few hundred positive days at best. Eight weeks gives each customer
two full four-week windows, so the features the rule uses exist for training and for testing. The
thresholds are starting points, to revisit once the first real numbers exist, and the script takes
them as arguments so a change is visible.

**Measuring the reminder live.** `OrderReminder` keeps the rule, the usual time and whether the push
was accepted. The question "did it help?" is: of the days a reminder was sent, on how many did the
customer order within 2 hours, against comparable days with no reminder (customers with consent but
before their first reminder)? This needs a few hundred reminders. A holdout (some reminders
deliberately not sent) would answer it better, and is the owner's decision: it withholds a message
the customer asked for.

## Model card outline (to fill in when a model is trained)

For each model, in `docs/ai/<model>-card.md`, as the poster reader's card does:

1. **What it does and does not do.** One decision, one screen. It never sends anything a rule could
   not, and never changes a price.
2. **Data.** Source tables, dates, number of customers and orders, pseudonymisation, what was
   excluded (cancelled orders, staff accounts, the demo data).
3. **Evaluation.** The held-out weeks, the metric for the model and for the rule on the same rows,
   with the numbers, and how they differ by area and by weekday.
4. **Limits.** New customers (no history: the rule and the model both stay silent), shift workers,
   month-end pay days, public holidays.
5. **Fairness.** Whether reminders reach some areas more than others for the same habit.
6. **Switch-off.** The criteria below, who checks them, and how often.
7. **Version.** Training date, script commit, features, and the `rule` value it writes on
   `OrderReminder`, so its reminders are told apart.

## POPIA basis

- **Reminders and personal suggestions are direct marketing (s69).** They suggest an order or a ride
  the customer did not ask for. The basis is **consent**, opt-in, off by default, given and
  withdrawn by the customer on the profile screen. Each change is an audit row
  (`consent.marketing.granted` or `.withdrawn`), which is the record s69 needs. Every reminder says
  how to turn it off.
- **Trip and order messages need no marketing consent**: they are part of the service the customer
  asked for, and turning consent off does not touch them (non-negotiable 6).
- **Purpose and minimality (s10, s13).** The reminder job reads when a customer ordered, never what,
  where or for how much (role `ride_remind`, column grants). "Popular now" names nobody and hides
  small counts. Without consent, `for-you` reads nothing.
- **Training data (s14).** Exports are pseudonymous (`customer,ordered_at` only; the script rejects
  any other column). Retention of trips and orders is still the owner's decision (AGENTS.md, Open).
- **No automated decision with legal effect (s71).** A reminder or a suggestion decides nothing about
  the customer: no price, access or priority depends on it.

## Switch-off criteria

Turn the reminder off (`REMINDERS_ENABLED` unset), or the suggestions, if any of these is seen:

| # | Criterion | How it is checked |
|---|---|---|
| R1 | Any reminder to a customer without consent | `OrderReminder` joined to the consent audit rows; must be zero |
| R2 | Any customer with more than one reminder on a day | The unique key makes it impossible; a duplicate means the schema changed |
| R3 | Any reminder between 20:00 and 06:00 | `sentAt` in South African time |
| R4 | More than 1 in 5 customers with consent turn it off within a week of their first reminder | The consent audit rows |
| R5 | A complaint that a reminder or suggestion revealed what someone else ordered | Support log; "Popular now" stops until it is understood |
| R6 | A model's live follow-up rate falls below the rule's for two weeks running | The measurement above; the rule comes back |
