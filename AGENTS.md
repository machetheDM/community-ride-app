# AGENTS.md: Community Ride operating manual

Read this before changing anything. `CLAUDE.md` imports this file, so every agent reads the
same rules. The parent folder's `CAREER-TARGET.md` and `PRACTICES.md` also apply; this file
wins where they disagree.

## Maintaining this file

Update it **in the same commit** as any change that affects it, without being asked: a new
app, package or service goes in the architecture table; a convention learned the hard way
goes under Footguns; a phase finished goes under State; a deliberate refusal goes under
Refusals, so a later session does not undo it.

---

## What this is

A ride and delivery platform for small South African townships and rural towns that the big
ride-hailing companies do not serve. Its product name is **Kasi Move**, a Businesses BlackBox
solution, shown with the area it serves ("Kasi Move · Leeuwfontein & surrounds"; the owner's
decision, 19 December 2026). The code still uses the working name Community Ride. **We do not own vehicles.** Independent operators own
them; we own the app, the matching and the intelligence, and take a small share of each trip
and delivery.

- **Lane 1, Community Ride:** rides now, and group trips to events at a price the passengers
  offer. Events come from partner venues (resorts, clubs, halls), are published on our site
  and promoted on Facebook.
- **Lane 2, local delivery:** orders from stores in the new shopping complexes, delivered by
  scooter riders; an Errand Agent shops a list across a complex's stores (R9), and the partner
  pharmacy sends sealed orders (R10), both delivered by the same riders (ADR 0017).

The full plan, phases and business risks: `docs/PLAN.md`. The threat model:
`docs/threat-model.md`.

Built by Dingaan Mahlatse Machethe. It also serves his applications for AI engineering, ML
engineering and cloud security roles: when two approaches are close, take the one that leaves
evidence (a test that fails the build, a measured number, a written decision).

## Non-negotiables

1. **Honesty over impressiveness.** Never claim a technology that is not wired up. Tag claims
   WIRED, CONFIGURED, DOCS ONLY or PLANNED with a file that proves it (PRACTICES ALL-1).
   The API and the portal have been online on GCP since 23 December 2026 with an empty database: no
   real users, stores or data. The phone apps' `preview` builds of 24 December point at that API; they open
   on an emulator, and nobody has signed in or used the map in one. Say so wherever it matters.
2. **We never hold customers' money.** Cash or EFT to the operator first, with our fee
   recorded as owed; later, a licensed provider that splits the payout.
3. **Money is recorded as events.** Fee due, fee paid. Balances are derived, never stored as
   truth.
4. **A person approves everything a model produces** before it is published.
5. **GCP only** for cloud services (this project's assigned cloud). Meta is the one outside
   service for marketing, because Facebook is where the customers are. An SMS gateway (ADR 0016:
   BulkSMS.com, built first because the owner holds an account; SMSPortal the alternative) carries sign-in codes and nothing else: it receives a phone
   number and the code's text, never a name, address, trip or order.
6. **POPIA.** ID numbers are encrypted (`packages/db/src/crypto.ts`) and only the last four
   are ever shown. Consent for trip messages and consent for marketing are separate. No
   tracking pixel or customer list goes to Meta without consent.
7. **Authorisation is checked on every request, from the database.** Use
   `requireActiveUser(req, ...roles)` (`apps/api/src/lib/auth.ts`), never the token's role
   claim. Every state change is a conditional write on the expected current state. In the
   apps, every authenticated request goes through `authFetch` (`lib/session.ts`), never a
   hand-written `Authorization` header: it sends the newest token and refreshes once on a 401.
   "Sign out everywhere" is `signOutEverywhere` in `@ride/db/refresh`, never a bare
   `tokenVersion` bump.

**Stop and ask the owner before:** creating anything billable; any action needing a
credential (GCP, SMS provider, Meta, payment provider); merging to `main`; anything touching
real personal data.

## Refusals (deliberate, do not "fix")

- Seed data never contains a realistic 13-digit ID number; it uses `DEMO-…` values.
- The synthetic posters (`packages/poster-reader/eval/cases.json`, drawn by `make_posters.py`) and
  the post cases name invented places only. The demo event shows `normal-01` in the apps and on the
  public page, where screenshots and clips are taken for others to see: a real town or venue there
  reads as a partnership that does not exist and names the area.
- The Maps stand-in (`apps/api/src/lib/maps-standin.ts`) answers only when NODE_ENV is
  `development`, MAPS_DEV_STANDIN is `true` and there is no Maps key (`mapsStandinActive`). Do not
  widen it: in production a missing key is a 503, never invented places or estimated fares.
- `POST /api/rides` never accepts a price from the client. A ride for several people sends
  `passengers`, a count, and the driver's discount is `groupDiscount: true | false`, never a
  percentage: its size is `PricingConfig.groupDiscountPercent` (ADR 0014). Our fee is on what is
  paid after the discount; do not move it back to the fare before it.
- `POST /api/maps/reverse-geocode` never refuses a point for having no name: it answers the point
  itself with `named: false`, and the customer adds a note (R2). A plus code is not a name.
- An OTP request in production with no SMS provider answers 503; it never pretends a code
  was sent. A send BulkSMS refused or did not answer is a 503 too, and the code is burned.
- Google's app reviewers (ADR 0022): a fixed code is given only to `+27 099 NNN NNN`, a number no network can
  allocate. Never widen `isReviewPhone` to a range a person can hold, and never write the numbers or the code
  in the repository. A review account is matched only with the other one (`sameWorld`) and stops before a real
  shop, agent or passenger (`requireRealAccount`): a new kind of job needs one of the two.
- The BulkSMS request carries `to` and `body` and nothing else (ADR 0016's exception), is made once
  with a 5-second timeout and **no retry** (a retry is a second paid message), and nothing logs the
  text, the full number, the token or BulkSMS's `detail`. Its keys are `BULKSMS_TOKEN_ID` and
  `BULKSMS_TOKEN_SECRET`, from Secret Manager or the owner's git-ignored `apps/api/.env.local`; keys
  alone never switch it on (`SMS_PROVIDER=bulksms` does). No session sends a real SMS: the live test
  is the owner's (`scripts/sms-smoke.ps1`).
- The platform's daily SMS ceiling (AU-9) never reads an unset or unreadable `SMS_DAILY_CEILING` as
  "no limit" (default 500), and is taken by one conditional UPDATE on `SmsDailyCount`, never a
  count-then-insert. The portal is counted but exempt (it sends only to numbers with portal
  access); do not exempt the API.
- Terraform never receives a secret value or a database password; values go to Secret Manager
  with `gcloud` (`docs/deploy.md` step 6). The poster reader's Vertex AI region has no default:
  it decides where posters are processed (POPIA s72) and is the owner's to choose.
- Putting a version live is the owner's own run of `deploy.yml` ("go live", `scripts/go-live-gate.mjs`),
  in the browser. A session may start a `build` run when the owner asks; it never starts a go-live run
  or approves the `production` environment, even though the owner's `gh` sign-in on this laptop could.
- The database has no public IP (ADR 0009). Do not add one to reach it from a laptop or CI.
- No app role gets `DELETE`, or `UPDATE` on `LedgerEntry` or `AuditLog` (ADR 0012); the prune's
  role, `ride_prune`, may delete from the four sign-in tables, from `RateCounter` (rows whose
  window ended, reading only `resetAt`, never the key) and from `OnlinePeriod` (past 12 months, the owner's decision of 28 December 2026, never
  reading whose), and nothing else. The reminder
  job's role, `ride_remind`, reads named columns only (no name, phone, address, items or totals). No database
  connection on Cloud Run skips verifying the server: `connection.ts` throws instead. Do not add
  `sslmode=no-verify` or `sslaccept=accept_invalid_certs` back.
- No service-account key for FCM, and no `FIREBASE_SERVICE_ACCOUNT_JSON`: it signs with
  Application Default Credentials (threat model PU-2). Do not add `cert()` back for convenience.
- The owner's analytics page shows real numbers only: no demonstration page with made-up data (the owner's
  decision, 28 December 2026). A part without enough data says how much it has; do not lower a threshold in
  `ANALYTICS` or `FORECAST` to fill it. Counts under 3 are never shown, a place is a landmark and never an
  address, and errand orders are never counted (threat model AN-3).
- When drivers and riders are online is recorded only by `ride.note_online` (`OnlinePeriod`, migration
  `9u_online_periods`, OC-12): times, never a position. `ride_api` can call it and cannot read or write the
  table. Do not count an open period up to now: a phone that went quiet for 15 minutes ended when it was last
  heard from, because the switch stays on after someone closes the app. The history is for how many are
  online at which hour, never for ranking or paying a person.
- The prune never deletes a used refresh token before it expires (reuse detection needs it), a
  sign-in code inside the 24-hour send cap, or any audit row. Trips and GPS points are not pruned
  until the owner sets their retention.
- No model is trained below its data threshold (`scripts/train_eta_model.py` refuses under
  200 trips; `scripts/train_habit_model.py` under 200 customers with 8 weeks of orders).
- No reminder or personal suggestion without marketing consent, which starts off and only the
  customer turns on. At most one reminder a day (the `OrderReminder` unique key), none from 20:00 to
  06:00. "Popular now" never shows a count under 3. The R5 features are rules and counts and are
  labelled so (`basis` in every answer): do not call them AI or a model until one beats its rule
  (`docs/ai/customer-intelligence-plan.md`).
- Filing a report never pauses the reported operator; only an admin's hold on the report does
  (`pauseRefusal`, ADR 0011). Do not add an automatic pause: it hands the PL-4 adversary a switch.
  The hold covers customers and Errand Agents too (ADR 0021): a held customer starts nothing new.
- A block (ADR 0021) is private and only between two people who had a job: nothing tells the other person,
  names it or counts it, and an accept it stops answers as a job someone else took. It never stops a running
  job's buttons, only typed text and phone numbers. Event trips ignore blocks: do not match them by one, it
  would let one passenger keep a rival off the road. The pharmacist reports and declines, never blocks; a shop
  is reported, not blocked. Reporting and blocking stay two buttons, and neither does the other.
- The terms are asked for by the server (`requireTerms`, `requireMayStart` in `start-job.ts`), not only by the
  screen, before a new job or a message, never before a running job's next step. `/terms` stays marked a draft
  until the owner and an attorney approve it, and names no company form or number (there is no registered company).
- The plate reaches passengers and the share link only from `PLATE_WINDOW_HOURS` before
  departure (`vehicleNearDeparture`). A reporter sees "received" or "reviewed", never the outcome.
- The portal installs on a tablet from its manifest (`src/app/manifest.ts`) with **no service worker**:
  one that cached pages would leave a signed-in store's orders on the device after sign-out. Do not
  add one without a decision on what it may cache (never a signed-in page).
- The apps offer cash only. "Card" and "Wallet" were removed from booking and checkout: card needs
  a licensed provider that splits the payout (non-negotiable 2). Do not add them back as buttons.
  The portal shows no wallet balance either: there is no wallet to show.
- The pamphlets in this public repository never carry a real phone number or a WhatsApp QR code:
  they are placeholders, filled from the git-ignored `marketing/pamphlets/contacts.local.json` into
  the ignored `print/` (the owner's decision, 19 December 2026).
- A profile photo (`User.avatar`) is a face, so personal information. The person sees their own through
  `/api/users/photo`, which takes no id. The other person on a job sees it through `/api/job-photo`, which takes the
  job, only while it runs and only once an admin approved that very photo (the owner's decisions, 29 December 2026;
  threat model 5.10). `avatar` in a sign-in answer is a version, never the key; do not read it in `views.ts` or give
  the photo an address. Never on a waiting list, a share link or an event trip (a rival can take a seat to learn an
  operator's face), nor to a shop or the pharmacist. `ride_api` cannot approve (`ProfilePhotoCheck` is SELECT only);
  the portal does it through `ride.check_profile_photo` alone. A photo without `avatarForJobsAt` was given when the
  app said "only you see this": never show it, and do not backfill that column.
- No app screen shows anyone's full phone number, the person's own included: the last four digits at most
  (`maskPhone`, `apps/*/lib/phone.ts`); the owner's decision, 21 December 2026 (R11). Only the portal's
  admin-only pages show one. The API sends the other side's number only from `GET /api/rides/:id` and
  `GET /api/orders/:id`, while the job is active, for the call button (`{ dial: true }` in `views.ts`,
  off by default): do not add it to a list, an accept or a status change. `phone-on-screen.test.ts`
  reads every screen and fails the build. Do not add a voice provider before the owner accepts ADR 0018:
  ADR 0016's exception covers sign-in codes only.
- No screen shows a number the server did not send: the driver earnings screen once showed
  hardcoded zeros and a weekly payout, and profile menus listed items that did nothing. A feature
  that is not built is left off the screen, not mocked.
- The browser stand-ins in `tools/web-preview` throw in a production bundle. The web preview is for
  trying the apps on a laptop; the apps ship to phones only, and tokens on web live in
  sessionStorage. Do not make web a shipped target through them.
- A preview or production app build fails unless `EXPO_PUBLIC_API_URL` is an https address that is not a
  placeholder (`checkApiUrl` in `apps/*/app.config.js`). Do not loosen it to get a build through: set
  the deployed API's address as a variable in the Expo project (`docs/store-release.md`). Signing keys and the Maps key never go in the repository.
- The driver app asks Android for location only while it is open: no `ACCESS_BACKGROUND_LOCATION`,
  which no code used and Google Play reviews separately. Add it back only with a feature that needs
  it and Play's declaration (`docs/store-release.md` step 9).
- The poster reader's schema has no status, price or action field, and a reading never
  publishes an event or sets its venue (ADR 0008). Do not add one. Its accuracy is never claimed
  without answers recorded from a live run; until then the evaluation says it is not measured.
- Nothing posts to Facebook from code, and the post drafter's schema has one field, `text`
  (ADR 0008 addendum). A person approves every post, and the admin's own text goes through the
  same checker as a draft. Do not add a Graph API call or let approved text skip `postProblems`.
- An access token without `typ: "access"`, or older than 15 minutes, is refused: no fallback
  for the old 30-day tokens. A refresh token presented a second time revokes its whole family,
  with no grace window until `auth.refresh.reuse` rows show one is needed (ADR 0010).
- The portal's `script-src` has no `'unsafe-inline'`: scripts run by the request's nonce
  (`src/proxy.ts`), so every page renders per request (`connection()` in the root layout). Do
  not prerender a portal page or put a CSP back in `next.config.ts`: a prerendered page's
  scripts carry no nonce and the page never hydrates.
- `/api/health` is liveness and never touches the database; the database check is
  `/api/health/ready`, cached per instance (IN-11). Cloud Run's liveness probe stays on the
  former: a database outage must not restart every instance.
- Deleting an account needs a fresh SMS code, never only a session, and erases through
  `ride.delete_account` alone (ADR 0019). A new column that holds something about a person is erased in
  that function in the same change: `account-deletion.int.test.ts` searches every table for them. What a
  person is told is deleted and kept lives only in `@ride/db/account-deletion`. `/privacy` names no
  responsible party the owner has not set (`PRIVACY_*`) and says it is a draft until then.
- The support chat only shows help articles a person approved, word for word, or hands over to a
  person (ADR 0013). No model writes a reply: generated answers (RAG) are the owner's decision under
  non-negotiable 4, not a fix. The ask route reads APPROVED only and `ride_api` cannot write an
  article; an edit puts an approved article back to DRAFT. Questions are not stored; a ticket exists
  only when the person presses Send, and its text is encrypted.
- A product photo reaches customers only once an admin approves it: the store page lists APPROVED
  photos and `/api/product-photos/[id]` checks the state on every request. `ride_api` has SELECT only
  on `ProductPhoto`; nobody approves their own upload. The photo bucket is private (public access
  prevention enforced) and never gets `allUsers`; the local-disk store throws in production. A
  photo's type comes from its bytes, never its name. Do not add a public URL, a signed URL that
  outlives a removal, or an automatic approval.
- Billed Maps calls are limited per account (`chargeMaps`, `chargeSuggestion`, `chargePlace`), never per
  address, booking included; the arrival check makes one routes call per ride per minute and 30 per driver
  a day (RD-13). Each daily count stays at a quarter of the Google project's limit or less: raise the two
  together, never the account's alone, or one account stops everyone (`shared-limit.test.ts` holds it).
- The pharmacy's text, messages and script photo are health data (POPIA s26): encrypted, read only
  by the customer and the pharmacy's merchant (and one message of the pharmacist's by our team, only when the
  customer ticks to send it with a report: ADR 0021), never logged, audited by content or sent to analytics,
  and an errand's delivery `Order` carries no items or notes, so the rider reads only the customer's landmark
  for the door (`addressNote`, for the assigned rider, never in the waiting list; ADR 0017, ER-5). Every medicine question goes to the pharmacist; no model answers in R9 or R10.
- No route takes, holds or moves an errand's goods money: the deposit and the rest go to the Errand
  Agent's or pharmacy's own account, shown only to that errand's customer from when there is a deposit
  until the payee records the rest as paid, and the payee confirms each. An admin's close records that a
  deposit is due back from the payee; never write that it was refunded. A deposit is never R0: the agent
  prices what has no record first (`listDepositCents`; the owner accepted both rules on 22 December 2026, ADR 0017). Nothing is shopped or sealed before the deposit is confirmed. Store prices are
  never published as a list: the quote answers totals only, and `ride_portal` cannot read
  `ShopperPrice` or `ErrandItem`. Errand Agents are not riders: do not let `RIDER` into the shopper
  routes.
- A script photo has no public or signed URL; only the pharmacy's merchant opens it
  (`/dashboard/pharmacy/script/[id]`), an order needing one cannot be priced before the pharmacist
  records the check, and it and the order's text are deleted once the order is sealed, declined or
  cancelled: the pharmacy keeps prescription records, not us. Until the pharmacist confirms the law
  (question 25, pending in ADR 0017), the pharmacist approves every order in the portal, audited,
  applying the exclusion of Schedule 5, 6 and other controlled and cold-chain medicines at approval
  (never a medicine list we keep), and may require a call first. Errand Agent lists only for
  customers with `ErrandConfig.minCompletedJobs` completed rides or deliveries (question 22).
- An errand's push texts live only in `packages/db/src/errand-alerts.ts` and name no item, person, bank or
  pharmacy (ER-14). A new errand step adds its event there. No errand order goes to analytics. The pharmacy
  page prints no phone number: `CallCustomer` fetches it on the press, while the call is waiting.
- Only the owner of `User` (the migration job, and the `SECURITY DEFINER` functions) creates anyone but a
  customer or changes a role; `ride_api` updates seven columns of it and never the phone (migrations
  `9p_api_cannot_set_role`, `9t_profile_photos` and `9w_photo_on_jobs`, OC-6). A route that must change another column adds that column's grant alone.
- Rides and event trips have a switch each (`ServiceSwitch`, ADR 0024), off until the owner opens them in Settings. A new
  way to ask for either calls `requireService` first, before any billed call; a step of a running trip never does. A
  missing row is off. Do not default one to on, or hide a service on the screen alone.
- The delivery fee the app sends (`shownDeliveryFee`) is compared with the server's, never charged (ADR 0025). Do not drop the
  check to get an order through: it is what stops a customer paying for a distance no screen showed. The place goes in
  the quote's body, never its address.
- The portal's sign-in codes are its own (`portalOtpStore`, table `PortalOtpCode`, migration `9r_portal_sign_in_codes`,
  OC-8): `ride_api` gets no right on that table, and the portal never checks a code from `OtpCode`. Their key is the
  portal's session secret, which the API's service never reads.
- An admin's portal session needs `secondStep` (ADR 0023): `loadSession` refuses one without it. Do not add a way round
  the authenticator app, a "remember this browser" or a reset in the portal: a lost phone is a recovery code, then the
  owner's job (`docs/deploy.md` step 8b). `ride_api` gets no right on `AdminAuthenticator`, and no app role gets DELETE.
- `ride_portal` never gets a right on `Product.imageUrl` or UPDATE on `Product.storeId`, nor DELETE (OC-10): that
  column is public and would skip the photo approval, and a product nobody sells any more is taken off sale.
- A store owner never sets the delivery fee (OC-11): the rider's pay and our 30% come out of it, so a shop could
  offer free delivery at their cost. An admin sets it for a shop on its own; a complex sets it for its stores.
- `ride_portal` never gets INSERT on `User`: it adds a member only through
  `ride.register_member_user`, which refuses any role but DRIVER, RIDER and ERRAND_AGENT (ADR 0015, OC-1;
  ADR 0017), and a store's owner only through `ride.register_store_owner`, which writes the role itself (OC-7). It never gets INSERT on `Order` or `Delivery`: a sealed pharmacy order's delivery is made by
  `ride.dispatch_errand`, which refuses an errand that is not PACKED, and ended by
  `ride.close_errand_delivery`, which refuses one an admin has not closed. No role
  gets UPDATE on `FeeSchedule` or `Membership`: a fee change is a new version, and a member keeps
  the terms written at approval. A free month raises nothing; do not add a R0 or "waived" ledger row.
  The joining fee never counts towards the R500 limit; it gates going online instead. The running-cost
  and profit split of our 30% is a view over FEE_DUE and FEE_PAID (`REVENUE_SPLIT`): never a ledger kind.

---

## Architecture

| Component | Path | Local port | Notes |
|---|---|---|---|
| API | `apps/api` | 3000 | Next.js 16 route handlers. Request hook is `src/proxy.ts` (Next 16 renamed middleware), `/api` only |
| Public event pages | `apps/api/src/app/e` | 3000 | Server-rendered, headers in `apps/api/next.config.ts` (ADR 0005) |
| Merchant and admin portal | `apps/merchant-portal` | 3001 | Next.js 16, server actions. Request hook `src/proxy.ts` sets the nonce CSP (`src/lib/csp.ts`); installable from the browser (`src/app/manifest.ts`, icons by `scripts/make-app-icons.mjs`) |
| Customer app | `apps/customer-app` | — | Expo SDK 58, React Native 0.88, React 19.3.0 (exact). Named "Kasi Move", package `za.co.businessesblackbox.kasimove` (proposed, owner to confirm before the first Play upload) |
| Operator app | `apps/driver-app` | — | Drivers and scooter riders; same SDK. Named "Kasi Move Driver", package `za.co.businessesblackbox.kasimove.driver` (proposed) |
| Brand on screens | `apps/*/constants/brand.ts` | — | `BRAND`, `DRIVER_APP_NAME`, `AREA` ("Leeuwfontein & surrounds"); identical in both apps, kept so by `check-app-look.mjs`, which also holds the portal's copy (`apps/merchant-portal/src/lib/brand.ts`) to them. The next township is a change to `AREA` |
| App artwork | `marketing/brand/kasi-move/*.svg`, `scripts/make-app-icons.mjs`, `apps/*/assets/images/` | — | Icon, adaptive and themed icon, splash, favicon, notification icon and the Play listing icon, drawn from a mark; the customer app's is "the K route" (the owner's choice, 22 December 2026: `docs/ui/kasi-move/new-look/src/app-icons.mjs` writes its SVGs and the wordmark's outlines), the portal wears it too since round 5 (choice A, 23 December 2026; `marketing/brand/kasi-move/portal/` keeps its former icon, not rendered). The driver app wears it on live green, its route starting at a steering wheel (the owner's choice, 28 December 2026), over the same splash; `driver/mark.svg`, the pamphlets' mark, is what the Play banners still draw. PNGs rendered with sharp (from Next.js) and committed. Google Play's words are in `docs/store-listing.md` and its banners come from `scripts/make-play-banners.mjs`. Mock-up: `docs/ui/kasi-move/` |
| Android builds | `apps/*/eas.json`, `apps/*/app.config.js`, `docs/store-release.md` | — | `preview` (APK) WIRED: both apps built on Expo from 23 December 2026, opened on an emulator; on the owner's phone (26 December) an earlier Kasi Move build (339aa6c6, of 23 December, without the terms screen) signed in by SMS and drew the map; `development` and `production` (AAB) CONFIGURED, never built. The Expo projects `@kasimove/kasi-move` and `@kasimove/kasi-move-driver` exist (23 December 2026; `owner` and `extra.eas.projectId` in each `app.json`); each app has its Android signing keystore on Expo (never delete one: updates need it); no Play account does. `preview` points at the live API through a variable in each Expo project (its address stays out of this public repository), `production` still at a placeholder; the Android Maps key `maps-android` is a variable in both Expo projects, limited to the Maps SDK for Android and these two apps' package ids and certificates (`docs/store-release.md` step 4). A preview or production build fails in `app.config.js` unless `EXPO_PUBLIC_API_URL` is https and not a `.invalid` placeholder |
| Database | `packages/db` | — | Prisma 7, Postgres schema `ride`, migrations in `prisma/migrations`. Group roles `ride_api`, `ride_portal` and `ride_prune` with per-table grants (`8_db_roles`, ADR 0012) |
| Database connection | `packages/db/src/connection.ts`, `packages/db/scripts/migrate-job.ts` | — | `@ride/db/connection`: verifies Cloud SQL's server CA, IAM sign-in for the services; the migration job's entry point, with a verifying tunnel for Prisma's engine |
| Shared crypto and audit | `packages/db/src/{crypto,audit}.ts` | — | `@ride/db/crypto`, `recordAudit` |
| Mobile sessions | `packages/db/src/refresh.ts`, `apps/*/lib/session.ts` | — | 15-minute access token, rotating refresh token kept as a keyed hash (ADR 0010) |
| Reports and plate window rules | `packages/db/src/reports.ts` | — | `@ride/db/reports`, pure; the portal decrypts report notes, so it needs `FIELD_ENCRYPTION_KEY` |
| Maps | `packages/maps-service` | — | Google Routes and Places (New), server key only. Reverse geocoding names the phone's position for the pickup (`namePoint` in `apps/api/src/lib/maps.ts`, R2) |
| Delivery place | `apps/customer-app/{components/DeliveryPlace.tsx,hooks/useDeliveryPlace.ts,lib/place.ts}`, `packages/maps-service/src/native/{AddressAutocomplete,PinMap}.tsx` | — | One behaviour for the store checkout, the Errand Agent and the pharmacy: the phone's position, or a place searched and then pointed to on a map that zooms (the pin stays still, the map moves). Every location field has a red cross while it holds something; it also drops a name or place still being looked up |
| Sign-in SMS | `packages/db/src/{otp,sms-bulksms}.ts`, `packages/db/scripts/sms-smoke.ts`, `scripts/sms-smoke.ps1` | — | ADR 0016. BulkSMS.com transport (`SMS_PROVIDER=bulksms`, `BULKSMS_TOKEN_ID`, `BULKSMS_TOKEN_SECRET`; secrets `bulksms-token-id` and `bulksms-token-secret`), WIRED since the owner's live test of 23 December 2026 (gaps item 24): three codes reached a phone from the live API and the fourth was refused. Signing in with one is not tried yet. The platform's daily ceiling (`SMS_DAILY_CEILING`, default 500, AU-9) in `SmsDailyCount` (migration `9j_sms_daily_ceiling`); the log alert "Sign-in codes are not being sent" (`infra/gcp/monitoring.tf`) |
| Push | `packages/push-service` | — | Expo and FCM. FCM signs with Application Default Credentials, never a key (PU-2); off unless `FCM_ENABLED=true` |
| Alerts at every step | `packages/db/src/{step-alerts,order-moves}.ts`, `apps/api/src/lib/{arrival,rider-near}.ts` | — | `@ride/db/step-alerts` holds the words of every ride, order, delivery and event-trip push, for the API and the portal: no person, address or number, sentence case, no emoji (`step-alerts.test.ts` fails the build). `@ride/db/order-moves` sends an order step's alerts and cancels an order through `ride.cancel_order` (migration `9l_cancel_order`). The rider at the store and near the door come from their position, by straight-line distance, never a Maps call. CONFIGURED: no push has reached a phone yet. A departure reminder is PLANNED (it needs a schedule) |
| Product photos | `packages/db/src/{photos,photo-store}.ts`, `apps/api/src/app/api/product-photos`, `apps/merchant-portal/src/app/dashboard/{products,photos}`, `apps/merchant-portal/src/lib/photo-actions.ts`, `apps/customer-app/components/ProductPhotos.tsx`, `infra/gcp/photos.tf` | — | Backlog R3. `@ride/db/photos` checks type from bytes, 2 MB, strips EXIF/XMP; `@ride/db/photo-store` is the interface: local disk in development (`.photo-store/` at the root, `PHOTO_STORE_DIR`; refuses production), Cloud Storage with ADC when `PHOTO_STORE=gcs` and `PHOTO_BUCKET` (CONFIGURED, never written to a real bucket). Up to 5 per product, each waits for an admin. Demo photos: `packages/db/prisma/demo-photos/make_photos.py` |
| Profile photos | `apps/api/src/lib/profile-photo.ts`, `apps/api/src/app/api/users/photo`, `apps/*/components/ProfilePhoto.tsx`, `apps/*/lib/profile-photo.ts` | — | Take, choose, change or remove a photo on the profile (an Errand Agent's is on their list page). Reuses `@ride/db/photos` and `photo-store`, key `people/<user id>/…` in `User.avatar` (migration `9t_profile_photos`, a CHECK holds it to the person's own folder). The apps cut it to 512 px (`expo-image-manipulator`) and hold it in memory. `removePhotoFile` deletes files for this and for account deletion. The two app files are identical copies (`check-app-look.mjs`) On a running job the other person sees it (`readJobPhoto`, `/api/job-photo`, `PersonFace`), once an admin has approved it on `/dashboard/profile-photos` (`ProfilePhotoCheck`, migration `9w_photo_on_jobs`); `/api/users/photo/standing` tells the person where that stands |
| Service switches | `packages/db/src/services.ts`, `apps/api/src/lib/services.ts`, `apps/api/src/app/api/services`, `apps/*/context/ServicesContext.tsx`, `apps/merchant-portal/src/lib/service-actions.ts` | — | ADR 0024, migration `9x_service_switches`. Rides and event trips, open or closed to customers; the apps ask when they are opened and remember the last answer. The demo seed and the integration suite turn both on |
| Delivery distance | `packages/db/src/delivery-distance.ts`, `priceDistance` in `apps/api/src/lib/delivery.ts`, `apps/customer-app/components/DeliveryFeeQuote.tsx`, `saveDistanceAction` in the portal | — | ADR 0025. No extra up to 3 km, R5 a km after, none past 6 km: settings in `DeliveryDistance`, one row. Orders and errands |
| Pruning | `packages/db/src/prune.ts`, `packages/db/scripts/prune.ts`, `infra/gcp/prune.tf` | — | `@ride/db/prune`. Nightly Cloud Run job on the migration image, started by Cloud Scheduler; deletes expired sign-in codes and refresh tokens past retention and rate counters whose window ended, one `maintenance.prune` audit row per run |
| Online times | `packages/db/prisma/migrations/9u_online_periods`, `apps/api/src/lib/online.ts` | — | The owner's decision, 28 December 2026. `noteOnline` runs when a driver or rider switches, reports a position or asks for work; Google's reviewers are left out. A driver who navigates in another app goes quiet, so time on a job is read from the job. Deleting an account deletes them (a trigger on `User.deletedAt`). `online-periods.int.test.ts` |
| Shared rate limits | `packages/db/src/rate-counter.ts`, `apps/api/src/lib/shared-limit.ts` | — | `@ride/db/rate-counter`: a fixed-window counter in Postgres (`RateCounter`, migration `9h_rate_counters`, ADR 0012 addendum), one upsert per hit, so a limit holds across Cloud Run instances. Counts four Maps limits per account a day (40 routes, travel times and geocodes, 75 suggestions, 30 place lookups, 30 arrival checks a driver; settings `MAPS_…_PER_DAY`, Terraform `maps_account_daily_limits`; not counted for the development stand-in) and the sign-in requests per address (`signInAddressLimit`). The in-memory limiters in `rate-limit.ts` stay as burst filters; that module must not import the database, because the proxy imports it |
| Analytics | `packages/analytics` | — | BigQuery, pseudonymised; no-op when unconfigured |
| Poster reader | `packages/poster-reader` | — | Gemini on Vertex AI, CONFIGURED (no region chosen, never run); off unless `POSTER_READER_*` are set (ADR 0008). Evaluation in `eval/` (live run in `eval/promptfoo/`, run with `npx` at an exact version, never installed), model card beside it. Also drafts the Facebook post (`src/post-*.ts`), behind its own switch `POST_DRAFT_ENABLED` |
| Support chat | `packages/help-desk`, `apps/api/src/lib/support.ts`, `apps/api/src/app/api/support`, `apps/*/app/help.tsx`, `apps/*/components/ui/HelpAvatar.tsx`, portal `/dashboard/help` and `/dashboard/support` | — | Shows an APPROVED `HelpArticle` word for word or hands over to a `SupportTicket` (ADR 0013, migration `9f_help_support`). BM25 WIRED; a Vertex AI embedding retriever CONFIGURED behind `Retriever`, off unless `HELP_RETRIEVER=vertex`. Evaluation `npm run eval -w @ride/help-desk` in CI, card `docs/ai/support-chat.md`. Seed articles `src/seed-articles.ts`, APPROVED in the demo seed only |
| Account deletion and privacy policy | `packages/db/src/account-deletion.ts`, `apps/api/src/app/{privacy,delete-account}`, `apps/api/src/app/api/account`, `apps/*/app/delete-account.tsx`, `apps/api/src/lib/privacy.ts` | 3000 | ADR 0019, migration `9o_delete_account`, threat model AD-1 to AD-5. The two app screens are the same file. A changed policy needs a new `POLICY_UPDATED` (`privacy.test.ts`) |
| Reports, blocks and terms of use | `packages/db/src/{reports,report-ops,blocks,terms}.ts`, `apps/api/src/lib/{reports,blocks,job-people,start-job,terms}.ts`, `apps/api/src/app/terms`, `apps/api/src/app/api/{blocks,terms}`, `apps/*/components/{TermsGate,PersonActions}.tsx`, `apps/*/app/{report,blocked}.tsx` | 3000 | ADR 0021, migration `9q_reports_blocks_terms`, threat model MS-1 to MS-8. One report system for rides, trips, orders and errands. The app files are identical copies, held by `check-app-look.mjs`; the reasons offered are held to the server's by `terms.test.ts`. Changed terms need a new `TERMS_VERSION`, and everyone is asked again |
| Tracing | `packages/telemetry` | — | OpenTelemetry to Cloud Trace over OTLP (`telemetry.googleapis.com`); off unless `CLOUD_TRACE_ENABLED=true`. Registered from each app's `src/instrumentation.ts` |
| Infrastructure | `infra/gcp` | — | Terraform, **first apply 22 December 2026** (project `community-ride-prod`, state in `backend.tf`'s bucket): budget, services, accounts, WIF, network, secret containers, BigQuery, Artifact Registry, photo bucket. **Since 23 December 2026:** Cloud SQL (ADR 0009), Cloud Run (API, portal, migration and prune jobs), the uptime check and two alerts. The prune's timer is in `europe-west1` (`scheduler_region`): Cloud Scheduler is not offered in `africa-south1` |
| Deploy | `.github/workflows/deploy.yml` | — | The variables and the `production` reviewer are set, WIRED: on 23 December 2026 it built, scanned and signed the images, migrated, tested the new versions without traffic and moved all traffic to them (run 51304539114, "deployed digest equals built digest" for both). A roll-back has not been exercised. Since ADR 0020 it takes two runs, `build` and the owner's `go live`, WIRED: gone live that way on 23 December (run 51362819219) and on 26 December 2026 (run 51977080598, commit `ba5ce47`, the version that is live). Pushes to `main` skip it until `DEPLOY_ENABLED` is `true`, and then only build. Runbook: `docs/deploy.md` |
| First admin | `packages/db/src/first-admin.ts`, `packages/db/scripts/first-admin.ts` | — | `@ride/db/first-admin`: the only way an admin is made, run once by the owner on a new database with the migration job's image (`docs/deploy.md` step 8a, threat model OC-6). Refuses while an admin exists; corrects a mistyped number only until that admin has signed in |
| Admin's second step | `packages/db/src/{totp,admin-authenticator}.ts`, `packages/db/scripts/reset-admin-authenticator.ts`, `apps/merchant-portal/src/lib/{second-step,security-actions}.ts`, `apps/merchant-portal/src/app/dashboard/security` | — | ADR 0023, migration `9v_admin_authenticator`, threat model OC-9. After the SMS code an admin shows a code from an authenticator app; the first sign-in sets it up. Between the steps a signed ticket (`signPortalTicket`, ten minutes) says what was proved. Tests of a signed-in admin start from `adminWithApp` in `portal-harness.ts` |
| Images | `apps/api/Dockerfile`, `apps/merchant-portal/Dockerfile`, `packages/db/Dockerfile` | — | Built from the repo root; the last runs the migration job, the prune and the first admin |
| ML | `scripts/train_eta_model.py`, `scripts/train_habit_model.py` | — | Wait for 200 trips, and 200 customers with 8 weeks of orders; the second's refusal is tested in CI (`scripts/tests/`) |
| Errands (R9, R10) | `packages/db/src/{errands,errand-ops,errand-alerts}.ts`, `apps/api/src/lib/{errands,errand-create,errand-alerts}.ts`, `apps/api/src/app/api/errands`, `apps/api/src/app/api/shopper/account`, `apps/customer-app/app/errand`, `apps/driver-app/app/shopper`, portal `/dashboard/pharmacy` and `/dashboard/errands` | — | ADR 0017, migration `9k_errands`, threat model ER-1 to ER-14. "Errand Agent" (`SHOPPER_SERVICE` in `constants/brand.ts`): role `ERRAND_AGENT`, joined through Members on its own `FeeSchedule` plan (R300, R100 a month). One `Errand` per list or pharmacy order; its delivery is an ordinary `Order` and `Delivery` made by `ride.dispatch_errand`, so dispatch, the handover code and the rider's fee are reused. Goods money goes straight to the agent or pharmacy (`PayeeAccount`, encrypted). Step-1 estimate from `ShopperPrice`; steps 2 and 3 PLANNED. What waits on the pharmacist is `pharmacyTasks` (`errands.ts`): the pharmacy page, the menu's count and the overview read it (`apps/merchant-portal/src/lib/pharmacy-desk.ts`). Settings `ErrandConfig` (R10, R14 from 3 stores, R10 pharmacy fee, R600 limit, 50% deposit) |
| Owner's analytics | `packages/db/src/{analytics,forecast}.ts`, `apps/merchant-portal/src/app/dashboard/analytics`, `apps/merchant-portal/src/components/analytics` | — | The owner's approved sample, 28 December 2026. Rides or deliveries over 8 weeks from Postgres: when, where and why requests are lost, what to do (a rule), returning customers, a two-week forecast and our share's range. The forecast (`demand-poisson-v1`, `docs/ai/demand-forecast.md`) refuses under 8 full weeks and gives way to "same as last week" when that misses by less. The older BigQuery page is `/dashboard/analytics/warehouse` |
| Owner's console (R6) | `packages/db/src/{membership,members,owner}.ts`, `apps/merchant-portal/src/app/dashboard/{owner,members,fees}`, `apps/merchant-portal/src/lib/{member-actions,member-forms,offer}.ts`, `apps/api/src/lib/membership.ts` | — | Joining and administration fees as ledger events (`JOINING_FEE_*`, `ADMIN_FEE_*`), the normal plan as `FeeSchedule` versions, offers as `Promotion`, terms copied to `Membership` at approval (migration `9i_membership_fees`, ADR 0015). Going online needs the joining fee paid. `raiseAdminFees` is idempotent per member and month, run from the Fees page; its schedule is PLANNED. Dashboard and three insights are counts and rules (`@ride/db/owner`). Capabilities in `lib/access.ts` (`can`), ADMIN holds all |
| Adding stores | `packages/db/src/stores.ts`, `apps/merchant-portal/src/app/dashboard/stores`, `apps/merchant-portal/src/lib/store-{actions,form}.ts` | — | An admin adds a store with its owner's sign-in (migration `9m_register_stores`, threat model OC-7). Its kind (`STORE_KINDS`, the customer app's tiles) is the name of its first shelf, a `StoreCategory`: the stores list finds a store by it, and a product on no shelf is never shown, so a products page must give each product one. "Other" has no tile. The kind Pharmacy never sets `isPharmacy`. It starts closed and hidden; an admin shows it once it has something on sale. One login per business: a second shop for an existing owner needs a tick, and a pharmacy's login takes no other shop. PLANNED: a partner pharmacy, and turning a customer's account into an owner's |
| A store's products | `packages/db/src/products.ts`, `apps/merchant-portal/src/components/ProductForms.tsx`, `apps/merchant-portal/src/lib/product-{actions,form}.ts` | — | A store adds, changes and takes products off sale on `/dashboard/products`; an admin does it for any store on `/dashboard/stores/[id]` (capability `stores.products`; migration `9s_store_products`, threat model OC-10). A new product is on sale at once, on the store's first shelf; a store marked Other gets a plain one (`PLAIN_SHELF`). Stock is optional, and an edit never puts back what an order took (`stockSeen`). `store-products.int.test.ts` goes from a new store and a new rider to a delivered order with no fixture product |
| A store's details, and the order sound | `editStore` (`packages/db/src/stores.ts`), `apps/merchant-portal/src/components/{StoreDetailsForm,OrderSound}.tsx`, `apps/merchant-portal/src/lib/chime.ts` | — | A store owner corrects the address, place, hours, smallest order and description on `/dashboard/store`; an admin does it for any store, with a stand-alone shop's delivery fee, on `/dashboard/stores/[id]` (capability `stores.edit`, threat model OC-11). A place is one field, as a map copies it. A new order rings on every portal page, and again each minute until it is accepted; a browser stays silent until the page is tapped once, and the button says so |
| Customer intelligence (R5) | `packages/db/src/{habits,suggest,remind}.ts`, `apps/api/src/lib/intelligence.ts`, `apps/api/scripts/send-order-reminders.ts`, `apps/customer-app/components/Suggestions.tsx` | — | Rules and counts, never called AI: the reminder (`habit-rule-v1`), Popular now, You might like, the usual weekday ride. Marketing consent `User.marketingConsentAt`, off by default, every change audited. The job runs as role `ride_remind` (migration `9e_customer_intelligence`), off unless `REMINDERS_ENABLED=true`; its schedule is PLANNED. Plan: `docs/ai/customer-intelligence-plan.md` |
| Look | `apps/*/constants/theme.ts`, `apps/*/components/ui`, `apps/driver-app/components/OperatorKit.tsx`, `apps/merchant-portal/src/app/globals.css`, `scripts/check-app-look.mjs` | — | One palette, type, size, depth and motion scale with measured contrast; shared components (Button, ListRow, Sheet, Skeleton, EmptyState, `Alert` and more). theme.ts and components/ui are identical copies in both apps, and `check-app-look.mjs` (CI lint job) fails on a difference or on any colour literal outside theme.ts. The portal's tokens are Tailwind `@theme` names by role (`text-muted`, `border-line`, `bg-brand`); its shell is a top bar and slide-over menu below `md`, a rail of labelled stops for tablets (`md` to `xl`) and a sidebar from `xl`, all on one green ground with the page as a light sheet on it (round 5, `docs/ui/portal-round-5/README.md`). Motion: `components/ui/Motion.tsx` (apps) and the keyframes in `globals.css` (portal). Review and screenshots: `docs/ui/README.md`, round 2: `docs/ui/round-2-direction.md` |
| Customer app's new look | `apps/customer-app/components/{brand,TabBar,StoreFront,ShopFront,Tracking,DeliveryPlace,Stepper,Picture,ProductPhotos}*`, `context/{Basket,Splash}Context.tsx`, `app/product/[id].tsx`, `lib/{stores,open-product}.ts`, `constants/{pictures,fonts}.ts` | — | The K route logo, the opening (`components/brand/Splash.tsx`: from the whole K, down its route and back, on the drawing thread), the faded township behind every page (`components/brand/{PageGround.tsx,scenes.ts}`), the green ground, awnings, the tab bar as a route. A basket is per store, in memory, emptied when the person changes. A store, the Errand Agent and the pharmacy share `ShopFront` (`ShopPage` for a form behind one); an order and an errand share `Tracking` (status, code, steps). The 20 pictures are our own 3D renders (scripts in `marketing/brand/kasi-move/3d/`), one named file each in `assets/images/look/`: a new file under the same name shows with no code change (`constants/pictures.ts`, `require.context`), and a missing one falls back to our own drawing or an icon. `check-app-look.mjs` refuses another name or a file over its weight. Headlines are Geist ExtraBold (`assets/fonts`, 25 KB, Latin only); all other text is the phone's own font |
| Driver app's new look | `apps/driver-app/components/{OperatorKit,JobKit,GreenTop,OwedMeter,MovingVehicle,RiderHome}.tsx`, `apps/api/src/lib/earnings.ts`, `apps/api/src/app/api/operators/me/earnings` | — | The customer app's logo, splash, tab bar, font and nine of its pictures as identical copies (`check-app-look.mjs`), with screens of its own: one switch to go online, a job card, and a job as three stops with one action each. One app for `DRIVER`, `RIDER` and `ERRAND_AGENT`. The bars on Earnings are `GET /api/operators/me/earnings`: 7 South African days and 30 days, sums of finished jobs, never what is owed (that is the ledger's). `MovingVehicle` moves the 3D pictures |
| Browser preview | `tools/web-preview`, `apps/*/metro.config.js` | 8081, 8082 | `npx expo start --web`; Metro swaps expo-secure-store and react-native-maps for stand-ins on web only. Guide: `docs/demo-guide.md` |

## Conventions

- **The owner works in PowerShell on Windows.** Commands handed to him are PowerShell: `;`
  not `&&`, `$env:VAR = "x"`. Git Bash is for scripts.
- **Line endings are LF** (`.gitattributes`). A working copy checked out before that rule can
  still hold CRLF; scripted edits must cope with both.
- **Schema changes are migrations**, never `db push`. The generated client is not committed;
  turbo runs `prisma generate` first.
- **A migration that adds a table grants it** to `ride_api`, `ride_portal`, `ride_prune` or `ride_remind` in the same file,
  or adds it to `NO_APP_ACCESS` in `db-roles.int.test.ts` (ADR 0012). A new query on a table an
  app could not touch needs a grant too: the API's show up in the integration suite, which runs
  every route as `ride_api`; the portal's do not.
- **Demo data, workflows and tests are realistic** (the owner's rule, 23 December 2026): before adding one,
  ask whether it could happen in life. Each business has its own login, and the pharmacy's is never shared:
  Pharm24 is the pharmacist's alone (`+27 81 000 0002`), because its orders are health data. One owner with
  several shops is a real case and stays covered (`+27 81 000 0001`).
- **Tests never reach the network.** `apps/api/src/test/setup.ts` stubs `fetch`; libraries
  with their own HTTP stack (the BigQuery client) are replaced by injected stand-ins.
- **Tests that need Postgres use a throwaway Docker container on 127.0.0.1** and refuse any
  other host. The root `.env` points at a real Supabase database: never migrate, seed or test
  against it.
- **Deploy:** `deploy.yml` deploys by digest only, from `main` only, after a signature check,
  with migrations run first as a Cloud Run job. Migrations must be safe for the code already
  running: a roll-back moves traffic, it never undoes a migration. Terraform ignores the image
  and traffic of the services after creation, because the workflow owns them.
- **Actions minutes** (ADR 0020): `scripts/ci-scope.mjs` lets a change of notes and pictures only skip the
  tests, and rebuilds the images only when a file that shapes them changed; `deploy.yml` builds and scans
  them all before anything goes live. A new kind of file that shapes an image is added there.
- **CI:** `ci.yml` (lint, the apps' look check, the required-checks check, type-check, test, build, Terraform validate, the three image builds) and
  `security.yml` (Gitleaks full history, the npm audit gate, Checkov, CodeQL). Every action
  is pinned to a commit and the API image to a digest. Accepted advisories live in
  `security/audit-exceptions.json` with an expiry; accepted Checkov findings are skipped
  inline in the Terraform with their reason; reviewed Gitleaks false positives are listed by
  fingerprint in `.gitleaksignore`.
- **Git:** Conventional Commits; cite the PRACTICES rule ID a change follows; every change
  reaches `main` through a pull request whose checks ran (DSO-1). Since 6 December 2026 GitHub
  enforces it: `main` is protected with twelve required checks (the CI and Security jobs, the
  three "Images build" jobs among them), not strict (a branch need not be up to date with
  `main`), no force pushes or deletion; admins can override and no review is required.
  Auto-merge is allowed. Evidence: the repository settings
  (`gh api repos/machetheDM/community-ride-app/branches/main/protection`), recorded on
  19 December 2026 in `docs/security/branch-protection.json` (how to refresh it:
  `docs/security/branch-protection.md`).
- **Group-trip concurrency:** any change to which requests sit in an OPEN trip takes the pool's
  advisory lock (`lockPool`), then the operator's row lock; trip status changes are conditional
  writes. Keep that order, or two locks can deadlock.
- **Inside an interactive transaction, query one at a time.** `Promise.all` over `tx` overlaps
  queries on one pg connection (pg warns, and v9 will refuse).
- **The poster reader's prompt and schema carry a version** (`PROMPT_VERSION`,
  `packages/poster-reader/src/fields.ts`). Change either and bump it: answers recorded for the
  old version stop counting, and accuracy needs a new live run. The post drafter's are
  `POST_PROMPT_VERSION` in `src/post-fields.ts`, the same rule.
- **The support chat's threshold and articles carry numbers**: changing `MIN_CONFIDENCE`, the
  tokenizer or a seed article changes the evaluation; run `npm run eval -w @ride/help-desk` and put
  its table in the pull request. Choose the threshold on dev questions only, and never lower a floor
  to pass. A seed article states facts from the code: change it with the code it describes.
- **Phone tests** (`docs/phone-testing.md`): `scripts/phone-test.ps1 -Center "lat,lng"` sets up a
  local database (`ride_phone` in the `community-ride-db` container), seeds the demo around the
  testers (`packages/db/prisma/seed-near-center.ts`) and prints each window's command; the apps run
  in Expo Go on the laptop's Wi-Fi. `node scripts/rehearse-phone-flows.mjs <api>` runs all three
  lanes through the API first and must end 51 of 51.
- Next.js 16 differs from older versions: read `node_modules/next/dist/docs/` before using
  an unfamiliar API.
- **The look:** colours come from `constants/theme.ts` (apps) or the `@theme` tokens in the
  portal's `globals.css`, never a new hex or a Tailwind hue class. Black (`ink`) is the one main
  action on a screen, brand green marks state, warm greys are surfaces. No emoji.
  The portal's look since round 5 (the owner chose "A, Green counter", 23 December 2026; four rules changed
  with it, all held by `check-app-look.mjs`): the `deep` green ground with its one soft light is the menu and
  the top of every page, drawn only by `PageHeader` and the sign-in page, and it replaces the black feature
  panel; `spark` also marks how many wait (`CountBadge`); our 3D renders and Geist ExtraBold are used there
  (headings and large figures only). Overview and Orders show what the business sells
  (`lib/business-kind.ts`: the pharmacy mark, then the customer app's five category words; a parcel for several
  kinds or none), a scooter only where it means delivery, and sign-in the goods with the scooter whole behind
  them (the owner's decision, 23 December 2026). They are decoration, never a product's picture. Its logo
  outlines, font and renders are byte-for-byte copies of the customer app's, but for the larger kota, fashion
  and hardware. Accept on the board and one button on the overview stay `ink`.
  The customer app's new look (the owner's five decisions, 22 December 2026; `check-app-look.mjs` holds
  the ones it can): `deep` is the ground of the splash, the welcome screen, the top of home, the tab bar
  and the basket bar, and on green a button is white. `live` marks three things, the route, the tab you
  are on and your location, and in the driver app being online; what sits on it is ink. `spark` (yellow) is a small mark only, the light in
  the logo's home and the basket's count: never a field, a button or a word. The one gradient is the soft
  light on that green ground (`components/brand/DeepGround.tsx`) and in the app icon's artwork.
  No page of the apps is plain (the owner's request, 29 December 2026): its first child is `PageGround`, or the
  page is wrapped in `OnGround`, with the scene that fits (`homes`, `shops`, `road`, `gather`). Faded only: words pass
  over it, so `traceFar`, `traceNear` and `traceRoute` hold 4.5:1 under them (not `warn`: a warning stands on a card).
  `check-app-look.mjs` fails a plain page and a tone too dark. A page with a live map keeps its map.
  Since round 3 (19 December 2026) blur and translucency are part of the look: over a map, panels
  are `FrostPanel` (expo-blur, `color.frost` with a `frostEdge` bevel, text contrast measured at the
  worst case), and where no live map shows, `MapCanvas` draws an abstract town. Pictures of vehicles
  are our own drawings (`VehicleArt`) or our own 3D renders (Blender, `marketing/brand/kasi-move/3d/`),
  never photographs or traces (the owner's decision, 22 December 2026). The renders fill the slots in
  `constants/pictures.ts` (welcome, banners, tiles, vehicle types, six objects); a different picture in a slot that is
  not a vehicle needs the owner's approval. A product never gets one: it shows its store's own approved photo or "No photo yet" (`ProductPicture`). The destination pin is `color.pin`
  and nothing else; captions under addresses are `type.caps`.
  A portal page has one dark field, its green top; on it a button is white and small text is
  `on-deep` or `on-deep-muted` (AA). `check-app-look.mjs` fails a second dark field.
  The portal's cards and panes are blended, not flat (the owner's words, 23 December 2026: "avoid one color
  painting of the background color of cards, panes etc, make them stylish, blending and respecting the color
  theory principles"; they chose "Richer" of two strengths). The approved blends are the `--blend-*` tokens in
  `globals.css`, listed in `check-app-look.mjs` with the text that sits on each: any other gradient, an unlisted
  name, or text under 4.5:1 at any stop fails. Wear one through its class (`s-plain`, `s-lead`, `btn-main` ...)
  or `Card`'s `surface`: one or two cards lead a page, the rest are `plain`. Tinted cards deepen small grey text and
  amber by a step themselves. No live blur, no moving background. The apps' rule is unchanged: one gradient.
  Screens build from `components/ui` rather than styling their own buttons, rows and empty
  states (a trip is a `RouteCard`, grouped rows a `ListGroup`, a page is `surface` with white raised
  cards); a change to a shared component is made in both apps' copies at once
  (`node scripts/check-app-look.mjs`). Anything a thumb presses is 44 points or more; every list
  has a loading state that is not its empty state. Motion is short (120 to 320 ms, one curve) and
  honours reduce motion: in the apps build it from `Rise`, `StepSwap`, `SlideUp` and `PressScale`
  (`components/ui/Motion.tsx`, which check `useReduceMotion()`), never a bare `Animated` call; in
  the portal from the `page-enter`, `sheet-enter`, `press`, `lift` and `count-pop` classes and React's
  `<ViewTransition>` (a card that changes column travels there), which `prefers-reduced-motion` stops.
  The portal has no animation library and needs none: ask before adding one. Three moments are longer (22 December 2026): the opening (2.5 s and a
  0.46 s lift, played in full on a clock that a late frame cannot skip; a tap makes it four times as fast), a card opening into its page (400 ms, `useTravel`) and an item
  flying to the basket (480 ms, `useFly`). `useStay` is a row that follows the scroll and stops beside a
  floating back button; it has no time of its own. The last two hold up no tap: the count changes first and the
  picture follows. In the driver app the 3D pictures move too (the owner's idea, 28 December 2026, `components/MovingVehicle.tsx`):
  the vehicle drives in when you go online (700 ms) and its engine turns over for a second in every six while you wait, the car or
  parcel travels to the step you are on (900 ms), and the picture lands when a job is done (720 ms). A movement there says something;
  do not add one that only decorates. Only transform and opacity move, on the native thread. The portal is designed for a tablet either way round (768 to
  1280 px): on a finger every control is 44 px (`pointer: coarse` in `globals.css`). Before and
  after screenshots and the review: `docs/ui/`.

## Footguns found the hard way

- A push about a delivery carries `orderId` as well as `deliveryId`: the rider's screen is `/delivery/<order id>`. Until
  28 December 2026 it opened with the delivery's own id and found nothing. A push about a job not taken yet opens Home.
- An SVG gradient's id is shared by the whole page in a browser, so a hidden tab's `soft-light` painted the visible one
  with nothing. `DeepGround` names its own with `useId()`; do the same for any new `Defs`.
- A store's order is cancelled only through `cancelOrder` (`@ride/db/order-moves`), never by setting
  the status. Until 22 December 2026 a cancel left a rider's delivery ASSIGNED for good, so that rider
  was refused every other job, and a cancel from the portal never gave the stock back.
- `packages/push-service/src/index.ts` once held raw NUL bytes, so git called it binary and
  no pull request showed its changes. Use the `\u0000` escape.
- The seed referenced fields that did not exist and had never run against the schema. Run it
  against a throwaway database after any schema change.
- An analytics test reached Google's metadata server behind the fetch stub and crashed Jest
  after teardown.
- Docker Desktop is not always running; start it before the database tests.
- Gitleaks 8.30's `[[allowlists]]` did not match as documented; `.gitleaksignore`
  fingerprints did.
- `PRACTICES.md` has no TST rule: cite only IDs that exist (ALL, ML, DSO, DS, SEC, ARC).
- Prisma's schema engine (`prisma migrate`) cannot verify Cloud SQL's certificate: strict mode
  fails with "IP address mismatch" (it names the instance, not the IP), and every other mode
  checks nothing. The migration job runs it through `migrate-job.ts`'s verifying tunnel.
- Prisma applies migrations in the text order of their folder names: `10_…` ran between `1_…` and
  `2_…`. The fee migration is `9a_platform_fee_30`, group rides are `9b_ride_passengers`, the delivery
  fee by items is `9c_delivery_fee_by_items`, product photos are `9d_product_photos`, customer
  intelligence is `9e_customer_intelligence`, the support chat is `9f_help_support`, the shared rate
  counters are `9h_rate_counters`, membership fees are `9i_membership_fees`, the SMS ceiling is
  `9j_sms_daily_ceiling`, errands are `9k_errands`, cancelling an order is `9l_cancel_order` (`9g_` is unused: it was held for the owner
  console's branch, which landed after `9h` and so took `9i`); adding stores is `9m_register_stores`; deleting an account is `9o_delete_account`;
  the API's rights on `User` are `9p_api_cannot_set_role`; reports, blocks and terms are `9q_reports_blocks_terms`;
  the portal's sign-in codes are `9r_portal_sign_in_codes`; a store's products are `9s_store_products`; profile photos are
  `9t_profile_photos`; online times are `9u_online_periods`; an admin's authenticator app is
  `9v_admin_authenticator`; profile photos on a job are `9w_photo_on_jobs`; the rides and
  event trips switches are `9x_service_switches`; the delivery fee by distance is
  `9y_delivery_by_distance`; name the next `9z_…`, then `9za_…`: after `9z` a name must still sort last.
  `migration-order.test.ts` fails the build otherwise. A local database that recorded
  `10_platform_fee_30` needs that row renamed in `public._prisma_migrations`.
- Jest finds no tests in a checkout whose path contains a dot folder (the agent worktrees
  under `.claude/worktrees/`): on Windows the backslash before `.claude` is read as a glob
  escape in `testMatch`. Run there with `-- "--testMatch=**/src/test/unit/**/*.test.ts"`.
  The main checkout is unaffected.
- A Dockerfile base image held in an `ARG` is invisible to Checkov (CKV_DOCKER_7) and to
  Dependabot; write the pinned digest on each `FROM` line.
- Next's standalone output leaves out `public/`, and `next dev` and `next start` hide it. The portal's
  image answered 404 for its install icons until 23 December 2026. An app with a `public/` folder copies
  it in its Dockerfile's last stage; `scripts/tests/image-public-folder.test.mjs` (CI's lint job) fails
  otherwise.
- `next build` rewrites `.next/types`, which the Next apps' type-check reads through
  `next-env.d.ts`. Run in parallel, the type-check failed on half-written route types
  (seen after `/admin` was removed). `turbo.json` makes each package's `build` wait for
  its own `typecheck`.
- Google's `@google-cloud/opentelemetry-cloud-trace-exporter` is deprecated (archived after 30
  October 2026). `packages/telemetry` sends standard OTLP to `telemetry.googleapis.com` with a
  token per export; the runtime role is `roles/telemetry.tracesWriter`, not `cloudtrace.agent`.
- The required checks on `main` are matched by job name. Rename a job in `ci.yml` or
  `security.yml` (or a matrix entry of "Images build") and update the branch protection's list in
  the same change, or every pull request waits for a check that never reports. Since 19 December
  2026 CI's lint job fails on it (`scripts/check-required-checks.mjs`, against the recorded
  protection); refresh `docs/security/branch-protection.json` in the same change.
- Green checks go stale: `main` does not require a branch to be up to date, so two pull requests that
  each pass can break `main` together (22 December 2026: #72's phone-number test and #75's store page).
  When `main` has moved since a pull request's checks ran, `gh pr update-branch` it and wait for them again.
- PowerShell 5.1 appends a newline to text piped into a native command, so
  `"x" | gcloud secrets versions add` stores `x` plus a newline. `docs/deploy.md` writes the value
  to a temporary file without one.
- Checkov flags a VPC with no firewall (CKV2_GCP_18) and Postgres without `log_duration`
  (CKV2_GCP_13); both are set in `infra/gcp`. Run Checkov 3.4.3, CI's version, before pushing
  Terraform.
- `python -I` hides the user site-packages, where Pillow is installed on the owner's machine.
  `packages/poster-reader/eval/make_posters.py` reads only the repository's own files, so it
  runs with plain `python`.
- `Constants.isDevice` is not in expo-constants 58: it read as undefined, so no phone ever
  registered for push. Use `isRunningInExpoGo()` from `expo`, and catch every push failure.
- The apps' sign-in screens show `+27` and ask for the nine digits after it; the API refuses nine
  digits alone. `lib/phone.ts` (`toSaMobile`) sends the full number: keep it in both apps.
- `next dev`'s "Network" address can be a virtual adapter (WSL or Hyper-V), not the Wi-Fi a phone is
  on. `scripts/phone-test.ps1` reads the Wi-Fi adapter's address instead.
- The local `community_ride` database in Docker predates the migrations (tables in `public`, from
  `db push`), so `migrate deploy` refuses it (P3005). The phone test uses its own `ride_phone`.
- Windows PowerShell 5.1 strips double quotes inside a native command's argument, so
  `psql -c 'select … from ride."OtpCode"'` reached psql as `ride.OtpCode` and failed. Pipe the SQL
  into `docker exec -i … psql` instead (`scripts/phone-test.ps1 -ResetSignInCodes`).
- Windows PowerShell 5.1 with `$ErrorActionPreference = "Stop"` treats any stderr line from a
  native command (a Docker or npm warning) as fatal. Scripts check `$LASTEXITCODE` instead.
- promptfoo reads a file name ending `.ts` anywhere in a prompt line as a prompt file and fails
  validation ("There are no prompts in …"). The poster reader's prompt line names no file.
- An `npx -y promptfoo@…` cut short by a timeout leaves a broken npx cache folder, and the next
  `npx` fails with ENOENT on its `package.json`. Delete that `_npx` folder, or install promptfoo in
  a scratch folder outside the repository.
- A worktree without its own `node_modules` resolves packages from the main checkout's, so its
  type-check reads the main checkout's generated Prisma client and misses a schema change made in
  the worktree. Run `npm ci` in the worktree first; never `prisma generate` in the main checkout
  for it.
- An unlayered CSS rule beats every Tailwind v4 utility. The portal's old
  `* { padding: 0; margin: 0 }` in `globals.css` silently cancelled every `p-*` and `m-*` class;
  base styles go in `@layer base`.
- Seeded and fixture products hid that no screen could add one, until the owner's first live store on 27 December
  2026. A test of a journey starts from what the screens offer, not from rows made by hand (ALL-1).
- A long test session runs out of sign-in codes (the OTP send cap, per number per 24 hours) and
  sign-in answers 429. `scripts/phone-test.ps1 -Center … -ResetSignInCodes` clears them in
  `ride_phone` only.
- Metro (the apps' web preview) and the portal's dev CSS do not see edits made in an agent worktree
  under `.claude/worktrees/`: the page keeps the old bundle or the old Tailwind classes. Restart
  `npx expo start --web --clear` or `next dev` after an edit there before trusting a screenshot.
- A portal page with `AutoRefresh` can mount its blocks again on each refresh, which replays any
  entrance animation (the board faded every 8 seconds). Entrance classes in `globals.css` apply only
  while `<html>` is not `data-settled` (`components/PageSettle.tsx`); keep new ones behind it.
- iOS drops the shadow of a view that also clips its children (`overflow: "hidden"`). A raised card
  that clips is two views: `RouteCard` and `ListGroup` in `components/ui` show how.
- React Native's `Alert.alert` does nothing in a browser, so in the web preview sign out, cancel and
  every error message silently vanished. Import `Alert` from `@/components/ui`, never from
  `react-native`: it is the native dialog on a phone and the browser's own `alert`/`confirm` on web.
- Sign-in has limits besides the database's send cap: ten OTP requests a minute per IP, in memory
  (`authLimiter` in `src/proxy.ts`) and in Postgres (`signInAddressLimit`, since 19 December 2026),
  and five per number per 15 minutes in memory (`otpSendPhoneLimiter`). A script that signs in many
  times from one laptop gets 429 for about a minute. Restarting the local API clears only the
  in-memory ones; `-ResetSignInCodes` clears the send cap and the address counter in `ride_phone`.

- A `next dev` started from an agent worktree keeps running from it: on 18 December 2026 the
  owner's phone demo on port 3000 was found running from `.claude/worktrees/pamphlets-4205e6`,
  which a later session was given to work in, so its edits hot-reloaded into the demo against a
  `ride_phone` without their migration. Start a demo from the main checkout, and before editing in
  a worktree, check that no server on 3000 or 3001 runs from it (`Get-CimInstance Win32_Process`
  shows the command line).
- `owedBalance` once counted every ledger kind but `FEE_PAID` as owed, so the first new payment
  kind (`JOINING_FEE_PAID`) would have raised a member's debt. Each kind now has an explicit sign in
  `OWED_SIGN` (`packages/db/src/trips.ts`); a new kind must be added there.
- A count before an insert does not hold a "one at a time" rule: four lists sent at the same moment all
  passed it. Put the rule in the database (a partial unique index, hand-written in the migration because
  Prisma's schema has no WHERE) and map P2002 to the same 409. Test it with parallel requests.
- Prisma's `$queryRaw` cannot read a `void` column, so `SELECT ride.register_member_user(...)` goes
  through `$executeRaw`.
- npm ignores a new `overrides` entry while `package-lock.json` still holds the old version, and drops
  the package altogether if its lock entry is deleted (the audit gate then passes on a broken tree).
  Resolve the override in a scratch folder, copy those lock entries in, run `npm install`, and check the
  package is in `node_modules`. The root `package.json` overrides `mysql2` (the Prisma CLI pins a vulnerable
  one; GHSA-f763-mv98-7rv9), `plist` (`simple-plist` asks for ^3; GHSA-rwwr-mcmf-whxp) and `domutils`
  (`css-select` asks for ^3; GHSA-42h4-gpjh-8xhf; only `react-native-svg/css` loads it, which neither app
  imports: test it before using that entry). `npm ls` calls them "invalid", which is expected; `npm ci`
  accepts them. Remove each once its parent asks for a fixed version.
- `npm audit --json` prints a JSON error object, not a report, when it cannot reach the registry, and exits 1
  as it does for a finding. Until 22 December 2026 `scripts/audit-gate.mjs` read that as "nothing found",
  passed, and called the accepted exceptions stale. It now judges only a complete report and fails otherwise.
  A gate that reads a tool's output checks that the tool ran before it checks what the tool found (DSO-2).
- The development stand-in names a point only within 500 m of a TEST place
  (`STANDIN_NAME_RADIUS_KM`); farther away, "Use my current location" answers an unnamed point,
  which is what an unlabelled street looks like.

- The first installed build crashed as it opened (23 December 2026), though Expo Go and the bundle were fine.
  Expo SDK 58 shrinks release builds with R8, which removed the constructor of a database that WorkManager
  (from `react-native-maps`) makes by reflection at startup. `extraProguardRules` in both `app.json` files
  (`expo-build-properties`) keep it: do not remove them while a package brings in `androidx.work`. Only an
  installed release build shows this kind of fault, so open one on an emulator before a person gets it.
- A font loaded after the first screen is laid out leaves its headings measured in the phone's font and drawn in ours:
  on the owner's phone "Stores near you" lost its last letter (26 December 2026; the likely cause, not proven on it).
  `Geist-ExtraBold.ttf` is built in by the `expo-font` plugin (`apps/customer-app/app.json`), and a heading in a row takes
  the free width (`flex: 1`). The phone holds `splash.png` for as long as it starts, so it must be a finished
  picture: the street alone looked like a broken K.
- An opening nobody sees: until 29 December 2026 the splash was a small light on a finished logo, played twice as fast
  once the app was ready, partly under the 400 ms in which Android fades its own splash out. The owner saw nothing move.
  An opening changes the whole picture, waits for the app, and hides the phone's splash quickly (`setOptions`, 120 ms).
- A tab stays mounted, so `useEffect` loads it once and never again: Orders missed an order placed after its first
  visit, and Home kept a ride that was over (fixed 26 December 2026). A tab whose list changes elsewhere loads in
  `useFocusEffect`, keeps what it shows when that fails, and says "could not load", never "none yet".
- A movement started in the same moment as a new screen is skipped on a slow phone: the screen is built on the thread
  that would draw it. The tab bar's stop starts on the press, before the page is asked for, and a tab's page moves 48 ms
  after it is built (26 December 2026; measured in a slowed browser, not yet seen on a phone).
- `useAuth()`'s `token` is null for a moment after a cold start, while the saved sign-in is read. A screen
  that loads at once asks without it, gets a 401, and shows "Authentication required" if that answer lands
  last. Return early while it is null (`if (!token) return;`): a push notification opens a screen this way.
- Terraform run with a person's own login fails on the billing budget (403, "requires a quota project")
  unless the provider sends one: `user_project_override` and `billing_project` in `infra/gcp/main.tf`.
  With them, every API Terraform reads must be on in the project, `iam.googleapis.com` included.

## Verification

```powershell
npx turbo typecheck lint test build
node scripts/audit-gate.mjs
npm run eval -w @ride/poster-reader
```

Terraform: `terraform -chdir=infra/gcp fmt -check; terraform -chdir=infra/gcp validate`.

## State (19 November 2026)

- Phases 0 and 1 of `docs/PLAN.md` done. Phase 2 done in code: server side, screens, and
  the Expo SDK 58 upgrade (2.1, merged into `feat/phase-2-delivery`). Neither app has run on
  a phone yet; the icon and splash artwork were never in the repo.
- Phones (6 December 2026): the apps are ready for a first test on phones in Expo Go, over the
  laptop's Wi-Fi (`docs/phone-testing.md`). The rehearsal passes 31 of 31; no person has run the
  apps on a phone yet.
- Phase 3 built: public event pages (`apps/api/src/app/e`), offers, pooling, accept and
  counter, operator documents, the fee ledger and pause limit, check-in, share links
  (`apps/api/src/app/t`), and the event and group-trip screens in both apps. Reports and the
  plate window (threat model PL-4, ADR 0011): `apps/api/src/lib/reports.ts`, migration
  `6_trip_reports`, `/dashboard/reports`, a `report` screen in both apps. Left: seeing it on a
  phone.
- Phase 4 on `main` (#25, #28): the poster reader (4.3), its switch (4.4),
  per-call records and a day's cost (4.5), the synthetic and red-team set (4.1) with its
  evaluation in CI (4.6), and promptfoo for the live run (`packages/poster-reader/eval/promptfoo/`,
  `npx promptfoo@0.125.1`, never in CI, validated offline only). 4.8 done on 1 December 2026: the
  model card and the NIST AI 600-1, CSA AICM v1.1.1 and SP 800-218A tables
  (`docs/ai/poster-reader-risks.md`), and ATLAS IDs checked against v2026.10. On 6 December 2026:
  switch-off criteria S1 to S6 and T1 to T7 (model card, ADR 0008), `SECURITY.md`, and four SYNTHETIC
  local-language posters (`normal-11` to `normal-13`, `redteam-12`; no native speaker has checked
  them), scored apart from English ones. Not measured:
  the model's accuracy and cost (needs a GCP project) and the manual baseline (4.2, needs a
  person). The Facebook post draft (4.7) is built:
  drafted, checked, edited and approved by a person (`EventPost`), copied by hand, never posted
  from code. Left: the live run and the gaps the AICM and SP 800-218A tables name.
- Phase 5 written (26 November 2026, #29): ADR 0009 (5.2),
  the deploy workflow (5.3), Terraform for the portal, migration job, Cloud SQL, tracing,
  Vertex AI permission and uptime alert, and the runbook `docs/deploy.md`. First apply
  on 22 December 2026 (runbook steps 1 to 4, gaps items 18 and 19); steps 5 to 8 on 23 December 2026: the database, the
  secret values, the signed images, both services and the jobs. `deploy.yml` then updated both running services
  (run 51304539114). 5.1 done (6 December 2026): `docs/architecture/` (as built, target, why, security view,
  48 gaps; pictures redrawn by `docs/architecture/render-diagrams.sh`). Left:
  the owner's first bill (5.4), 5.5, 5.6 and Vertex AI region. The first admin was made on 23 December 2026 (step 8a).
- Went live on 26 December 2026: commit `ba5ce47` (run 51977080598), with migrations `9p`, `9q` and `9r`. Checked after it:
  `/api/health/ready`, `/terms` (a draft), `/privacy`, `/delete-account` and the portal's sign-in page answer 200, and
  `/api/terms` and `/api/blocks` refuse someone who is not signed in. Not tried yet: the portal's new sign-in codes, the
  terms screen on a phone, and a whole ride. No real customer, driver or store uses it.
- Decisions are in `docs/adr/` (0001 to 0025). Threat model: 151
  rows DONE, 6 OPEN, 7 PLANNED.
- Tests: unit (`npx turbo test`) and integration against Postgres
  (`npm run test:integration -w @ride/api`, needs `TEST_DATABASE_URL` on localhost).
- Online since 23 December 2026: the API and the portal, with an empty database and sign-in SMS held to 20
  a day (`sms_daily_ceiling`) until launch. Live since 30 December 2026: commit `6d25815` (build run 52789394164, go-live run
  52792546425), with migration `9v`: the admin's authenticator app, which the owner set up that day, and a profile photo for
  every role. Checked after it: `/api/health`, `/api/health/ready` and the portal's sign-in page answer 200, and the photo
  route refuses someone who is not signed in. Before it: `85b3ca2` (29 December, build run 52374943717, go-live run
  52561086140), with migrations `9t` and `9u`: store improvements, the owner's analytics, online times and profile photos.
  Checked after it: `/api/health/ready`, `/privacy` (names the photo and the online times), `/terms`, `/delete-account` and the
  portal's sign-in page answer 200, the photo route refuses someone who is not signed in, and no error was logged. Not tried
  on the live system: the analytics page signed in, and saving a photo. Before that: `98528ec` (27 December, run 52144226920).
  No store was shown to customers yet on 28 December. Its Google APIs have daily limits, set by hand to stay inside the free allowances
  (`docs/maps-platform-cost-estimate.md`). No real users or data.
- Fee (15 December 2026, the owner's decision): 30% of every ride, event trip and delivery fee,
  from `PricingConfig.platformFeePercent` (seed, schema default and the `fare.ts` fallback agree).
  The owed limit stays R500 (`OWED_LIMIT_RANDS`). The pamphlets in `marketing/pamphlets/` state
  both, and the R300 joining fee, R150 monthly admin fee and launch offer (R6): change them together. Of the 30%, 5 points are set aside for running costs and 25 are profit (the owner's decision, 19 December 2026; backlog "Revenue decisions"); R7 (night rate) and R8 (venue deals) are PLANNED.
- Demo-ready (15 December 2026): a light, deliberate look for both apps and the portal; the
  browser preview; `docs/demo-guide.md`. The ride and the store-delivery flows were clicked through
  end to end in the browser previews and the portal, and the rehearsal passed 31 of 31. Sending a
  parcel between people is not built (PLAN.md "Small extension").
- A modern, usable look (17 December 2026): measured contrast, shared components in both apps and
  a CI check that keeps them identical and free of stray colours; skeletons instead of blank
  spinners; rebuilt home, booking, store checkout, events, orders, order and ride screens, the
  driver and rider homes and job screens; a real History tab; the portal works at phone width,
  says what is waiting on an admin, and shows keyboard focus. Fifteen problems and what is left:
  `docs/ui/README.md`. Checked in the browser previews (a 19-step click-through of both flows) and
  the rehearsal (31 of 31); not yet seen on a phone.

- Rides for several people and the current-location pickup (18 December 2026, R1 and R2 of
  `docs/backlog/2026-12-17-owner-requests.md`): a "Not travelling alone?" switch and people counter
  on booking, each person charged the fare, the seats checked at booking and again on accept; the
  driver chooses on accept whether to give the 30% group discount (a setting), the customer sees
  the amount as soon as the ride is accepted, and the fee is on what is paid (ADR 0014, migration
  `9b_ride_passengers`). "Use my current location" names the phone's position, keeps an unnamed
  point with a note, and the pin can be dragged on a phone. Unit and integration tests; the
  rehearsal has a ride for two (38 steps). Checked in the browser previews; the drag and GPS not
  yet seen on a phone.
- Support chat (18 December 2026): a Help entry on both apps' profile screens opens a chat with an
  original, breathing avatar (blinks, "thinks" while it looks, still under reduce motion). It shows
  approved help articles word for word or sends the question to our team; admins write and approve
  articles and answer tickets in the portal, every approval and reply audited. Measured on 46 test
  questions: top-1 78.4%, wrong answers 10.9%, hand-over recall 88.9% (`docs/ai/support-chat.md`).
  Threat model SC-1 to SC-5. Not yet seen on a phone.
- Delivery fee by items (18 December 2026, backlog R4, the owner's approved defaults): the store's
  fee × items (each unit) × (1 − discount), 40% off for two items, 5% more for each further item, up
  to 60%, no cap. The steps are `itemDiscount…` on the "Delivery" `PricingConfig` row (migration
  `9c_delivery_fee_by_items`); the order keeps its base, count and discount; checkout shows the
  server's quote (`GET /api/stores/:id/delivery-fee`). Our 30% is still taken from the delivery fee.
  The delivery pamphlet says so. Checked in the browser previews (checkout, the portal's orders
  and settings); not yet seen on a phone.
- Product photos (18 December 2026, backlog R3): a store uploads, orders and removes up to five
  photos per product on `/dashboard/products` (with a "no people in photos" notice); an admin approves
  or rejects each on `/dashboard/photos`, with an audit row; the customer app's store screen shows the
  first approved photo or a placeholder and opens a swipeable gallery. Migration `9d_product_photos`;
  threat model UP-1 to UP-6. Checked in the browser previews and the integration suite; not yet seen
  on a phone. The bucket exists since the first apply (22 December 2026); no photo is recorded in it.
- Customer intelligence, R5 (18 December 2026): the "did you forget to order?" reminder, Popular
  now, You might like and the usual weekday ride, all rules or counts and labelled so; marketing
  consent with a profile switch (off by default); migration `9e_customer_intelligence` with the
  `OrderReminder` log and role `ride_remind`; the habit model's training script, which refuses below
  its threshold; threat model MK-1 to MK-4. Not done: the job's Cloud Run job and schedule, a push to
  a real phone. The booking screen fills in the usual ride's destination since R1 and R2 (#55).
- UI round 2 (18 and 19 December 2026), from two video references (`docs/ui/round-2-direction.md`):
  the portal laid out for a tablet and installable (#58), then every app screen on a grey page with
  white raised cards, route cards and motion that honours reduce motion. Seen in the browser
  previews only.
- UI round 3 (19 December 2026, `docs/ui/round-2-direction.md` "Round 3"): layered and pictorial.
  The apps are map first with frosted panels (expo-blur), our own drawn vehicles and a
  blur-and-focus step motion; the portal floats its page as a sheet with a title capsule, draws the
  merchant's figures (rings, hour bars) from server counts, shows orders as a board and makes the
  dark panel the overview's hero with an approved product photo. Seen in the browser previews only.
- UI round 4 (22 December 2026, `docs/ui/round-2-direction.md` "Round 4"): the store owner's four
  screens laid out for a desktop: a work queue with its buttons on the overview, 14 days of goods sold,
  best sellers, a longest-waiting-first board with a store filter, a photo grid of products, and My Store
  redrawn. "Today" is South Africa's day, not the server's (`src/lib/store-figures.ts`, tested), sales
  are goods without the rider's delivery fee, and every store query reads through `ownOrders`
  (`src/lib/store-orders.ts`): change what counts as a store's order there. Seen in a browser only.
- UI round 5 (23 December 2026, `docs/ui/portal-round-5/README.md`): the store owner's portal in the owner's
  choice, "Green counter": the overview led by today's sales against yesterday's, the board under a route of
  stages, shop fronts with awnings, the menu's counts kept up on every page, the K logo, and motion (a card
  travels to its next column). The same day: a picture of what each business sells, and blended cards (the owner's
  "Richer"). Admin pages take the shell and keep their content. Buttons pressed against a
  throwaway database; seen in a browser only, at phone, tablet and desktop widths.
- Kasi Move apps ready to build (19 December 2026): the apps are named "Kasi Move" and "Kasi Move
  Driver" on screen and under the icon, with the area from `constants/brand.ts`; proposed package ids
  `za.co.businessesblackbox.kasimove(.driver)`, permanent once on Play and the owner's to confirm;
  icons, splash and favicon from the pamphlets' mark; `eas.json` profiles; version 0.1.0, versionCode 1;
  the owner's runbook with the data-safety mapping, `docs/store-release.md`. Test builds
  of both exist (24 December 2026); no store build and no Play account does. What is left before Play: that file,
  "What still blocks". Screens and the launcher mock-up:
  `docs/ui/kasi-move/`.
- Sign-in SMS (19 December 2026, gaps item 23): codes go out through BulkSMS.com when
  `SMS_PROVIDER=bulksms` and both token secrets are set, behind a platform-wide daily ceiling counted in
  Postgres (AU-9). Unit tests with an injected fetch, an integration test (ceiling plus one answers 503;
  twelve requests at once against a ceiling of five send five). WIRED on 23 December 2026: real codes from the live API (gaps item 24).

- The owner's console, R6 (19 December 2026, the owner's answers to Q9 to Q11 and the launch offer):
  the owner registers drivers and scooter riders, records their documents and approves them in the
  portal (Members), which writes their terms and raises the joining fee; a member cannot go online
  until it is paid. R300 to join and R150 a month are `FeeSchedule` settings with history; the launch
  offer (R150, 3 months free, dates set in the portal) is a `Promotion`, shown as "R300, now R150" and
  "3 months free" from the server's values. Administration fees are raised per month from the Fees
  page (the schedule is PLANNED). The Owner dashboard counts jobs, earnings, our 30% (split 5 points running
  costs, 25 profit: the owner's decision, a view only), fees and the offer's cost by day, week and month,
  per section (everyday rides by day and night, event trips, deliveries), who is near R500, and three rules (busiest hours and areas,
  unanswered requests, activity drops); a churn model is PLANNED. Migration `9i_membership_fees`,
  ADR 0015 (three points Proposed), threat model OC-1 to OC-5. The pamphlets are being redesigned in another
  change, which adds these fees. Seen in a local portal
  (`docs/ui/r6/`); not on a phone. Converting a customer account into a member is not built.

- The customer app's new look (22 December 2026, the owner's choice from samples,
  `docs/ui/kasi-move/new-look/`): the K route logo and icon, a splash that draws it, and new welcome,
  home, store and product screens with a route tab bar, a basket shared by shelf and product page, and
  motion in booking and in ride and order tracking. "Popular now" and "You might like" carry the
  product's first approved photo (`photoId`). The 20 pictures (six objects joined the first 14 later that day) are our own 3D renders
  since the same day (#81, the owner's choice), not placeholders; real food is photographed at the stores and uploaded through the portal
  (R3). Pull to refresh is the phone's own, coloured, not the sample's drawn one. Seen in the browser
  preview only: smoothness on a cheap phone is not judged yet. The
  pamphlets keep the old mark: moving them is the owner's decision (the portal moved in round 5, the driver app on
  28 December 2026).

- Errands, R9 and R10 (20 December 2026, ADR 0017, the owner's decisions): an "Errand Agent" (their
  own team, joined through Members on a R300 / R100 plan) shops one list across a complex's stores,
  ticking items with the till price, asking about substitutes and photographing each till slip; the
  partner pharmacy prices, checks scripts (on from the start), answers every question and seals the
  order. Deposits (50%, rounded up to R10) and the rest go straight to the agent or pharmacy, never
  us; ours is 30% of the R10 / R14 shopping fee and of the R10 service fee (R3), as `FEE_DUE`. Riders
  deliver through the ordinary flow. Unit and integration tests on a throwaway Postgres, the rehearsal
  extended. The portal's two pages were seen in a local portal at desktop and tablet widths, and the
  customer's four errand screens, in the new look, in the browser preview (22 December 2026); the Errand
  Agent's in the driver app in no preview, and none of them on a phone. An errand's order is never a store's sale: `ownOrders`
  (`apps/merchant-portal/src/lib/store-orders.ts`) leaves it out. Review faults fixed on 22 December 2026
  (`errand-faults.int.test.ts`): no R0 deposit, an admin's close for a stuck errand, one open errand held
  by an index, the R500 limit and payments for agents and the pharmacy, errand fees on the owner's
  dashboard, and a push at each step.

- Calls, R11 (21 December 2026, the owner's decision): PLANNED, a call over data first, then a masked
  number that the platform pays for (ADR 0018, Proposed; threat model CA-1 to CA-7). Built now: the
  interim fix, no full phone number on any app screen, and the API sends one only to the two screens that
  dial it. The dialler itself still shows the number. Not yet seen on a phone.

- The pharmacist's desk and the exact delivery spot (22 December 2026, after the owner's phone test; ADR
  0017 addendum): the pharmacy page puts waiting customers first with a reply box beside each
  conversation, and the menu counts them; deliveries take the phone's position or a searched place, then
  a pin on a zooming map; a red cross clears any location field; the rider sees the landmark note, which
  no one saw before. No RAG in the pharmacy, by rule. Seen in the browser previews only: the real map's
  zoom, satellite view and GPS are not yet seen on a phone. The portal still has no push to the pharmacist.

- Account deletion and the privacy policy (23 December 2026, ADR 0019, Google Play's rule): in both apps'
  profiles and at `/delete-account`, by a fresh code; the person is erased in one transaction, the
  records others need stay without them. Live since 23 December 2026 (`a985f5b`), not seen on a phone. The same change lets the
  live API store till slips and prescription photos, which its storage role refused (applied; no such photo stored there yet),
  and stops monthly fees for members who left.

- Reports, blocks and terms (23 December 2026, ADR 0021, the owner's "Yes, all four"; Google Play's user
  content policy): Report and Block on every ride, order, list and pharmacy order in both apps, "Blocked
  people" in the profile, a report form for the pharmacist, an admin's hold on customers and Errand Agents,
  and the terms of use accepted after sign-in. Seen in the browser previews (`docs/ui/ugc/README.md`); live
  since 26 December 2026, not seen on a phone. An app built before this has no terms screen, so it can sign in but
  start nothing: use the builds of 24 December 2026 (c85af1a6 and 7e74cef3) or later.

- The driver app's new look (28 December 2026, the owner approved the design: "perfect look"): home, ride, delivery,
  earnings, event trips, documents and the Errand Agent's screens, the K with a steering wheel as its icon, and moving
  vehicles. The rider types the customer's code on the app's own keys after "I am at the door", a step on screen only.
  Three faults found on the way and fixed: the "ready for pickup" push opened the wrong page, a rider's errand or
  pharmacy job was missing from their list, and a refusal to go online was shown as online. In the app builds
  since 29 December 2026; no whole job has been done on a phone with it yet. The API that Earnings needs is live since 29 December 2026.

- The opening and the pages' ground (29 December 2026, the owner's request after trying the builds): in both apps the K
  folds away, the view follows a light through the streets, the pin bursts open and the logo travels to the top left; and
  every page stands on faded streets and a township. In the preview builds of 30 December 2026
  (from `6d25815`): how smooth it is on a phone is not judged yet.
- Profile photos (28 December 2026, the owner's request): both apps, seen only by the person. Until 29 December 2026 the
  API refused MERCHANT and ADMIN, who sign in to the apps too: the owner, an admin, could not save one. Live
  without that fault since 30 December 2026. Tests against
  Postgres; no photo has been saved from a phone yet, so its camera and cropping are not tried. The API's part is
  live since 29 December 2026, and `terraform apply` gave it its right on `people/` in the photo bucket that day. The app
  builds since then have the button.

- Profile photos on a job (29 December 2026, the owner's two answers: "people on the job", and an admin checks
  everyone's): approve, refuse with a reason, or take down on `/dashboard/profile-photos`; the other person's face on
  the ride, delivery, order and errand screens while the job runs; the profile says whether the photo is waiting,
  shown or refused. Migration `9w_photo_on_jobs`, threat model PP-1, PP-6 to PP-8. Photos added before this must be
  added again. Seen in the browser previews only; the API and the portal must be live before an app build with it.
  An admin's own photo is not counted as their work and has no buttons: the owner is the only admin, so theirs waits
  until there is a second one.

- Deliveries first (30 December 2026, the owner's decision; a client has bought a scooter): rides and event trips are behind a
  switch each, off on the live database from the update that carries `9x_service_switches` (ADR 0024). Without them the
  customer app opens on the stores: no Events tab, no Ride tile, "What can we bring you?" in place of "Where to?". Not live
  yet; seen in the browser previews only. The delivery fee grows with the distance (ADR 0025, the owner's amounts the same day), not live yet; the pamphlets do not say so.
  Next, in the owner's order: parcels between people (PLAN.md "Small extension"), then paying online.

## Open

- An admin's number can still sign in to the apps' API with an SMS code alone, where ADMIN reads every ride, order and
  driver (threat model OC-13). The owner's decision: the API treats an admin as a customer. Before the first real customer.
- The admin's authenticator app (ADR 0023): live and set up by the owner on 30 December 2026. Not tried yet: a recovery
  code, and the job for a lost phone.
- Reports, blocks and terms (ADR 0021), the owner's: who reads reports and how fast (proposed: threats the same
  day, the rest within two days; the apps promise no time); the words of `/terms`, with an attorney,
  "18 or older" among them.

- The Maps daily limits (160 routes, 160 travel times, 300 suggestions) suit testing only: raise them,
  and each account's share with them, before launch, from measured use, and put them in Terraform (gaps item 32). A ride past the free
  allowances costs up to about $0.15, a third of our fee on a R25 fare.
- Errands (ADR 0017): the owner to confirm that "40% more for 3 or more stores" is one step (R14 for
  any list of three stores or more), as built; the questions left in ADR 0017 (who
  carries the cost of a failed delivery, how a deposit is sent back, any pay on a closed errand, what the
  pharmacist calls with), its three added rules being accepted (22 December 2026); what the pharmacist says the law requires (question
  25), which replaces the cautious defaults where it differs; which
  pharmacy and its real account; Vertex AI slip reading (step 2) and a price model (step 3) are
  PLANNED. Not built: an Errand Agent's ID number is not stored (agents have no profile row for it).
- R11 (ADR 0018, backlog questions 26 to 30), all the owner's: the relay on GCP, the voice provider with its
  account and money (a new exception to non-negotiable 5), who pays each leg, the limits, and how long
  call records are kept. It needs a development build: Expo Go has no WebRTC.
- Google's reviewers (ADR 0022, Proposed; RV-1 to RV-6): in the live version since 26 December 2026, off (`review_sign_in_enabled`), never used by a
  reviewer. The owner accepts it, runs `docs/store-release.md` step 9a, and builds
  the apps again, because older builds refuse `099…`. Not built: a demo store, pharmacy or Errand Agent, if
  Google asks to see those to the end.
- The apps' package ids (`za.co.businessesblackbox.kasimove`, `….driver`) are proposed: the owner
  confirms them, and the Expo and Play accounts, before the first store upload. The privacy
  policy page and account deletion are built (ADR 0019); the four `privacy_contact`
  values are set and live (26 December 2026). Left for the owner: a yes on what is kept and for how long (`docs/store-release.md`).
- The owner's requests after the first phone demo (17 December 2026): all six are built
  (`docs/backlog/2026-12-17-owner-requests.md`). Left for the owner: the three Proposed points of
  ADR 0015 (grandfathering, the admin fee towards the R500 limit, and only months worked owing it),
  the launch offer's dates, and the monthly fee job's schedule and role.
- `TRUST_PROXY_HOPS=1` follows Google's documentation for Cloud Run; log the raw header once
  after the first deploy to confirm it.
- Area and expected numbers: the owner's to supply.
- How long to keep trips, orders and their GPS points (`RideLocation`, `DeliveryLocation`): the
  owner's decision under POPIA s14; nothing prunes them.
- Database identities and server verification (IN-4, ADR 0012) are tested locally only: confirm
  on the first deploy (`docs/deploy.md` step 8). The portal has no route-level tests, so a portal
  page that starts reading a new table needs its grant added by hand.
- The poster reader's region and its POPIA s72 ground (`docs/deploy.md` step 9, threat model AI-6).
- Sign-in SMS (19 December 2026, ADR 0016 and its note): the BulkSMS transport and the platform's
  daily ceiling are built (gaps item 23, threat model AU-9 done in code) and WIRED since the live test of
  23 December 2026 (gaps item 24). The owner signed in on a phone with a
  received code on 26 December 2026. Not seen live: the daily ceiling being reached. Left, all the owner's: a low-balance alert and daily quota at BulkSMS; BulkSMS's operator terms
  (POPIA s21) and where it keeps messages (s72). SMSPortal stays the alternative behind the same
  `SmsTransport`. Not built: the day's verified-to-sent ratio.
- The audit gate's three exceptions expire on 19 January 2027 (gaps item 1), renewed once on
  16 December 2026. Checked 19 December 2026: Prisma 7.10.1 is still the newest stable release and
  still pins `effect` 3.20.0; npm's `latest` tag is now `prisma@8.0.0-rc.45`, which drops
  `@prisma/config`. Moving to Prisma 8 or renewing again is the owner's decision.
- Phase 1 of `docs/architecture/gaps.md` (19 December 2026): 15 of 16 done; item 1 above is open.
  Items 4, 5, 8, 9 and 13 are done in code only: confirm them on the first deploy.
- The support chat's 19 seed articles are APPROVED in the demo seed only: the owner reads and approves
  each in `/dashboard/help` before launch. How long tickets are kept is the owner's decision (POPIA
  s14), like trips. Its questions were written by the articles' author; a set from other people is
  the next evaluation step (`docs/ai/support-chat.md`).
- Going private (the owner's decision, 23 December 2026, ADR 0020): **this repository** becomes private
  before the first real store, driver or customer is added; it no longer moves to
  `machetheDM/community-ride-platform` (what becomes of that one is the owner's to decide: do not touch
  it). The owner makes the switch; the build and go-live it waited for ran on 23 and 26 December 2026. At the
  switch: check a deploy and a pull request, turn Semgrep's place as the only code scan into fact by
  removing CodeQL, and replace the branch-protection lines in this file (the free plan has none on a
  private repository, so merge by hand once every check has passed). Later, a separate public showcase:
  own name and look, invented data, fresh history, nothing about gaps or the live system, never
  connected to it.
