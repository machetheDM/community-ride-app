# The demand forecast: what it is and how far to trust it

Written 28 December 2026. Facts are tagged WIRED, CONFIGURED or PLANNED (PRACTICES ALL-1).

**The short version.** The owner's Analytics page forecasts requests a day for two weeks, for rides
or for deliveries, with a range. It is a small statistical model that is tested against a simple rule
each time the page opens, and the page shows whichever missed by less. **Its accuracy on real demand
is not measured: there are no real customers yet.** Until there are eight full weeks of requests it
does not run, and the page says how many weeks there are.

| Part | State | Evidence |
|---|---|---|
| Forecast, its tests and its range | WIRED, tested on made-up series only | `packages/db/src/forecast.ts`; `apps/api/src/test/unit/forecast.test.ts` |
| Counts it reads | WIRED | `packages/db/src/analytics.ts`; `owner-analytics.int.test.ts`, as the role `ride_portal` |
| Our share over two weeks | WIRED, a simulation over the forecast | `projectShare` in `forecast.ts` |
| Weather, public holidays, events, a forecast per area | PLANNED: not built | — |

## The model (`demand-poisson-v1`)

Poisson regression with a log link, fitted by penalised iteratively reweighted least squares: an
intercept, six weekday terms, one for the days around payday (the 25th to the 1st) and a slow growth
term. It is fitted on each page load from at most a year of daily counts. It is plain TypeScript
with no library, no stored model and no cloud service, so it costs nothing to run.

- **Reads:** one number a day. No name, place, phone number or price.
- **Leaves out:** Google's reviewers, and every errand order (a pharmacy order is health information).
- **Refuses:** under 8 full weeks, or under one request a day on average.

## How it is judged

**The rule it must beat:** "the same as this weekday last week".

Each test hides 14 days, learns from the days before them (at least 28) and is scored on the hidden
days by its average miss in requests a day. There are up to eight tests, each starting a week after
the one before, and both methods take the same ones. The method with the smaller average miss is shown;
on a tie, the rule. Both scores are on the page.

**The range** comes from the misses of those same tests, scaled by the square root of the
forecast, from the 10th to the 90th percentile. On 25 made-up series (28 December 2026) the range
held 77.7% of the 350 days that followed, against a target of 80%, and the model missed by 4.4 requests a
day against the rule's 5.7. The unit test fails under 72% or over 90%. None of this says anything about
real demand.

**Our share** replays the two weeks 10 000 times: the forecast, a whole week of past misses at a time,
and what a request brought us in one of the last eight weeks. The bar holds eight in ten replays.

## Known weaknesses

- **Tested on invented numbers only.** The generator has the weekday pattern the model looks for, so
  a good score there proves the code works, not that it predicts a township's demand.
- **The tests overlap.** Neighbouring tests share seven days, so eight tests are not eight independent
  ones, and choosing the better method on the same tests flatters it slightly.
- **It does not know about events, holidays, rain or a price change.** A big event weekend will be missed.
- **It counts requests, not needs.** Someone who stops asking because nobody ever comes is not in it.
- **What counts as unanswered is a rule**, the Owner dashboard's: a ride cancelled before anyone accepted, or
  waiting over 15 minutes; an order with no rider 30 minutes after the shop accepted.

## What needs a person

It suggests; it changes nothing. No price, offer, message or member's work depends on it. "What to do
about it" is a rule and is labelled one: lost requests in a shift over the six jobs we estimate a
person can do in it. Replace the six (`ANALYTICS.jobsPerShift`) once real jobs show what it is.

## Changing it

Change the features, the penalty or the tests and give `FORECAST_VERSION` a new number. Look again after
the first eight real weeks: put the two scores here, with the date.
