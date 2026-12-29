# Releasing Kasi Move to Android phones and Google Play

The owner's runbook for turning the two apps into installable Android apps: **Kasi Move** (customers,
`apps/customer-app`) and **Kasi Move Driver** (drivers and scooter riders, `apps/driver-app`).

**State (26 December 2026): test builds exist, nothing is on Google Play.** The `preview` profile is WIRED for
both apps: Expo builds c85af1a6 (Kasi Move) and 7e74cef3 (Kasi Move Driver), of 24 December, each opened three
times out of three on an Android emulator, up to the sign-in screen. On 26 December an earlier
Kasi Move build (339aa6c6, of 23 December) signed in by SMS and showed the map on the owner's phone. That one has no
terms screen, so the live API refuses its bookings: install c85af1a6. Not tried in an installed app: the terms screen,
and a whole ride. The `production` profile is
CONFIGURED, never built. No Google Play account exists.

Steps marked **[account]** need the owner to sign in or create an account; **[money]** costs money;
**[decision]** is the owner's to make. Agents never create these accounts or start a cloud build. The
one step an agent has run is `eas init` (step 2), with the owner signed in and after their yes.

## What is in the repository

| Piece | Where | State |
|---|---|---|
| Names under the icon | `name` in each `app.json`: "Kasi Move", "Kasi Move Driver" | CONFIGURED |
| Brand and area on screens | `constants/brand.ts` (identical in both apps, kept so by `scripts/check-app-look.mjs`) | WIRED, seen in the browser preview |
| Package and bundle ids | `android.package`, `ios.bundleIdentifier` in each `app.json` | CONFIGURED, **to be confirmed** (below) |
| Version | `version` 0.1.0, `android.versionCode` 1, `ios.buildNumber` 1 | CONFIGURED |
| Icon, adaptive icon, themed icon, splash, favicon, notification icon | `apps/*/assets/images/`, from `marketing/brand/kasi-move/*.svg` by `node scripts/make-app-icons.mjs` | CONFIGURED, seen on a mock-up only (`docs/ui/kasi-move/launcher.png`) |
| Google Play listing icon, 512 px | `marketing/brand/kasi-move/play/` | Drawn, not uploaded |
| Build profiles | `apps/*/eas.json`: `development`, `preview` (APK), `production` (AAB) | CONFIGURED, never run |
| Production address check | `apps/*/app.config.js` fails a preview or production build whose `EXPO_PUBLIC_API_URL` is not https or is still a placeholder | WIRED, tested with `npx expo config` |

## Before the first upload: confirm the package ids [decision]

An Android package id can never change once an app is on Google Play; a new id is a new app with no
reviews or installs. The proposal, from Businesses BlackBox's name in reverse-domain form:

| App | Android package and iOS bundle id |
|---|---|
| Kasi Move | `za.co.businessesblackbox.kasimove` |
| Kasi Move Driver | `za.co.businessesblackbox.kasimove.driver` |

The convention is a domain the business controls. If Businesses BlackBox's domain is not
`businessesblackbox.co.za` (a `.com`, say), change both ids before the first build that goes to Play:
`android.package` and `ios.bundleIdentifier` in `apps/customer-app/app.json` and
`apps/driver-app/app.json`. The Maps key restriction (step 4) names them too.

## What still blocks a store release

These are not configuration; each is work or a decision of its own.

1. **The store version has no live address yet.** The API is online since 23 December 2026, and the `preview`
   profile points at it (WIRED: the test builds use it): the address is the variable `EXPO_PUBLIC_API_URL` in
   each Expo project's "preview" environment, kept out of this public repository until launch. The
   `production` profile still holds a placeholder on the reserved `.invalid` domain, so a production build
   refuses to start: give it the final address, a domain of our own if there is to be one, before the first
   upload **[decision]**.
2. **Google's reviewers' way in is built, and off.** Two test accounts sign in with a fixed code (ADR 0022,
   CONFIGURED). The live version has it since 26 December 2026. It needs the owner's yes, step 9a, and app builds made after it was
   merged: older ones refuse the reviewers' numbers on the sign-in screen **[decision]**.
3. **The privacy policy is live** (done). `/privacy` on the API's address, and both apps link to it. It names
   Businesses BlackBox (Pty) Ltd since 26 December 2026, from `privacy_contact` in `terraform.tfvars`, and is no longer
   marked a draft. An attorney has not read it.
4. **Account deletion waits for the owner's yes on what is kept.** Built in both apps and at
   `/delete-account` (ADR 0019). The table of what stays, and for how long, is proposed **[decision]**.
5. **Screenshots.** The words and both banners are ready in `docs/store-listing.md` (approved by the owner,
   23 December 2026). Take the screenshots signed in as the two review accounts (step 9a): their names are made
   up, and a ride between them reaches no real person.
6. **The terms of use are a draft, and nobody is named to read reports.** The rest of what Google asks of apps
   where people write to each other ([user content policy](https://support.google.com/googleplay/android-developer/answer/9876937))
   is built (ADR 0021; live since 26 December 2026, not seen on a phone): the terms are accepted straight
   after sign-in and the server refuses a new job or message without them, and Report and Block are on every
   ride, order, list and pharmacy order. Google does not say whether writing to a business counts: that it does
   is our cautious reading. Left **[decision]**: the owner and an attorney approve the words of `/terms`
   (then `TERMS_DRAFT` goes off with a new `TERMS_VERSION`, and everyone is asked again), and the owner names
   who reads reports and how fast. Google says "timely" and gives no number.

## Steps

### 1. Install the tools

```powershell
npm install --global eas-cli
```

```powershell
eas --version
```

`eas.json` asks for version 16 or later.

### 2. Create the Expo account and the two projects [account] (done, 23 December 2026)

The organisation is `kasimove`, and the owner's account owns it. The projects are `@kasimove/kasi-move` and
`@kasimove/kasi-move-driver`; `owner` and the project id are in each `app.json`. An id is not a secret. How it
was done, should it ever be needed again:

Create a free account at expo.dev with Businesses BlackBox's email (an organisation on Expo lets you
add people later). Then, for each app:

```powershell
cd "apps\customer-app"; eas login; eas init --account kasimove
```

`eas init` creates the project on expo.dev and writes its id into `app.json`. It also copies in a `router`
block that Expo Router generates itself: take that out, and send the rest through a pull request. Push
notifications (`hooks/useNotifications.ts`) read this id. Repeat in `apps\driver-app`.

### 3. A preview APK on the Redmi, without a cable [account]

From the app's folder:

```powershell
eas build --profile preview --platform android
```

- The first build asks to generate an Android keystore: answer yes. Expo keeps it; it signs this app
  for as long as it exists, so never delete it on expo.dev.
- The build runs on Expo's servers. The free plan has a monthly allowance of builds and a queue;
  check expo.dev's pricing page before you rely on it **[money only if you choose a paid plan]**.
- When it finishes, the terminal and the build page on expo.dev show a link and a QR code. On the
  Redmi, scan the QR code with the camera, download the `.apk`, and allow your browser to "Install
  unknown apps" when MIUI asks. MIUI may warn about an unknown app; that is expected for an app that
  is not from a store.

**Set the Maps key first (step 4).** Without it the build leaves the key out of the app, and Google's map
normally crashes an Android app that opens one without a key: the delivery place, booking, ride and order
screens all do. It is set for both apps since 23 December 2026.

What you will see: the Kasi Move icon on the home screen, the splash and the sign-in screen. The build
talks to the live API, so signing in sends a real SMS (counted against the platform's daily limit), and every list is
empty until stores and operators are added. A preview build is a release build, and Android
release builds refuse plain `http://`, so the laptop's API (`http://192.168.…:3000`) does not work
from it. To test against the laptop, keep using Expo Go (`docs/phone-testing.md`).

The `development` profile builds a development client instead (it loads the code from the laptop's
Metro, so the laptop's `EXPO_PUBLIC_API_URL` applies, not the one in `eas.json`). It needs the
`expo-dev-client` package, which is not installed; `eas build --profile development` offers to add
it. Expo Go covers the same ground today.

### 4. Restrict the Maps key to the apps [account] (done for direct installs, 23 December 2026)

The key is `maps-android` in the live Google Cloud project, limited to the Maps SDK for Android and to both
package ids with their keystores' SHA-1. It is in both Expo projects (`preview` and `production`). **Left:**
Play's own signing certificates after the first upload, and both entries again if a package id changes. How it
was done:

The map inside the apps needs `EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY` at build time
(`app.config.js`). In the Google Cloud console, restrict that key to the Maps SDK for Android and to
the two package ids with the SHA-1 fingerprint of each app's signing certificate. The fingerprint:

```powershell
eas credentials --platform android
```

After the first Play upload, add Play's app-signing certificate's SHA-1 too (Play Console, Test and
release, App integrity). Add the key to the project on expo.dev (Environment variables, for the
`preview` and `production` environments), never to `eas.json` or the repository.

### 5. The Google Play developer account [account] [money]

At play.google.com/console: a one-off registration fee of US$25, paid by card (no prepaid cards), and
identity checks that can take days. One account holds every app the business publishes. Google does not
refund the fee if the identity information is invalid ([getting started](https://support.google.com/googleplay/android-developer/answer/6112435)).
Google's pages were read on 22 and 23 December 2026: read them again before paying.

- **Organisation or personal [decision].** Take an organisation account. Google requires one for health
  apps "such as medical apps" ([account types](https://support.google.com/googleplay/android-developer/answer/13634885)),
  and its health declaration lists pharmacy services and prescription management under a medical category
  ([categories](https://support.google.com/googleplay/android-developer/answer/14738291)). Google does not
  say outright that an app delivering pharmacy orders (R10) needs one: that is our reading.
- **What an organisation account needs:** a registered company; a D-U-N-S number (free from Dun &
  Bradstreet, up to 30 days; pay no third party); a website; a phone and email for contact
  ([required information](https://support.google.com/googleplay/android-developer/answer/13628312)). The checks
  for South Africa ask for the CIPC extract or VAT certificate, and an authorised representative's photo
  ID ([documents](https://support.google.com/googleplay/android-developer/answer/15633622)).
- **Names and addresses must match exactly** across the D-U-N-S record, the Google payments profile and
  the company's papers. Correct a difference before paying.
- **What Google Play shows publicly:** for an organisation, its legal name, address, D-U-N-S number,
  developer email and developer phone. For a person, the legal name, country and developer email, and
  the full address if the account earns money through Play.
- **If it has to be a personal account:** a closed test with at least 12 testers, opted in for 14 days in
  a row, comes before production ([testing rule](https://support.google.com/googleplay/android-developer/answer/14151465)),
  and pharmacy orders would probably have to stay out of the Play version. Apps can move to another
  account later, which pays its own US$25 ([transfers](https://support.google.com/googleplay/android-developer/answer/6230247)).
- **Which Google account:** one kept for the business, with 2-step verification and printed backup codes,
  not anyone's personal one. It costs nothing and needs no Google Cloud billing.

### 6. Create the two apps in the Play Console [account]

For each: App name "Kasi Move" or "Kasi Move Driver", default language English (South Africa), App,
Free. Free cannot later become paid; that suits non-negotiable 2 (the apps take no payments, cash only).

### 7. The production build and the first upload [account]

1. Put the deployed API's https address under `production` in both `eas.json` files (pull request).
2. Raise `android.versionCode` in `app.json` for every upload; Play refuses a number it has seen.
   `version` is what people see (0.1.0 now).
3. Build the app bundle:

   ```powershell
   eas build --profile production --platform android
   ```

   It stops with an error if `EXPO_PUBLIC_API_URL` is still a placeholder or not https.
4. Download the `.aab` from the build page and upload it by hand to **Internal testing** in the Play
   Console; accept Play App Signing. Google requires the first upload to be by hand. `eas submit` can
   do later uploads, but it needs a Google service-account key: leave it until there is a reason.

### 8. The store listing [account]

- Name, short description and full description: copy them from `docs/store-listing.md`. No claim the
  apps do not make good on (card payments, areas not served).
- App icon: `marketing/brand/kasi-move/play/customer-icon-512.png` or `driver-icon-512.png`.
- Feature graphic 1024 × 500: `marketing/brand/kasi-move/play/customer-feature-1024x500.png` or
  `driver-feature-1024x500.png`, drawn by `node scripts/make-play-banners.mjs`.
- At least two phone screenshots, better four (the list is in `docs/store-listing.md`), taken on the Redmi
  from the preview build with made-up names, like
  the pamphlets (`marketing/pamphlets/README.md`).
- Category: Maps & Navigation or Travel & Local for Kasi Move; the same for the driver app.
- Contact email and the privacy policy URL (blocker 3).

### 9. App content [account]

- **Privacy policy:** the URL from blocker 3.
- **App access:** choose that parts of the app need a sign-in, and give each app the text of step 9a.
- **Ads:** no.
- **Target audience:** 18 and over (people book rides and work as drivers). Not for children.
- **Content rating:** the IARC questionnaire. Honest answers today: no violence, sexual content,
  gambling or drugs; **people can write to each other about an order** (a customer and the pharmacist, an
  Errand Agent's question about a substitute, a note to the rider), so do not answer that they cannot; the
  support chat is with our team. Where it asks: people can report and block each other, and accept terms of
  use first (ADR 0021); no filter reads messages; **the apps share a
  person's location with another user** (the driver sees the pickup, the passenger sees the driver);
  no digital purchases. Read each question as it is worded on the day. A wrong answer can get an app
  removed ([content ratings](https://support.google.com/googleplay/android-developer/answer/9859655)).
- **Location permissions:** both apps ask for location only while open (foreground). The driver app
  no longer asks Android for background location, which no code used and which Play reviews
  separately with a video. Add it back only with a feature that needs it and Play's declaration.
- **Health apps declaration:** every developer fills it in, even for an app with no health features
  ([declaration](https://support.google.com/googleplay/android-developer/answer/14738291)). For Kasi Move,
  "Medication and Treatment Management" is the category that names pharmacy services. Google does not allow
  apps that help sell prescription drugs without a prescription
  ([health policy](https://support.google.com/googleplay/android-developer/answer/12261419)).
- **Data safety:** the next section.

### 9a. The reviewers' way in [decision] [account]

Google wants sign-in details that always work, from anywhere, without a one-time code, in English
([requirements](https://support.google.com/googleplay/android-developer/answer/15748846)). ADR 0022 says how
ours stay harmless. Do this once, after the version that has it is live:

1. **Choose the numbers and the code.** This writes them to a file outside the repository and shows them once.
   Keep them in the password manager, never in a message or in the repository:

   ```powershell
   $r = { param($max) $b = New-Object byte[] 4; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); ([BitConverter]::ToUInt32($b, 0) % $max).ToString("D6") }; $c = "099" + (& $r 1000000); $d = "099" + (& $r 1000000); $k = & $r 1000000; [IO.File]::WriteAllText("$env:TEMP\review-sign-in.txt", "$c,${d}:$k"); "Kasi Move: $c   Kasi Move Driver: $d   Code: $k"
   ```

2. **Put them in Secret Manager**, then delete the file:

   ```powershell
   gcloud secrets versions add review-sign-in --data-file="$env:TEMP\review-sign-in.txt"
   ```

   ```powershell
   Remove-Item "$env:TEMP\review-sign-in.txt"
   ```

3. **Open the two accounts**, with the two numbers and not the code:

   ```powershell
   gcloud run jobs execute community-ride-migrate --region africa-south1 --args="/repo/node_modules/.bin/tsx,scripts/review-accounts.ts" --update-env-vars="REVIEW_NUMBERS=099NNNNNN/099NNNNNN" --wait
   ```

   The log says `[review-accounts] done`, `"closed":0` the first time.
4. **Switch it on:** `review_sign_in_enabled = true` in `terraform.tfvars`, then plan and apply. The plan changes
   the API service only.
5. **Try it on a phone** in both apps before Google does: book in Kasi Move, accept in Kasi Move Driver.

To close it: `review_sign_in_enabled = false`, apply, and run step 3 with `REVIEW_NUMBERS=off`. Google expects
the details to work for every later update too, so close it only when the apps leave the store or the code leaks.

**The text for Google**, one per app, with the number and the code typed in the Play Console only:

> **Kasi Move.** Sign in with the number and code given here. No SMS is sent: the code never changes. 1. On the
> first screen type the nine-digit number after +27 and tap "Send me a code". 2. Type the six-digit code.
> 3. Accept the terms of use. To test a ride, choose Ride, search for a pickup and a drop-off in South Africa, for example two
> places in Pretoria, and book. The ride waits until the Kasi Move Driver review account accepts it. This is a
> live service with real shops, so this account can browse shops and events, but an order, a shopping list, a
> pharmacy order or a seat on an event trip stops with a message before it reaches them. Payment is in cash
> between people; the app takes none. Account deletion is under Profile, and works on this account.

> **Kasi Move Driver.** Sign in with the number and code given here. No SMS is sent: the code never changes. This
> account is an approved driver with a demo car. Go online and allow location while using the app. It is offered
> only rides booked by the Kasi Move review account: book one there, then accept it here and take it through
> arrived, started and completed. Real passengers are not shown to this account, so event trips are closed to
> it, and the account itself cannot be deleted.

### 10. Data safety form [account]

Mapped from `docs/architecture/security-view.md` (section 1) and the screens. "Collected" means it
leaves the phone for our API. Google's "shared" means passed to a third party; passing a pickup to the
driver the passenger booked is a user-initiated transfer, and Google Maps and Google Cloud process
data for us as service providers, so neither counts as sharing. Fill it in again if any of this
changes. Data is encrypted in transit: the production build refuses an address that is not https.

| Play category, type | Kasi Move | Kasi Move Driver | Why, and the evidence |
|---|---|---|---|
| Location, precise | Collected, optional (an address can be typed) | Collected, required while working | Pickup and drop-off, the driver's position while the app is open (`Ride`, `RideLocation`, `DeliveryLocation`, `Driver.currentLat`; `hooks/useReportPosition.ts`) |
| App activity, other actions | Not collected | Collected: when the driver or rider is online | `OnlinePeriod` (migration `9u_online_periods`): times only, 12 months. Purpose: analytics |
| Personal info, name | Collected, optional | Collected | `User.name`; the operator on a trip sees a first name |
| Personal info, phone number | Collected, required | Collected, required | Sign-in (`User.phone`) |
| Personal info, address | Collected, for deliveries | Not collected | The delivery address at checkout (`store/[id].tsx`) |
| Personal info, other info | Not collected | Collected: document numbers (licence, permit) | `OperatorDocument.referenceEnc`, encrypted, last four shown (`operator.tsx`) |
| Financial info, purchase history | Collected: store orders | Collected: fees owed and paid | `Order`; `LedgerEntry` (events, ADR 0003). No card or bank details: cash only |
| Messages, other in-app messages | Collected: support tickets, reports about people, a shopping list's questions and answers | Same | `SupportTicket`, `TripReport.noteEnc` and `contentEnc`, encrypted; `ErrandItem.question` and `answer` (ADR 0011, 0013, 0017, 0021) |
| App activity, other actions | Collected: who a person blocked, and which terms they accepted | Same | `UserBlock`, `TermsAcceptance` (ADR 0021) |
| App activity, app interactions | Collected: finished and cancelled trips and orders | Same | BigQuery, on since the API went online (`BIGQUERY_DATASET`, `cloudrun.tf`): salted ids, areas of about 1 km, 400 days (`packages/analytics`). Purpose: analytics |
| App activity, in-app search history | Not stored | Not stored | Support chat questions are not stored (ADR 0013) |
| Device or other IDs | Collected: the push token | Collected: the push token | `api/users/push-token`, for trip and order notifications |
| Photos | Collected, optional: a profile photo; a prescription photo, only if the order needs one | Collected: till slips. Optional: a profile photo | `expo-image-picker`: the camera, and for a profile photo also the phone's own picker, which hands over the one picture chosen and needs no photo permission. Private store, no public address. A profile photo is checked by our team, then shown to the other person on a running job and to nobody else (`api/job-photo`); it is deleted when changed, removed or with the account. A prescription is deleted once the order is sealed, declined or cancelled (ADR 0017) |
| Health info | Collected: a pharmacy order's text and messages | Not collected | `Errand.requestEnc`, `ErrandMessage.bodyEnc`, encrypted, read by the customer and the pharmacy only (POPIA s26). Our team sees one message of the pharmacist's only if the customer sends it with a report (ADR 0021) |
| Financial info, payment info | Shown, not collected: the payee's account | Collected: an Errand Agent's bank account | `PayeeAccount`, encrypted (ADR 0017) |
| Files, contacts, calendar, audio | Not collected | Not collected | No such permission |

Purposes to tick: **App functionality** for all of the above, **Account management** for name and
phone, **Fraud prevention, security and compliance** for reports, blocks and document numbers, and
**Personalisation** for order history only because of the suggestions and reminders that a customer
turns on with marketing consent (off by default, `User.marketingConsentAt`). Nothing is used for
advertising, and nothing goes to Meta from the apps (non-negotiable 6).

"Can people ask for their data to be deleted?": **yes**, once this is deployed. The deletion URL is
`/delete-account` on the API's address, the privacy policy URL is `/privacy` (ADR 0019).

### 11. Release

Internal testing first (up to 100 testers by email, no review wait), then closed testing (and the
12 testers for 14 days, for a personal account), then production, each after Google's review. Kasi Move Driver
can stay on closed testing for the operators the owner signs up.

## iOS

The bundle ids are set and the icon has no transparency, as the App Store asks. An iOS build needs an
Apple Developer account (US$99 a year **[account] [money]**) and is not planned.

## When something changes

- New artwork: edit the SVGs in `marketing/brand/kasi-move/`, run `node scripts/make-app-icons.mjs`,
  commit both, and raise `versionCode`.
- A new area: change `AREA` in both `constants/brand.ts` files (the look check fails if they differ),
  and the pamphlets.
- After the first build, change this file's state line and the AGENTS.md rows from CONFIGURED to
  WIRED, naming the build.
