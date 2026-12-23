# Google Maps Platform: cost model

Prices in USD, read from [the pricing page](https://developers.google.com/maps/billing-and-pricing/pricing),
the [SKU details](https://developers.google.com/maps/billing-and-pricing/sku-details) and
[session pricing](https://developers.google.com/maps/documentation/places/web-service/session-pricing)
on 23 December 2026. Check them again before relying on a figure here for a budget decision.

**Corrected on 23 December 2026.** Earlier versions said that routes were billed as Essentials (10,000
free a month) and that address suggestions with a session token were free, and they left out the arrival
check and the place lookups. The cost per ride was about six times too low.

## The $200 credit no longer exists

Plenty of tutorials, and the brief this work started from, assume a recurring $200/month
Google Maps credit that covers a small app entirely. **That credit was retired on 1 March 2025.**
It was replaced by a free monthly allowance attached to each individual SKU, and those allowances
**do not pool**: 10,000 unused Geocoding calls cannot subsidise Routes usage.

| SKU | Free / month | Price after | Where we use it |
|---|---:|---:|---|
| Maps SDK for Android / iOS | **Unlimited** | none | Every map view in both apps |
| Autocomplete Requests | 10,000 | $2.83 / 1k | Address suggestions: the first 12 requests of each session |
| Autocomplete Session Usage | **Unlimited** | none | The 13th request of a session onwards |
| Place Details Essentials | 10,000 | $5.00 / 1k | The chosen suggestion's position |
| Geocoding | 10,000 | $5.00 / 1k | Typed address to a point, and the phone's position to a name |
| Compute Routes **Pro** | **5,000** | $10.00 / 1k | Trip route and polyline |
| Compute Route Matrix **Pro**, per element | **5,000** | $10.00 / 1k | Quote, booking and the arrival check |

Routes and Route Matrix are billed as Pro because the code asks for `TRAFFIC_AWARE`
(`packages/maps-service/src/core.ts`). `TRAFFIC_UNAWARE` would be Essentials: 10,000 free, then $5.00.
We pay for traffic because the travel time feeds the fare and the ETA. Giving that up is the owner's
decision, not a clean-up.

## Two facts that follow from that table

**A session token caps an address; it does not make it free.** With a token that ends in a place
lookup, one address costs at most 12 suggestion requests and one place lookup. Without one, or when
the person gives up before choosing, every request is billed. `core.ts` requires a `sessionToken` on
every autocomplete call, `validate.ts` rejects a request without one, and `AddressAutocomplete` mints
one per entry and reuses it for the place lookup. The 300 ms pause and three-letter minimum there cut
the number of requests, so they are cost controls too.

**Rendering maps is free, so we render freely.** The Maps SDK SKU has no cap. The billable part is the
Routes call that produced the polyline, and each screen makes it once per ride.

## What a ride costs

Per completed ride, when the customer types and picks both addresses:

| Call | SKU | Billable events |
|---|---|---:|
| Suggestions, pickup and drop-off | Autocomplete Requests | up to 24 |
| Place lookup ×2 | Place Details Essentials | 2 |
| Fare quote (`/api/rides/quote`) | Route Matrix Pro | 1 |
| Booking (`POST /api/rides`) | Route Matrix Pro | 1 |
| Arrival check (`arrival.ts`), on coming within 3 km and again when about 3 minutes away | Route Matrix Pro | about 2 (an estimate) |
| Polyline: preview, customer's ride screen, driver's ride screen | Routes Pro | 3 |

"Use my current location" replaces one address's suggestions and place lookup with one Geocoding call.

Past the free allowances, that is at most about **$0.15 a ride** (about R2.70 at the R18.40 to the dollar
this page has used throughout): $0.07 for suggestions, $0.01 for places, $0.07 for routes. On the minimum
fare of R25 our 30% is R7.50, so **Maps would take about a third of our fee on the cheapest ride.** That is
not immaterial, and it belongs in any pricing decision made after launch.

Within the free allowances the cost is $0. Suggestions run out first: 10,000 a month is about 416 rides
if every address uses all 12 requests, and more if it does not. Route Matrix covers about 1,250 rides
and Routes about 1,660. These are worked out from the code and the price list, not measured; the first
month's bill replaces them.

## Daily limits set on the project

Set by hand on 23 December 2026 and read back from Google's Service Usage API, so that no month can
pass its free allowance (31 days × the limit is under it for every SKU):

| Quota, per day for the whole project | Limit | 31 days | Free / month |
|---|---:|---:|---:|
| Routes: Compute Routes requests | 160 | 4,960 | 5,000 |
| Routes: Compute Route Matrix elements | 160 | 4,960 | 5,000 |
| Places: Autocomplete requests | 300 | 9,300 | 10,000 |
| Places: Get Place requests | 300 | 9,300 | 10,000 |
| Geocoding requests (v3) | 300 | 9,300 | 10,000 |
| Every other Places and Geocoding v4 method with a daily quota | 0 | 0 | not used |

**These suit testing, not a launch.** 300 suggestion requests is about 12 rides a day in the worst case,
and 160 matrix elements about 40. Past a limit, Google refuses the call and the API answers 503. Raise
them before customers arrive, from what testing measured.

## One account's share of the day

The project's limits are shared by everyone, so each account has its own, smaller ones (threat model
RD-13, `apps/api/src/lib/shared-limit.ts`). Until 23 December 2026 an account's cap was 200 billed calls,
above the project's 160, and suggestions had no daily count: one account could stop everybody else.

| Counted for each account, in 24 hours | Limit | Setting | What it covers |
|---|---:|---|---|
| Routes, travel times and geocodes together | 40 | `MAPS_CALLS_PER_DAY` | A ride makes 4, or 5 from the phone's position: about eight rides |
| Suggestion requests | 75 | `MAPS_SUGGESTIONS_PER_DAY` | Six addresses at the full 12 requests each |
| Place lookups | 30 | `MAPS_PLACES_PER_DAY` | Fifteen rides with both ends typed |
| Arrival checks, for each driver | 30 | `MAPS_ARRIVAL_CHECKS_PER_DAY` | About fifteen rides |

Each is at most **a quarter** of the project's limit. An account's 24 hours start at its first call and
Google's day starts at midnight Pacific time, so one account can spend two allowances inside one of
Google's days: that is still no more than half. **When the project's limits rise, raise these with them**
(`maps_account_daily_limits` in `infra/gcp/variables.tf`) and keep the quarter. Several accounts acting
together can still use up a day.

Past a limit the API answers 429 and makes no call. The booking screen and the address fields show the
reason and when to come back; "Use my current location" and the pin on the map still give a point,
without a name. Past the arrival limit the customer gets no "arriving" push, and nothing else changes.

## Where the project's limits are kept

They are not in Terraform, so nothing would notice if they were changed (gaps item 32). To see or change
them: Google Cloud console, **IAM & Admin → Quotas & System Limits**, filtered by the service.

## Controls in the code

- **Server-side proxy** (`apps/api/src/app/api/maps/*`): the billable key never enters an app
  binary. Every route requires authentication.
- **Rate limits** per account: 20 billed calls a minute (`mapsLimiter`), 100 suggestions and place
  lookups a minute (`autocompleteLimiter`), and the daily counts above, held in Postgres.
- **The arrival check asks only when it may matter**: within 3 km, once a minute at most, and not while
  the last answer, scaled by the distance covered since, still says more than 3 minutes (`stillFar`).
- **Geocode cache** (24h TTL, `apps/api/src/lib/maps.ts`): local traffic geocodes the same
  taxi ranks and mall entrances repeatedly. It is held by each process, so behind several Cloud Run
  instances the hit rate drops but correctness does not.
- **Fetch-once route geometry**: the ride screens poll every 5 seconds. Fetching the polyline on each
  poll would be about 720 billable calls an hour for one open ride, and would use the month's free
  allowance in about seven hours. A `routeFetchedFor` ref pins it to one call per ride.
- **One quote covers all five vehicle types**: switching between Sedan and Minivan re-prices
  locally from a single Route Matrix response.

## Budget

The project has a $25 a month budget alert (`infra/gcp/main.tf`). An alert only sends an email; the
daily limits above are what stop the spending. With them in place the expected Maps spend is **$0**.
