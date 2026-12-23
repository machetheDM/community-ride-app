# 0016. Sign-in codes go out through a South African SMS gateway, as a named exception to GCP-only

- Status: Accepted
- Decided: 19 December 2026, by the owner: **SMSPortal**, with BulkSMS.com as the fallback, under the
  narrow exception to non-negotiable 5 quoted below.
- Amended: 19 December 2026, **BulkSMS.com is built first**, because the owner already holds an
  account with API tokens; SMSPortal stays the alternative. See "Note: BulkSMS first" below. The
  transport is built (gaps item 23) and, since 23 December 2026, WIRED: codes from the live API reached
  the owner's phone, and a fourth within fifteen minutes was refused (item 24).

## Context

Everyone signs in with a mobile number and a six-digit code (`packages/db/src/otp.ts`). The rules
around the code are built and tested: one live code per number, five guesses per code, a lockout
after ten wrong guesses in fifteen minutes, and a send cap of three codes in fifteen minutes and ten
a day per number (threat model AU-1 to AU-3). The code is handed to an `SmsTransport`, and the only
transport is the development console. In production `smsTransportFromEnv` returns nothing and
`POST /api/auth/request-otp` answers 503, on purpose (an AGENTS.md refusal): a deployment today can
sign nobody in. This is the biggest launch blocker (`docs/architecture/gaps.md` items 3, 23, 24).

Two rules pull against each other:

- **Non-negotiable 5 and ADR 0007:** GCP is the only cloud for services, and Meta is the one outside
  service. A South African SMS gateway would be a second outside service.
- **ADR 0010:** sign-in issues our own 15-minute access token and a rotating refresh token with reuse
  detection. Google's phone sign-in is GCP, but it is built around Google's own tokens and a
  verification step on the phone, so it changes how sign-in works.

POPIA applies either way: the phone number and the message leave our systems for an operator
(s21 needs a written contract with it), and if that operator keeps data outside South Africa, s72
needs a lawful ground for the transfer.

## The options

### A. Google Identity Platform phone sign-in (Firebase phone auth is the same product)

**Price.** $0.09 per SMS sent to South Africa (ZA), the first ten SMS a day not billed; any other
country is $0.43 [S1]. Phone users are billed per SMS, not per monthly active user [S1]. Firebase
phone auth bills "per SMS sent" at the Identity Platform rates and only on the paid Blaze plan [S5];
without the Identity Platform upgrade it stops at 3,000 SMS a day [S6]. So (c) is not a cheaper or
different option, only a lower ceiling.

**Limits.** Five verification SMS per number per four hours; 150 verification requests per IP
address an hour; 50 SMS a minute and 500 an hour per IP address; no daily cap once billing is on
[S2]. A project can allow SMS to a list of countries only (an allowlist-only "SMS region" policy)
[S3], and reCAPTCHA SMS defense scores each request for toll fraud [S4]; its price was not found.

**How it signs in.** The phone, not our server, asks Google to send the code: the app calls
`signInWithPhoneNumber` with a reCAPTCHA verifier (the native SDKs check the app by the platform's
own means instead; not read today), and Google sends and checks the code [S7]. Our server never sees or chooses the code,
and the SMS text is Google's. The result is a Google ID token that lives one hour, with a refresh
token that lasts until the user is deleted, disabled or makes a major account change; checking for
revocation costs a network round trip per check [S8].

Two ways to fit it to ADR 0010:

- **A1, Google's tokens replace ours.** ADR 0010 is superseded. We lose rotation with reuse
  detection, signing out one phone, and the `auth.refresh.*` audit rows; the access window grows
  from 15 minutes to an hour. Not worth considering further.
- **A2, exchange.** The app signs in with Google, then sends the Google ID token to a new
  `POST /api/auth/exchange`. The API verifies it, reads the `phone_number` claim and issues our own
  token pair, so ADR 0010 holds from that point on. Our code rules in `otp.ts` would no longer guard
  the apps; Google's limits would.

What A2 costs besides money:

- **The apps need native Firebase code.** Phone sign-in on Android and iOS goes through a native
  module (React Native Firebase), which Expo Go cannot load. Phone tests (`docs/phone-testing.md`)
  would need a development build instead of Expo Go. This is a known Expo constraint, not tried here.
- **The portal's CSP.** The portal signs merchants in with the same codes. The web SDK needs
  reCAPTCHA scripts and frames from Google on the sign-in page, which the nonce-only `script-src`
  (`apps/merchant-portal/src/proxy.ts`) refuses today. It can be allowed, but it is a hole in a
  policy that was hard to get right.
- **Two sign-in systems.** The portal could keep `otp.ts` with no transport, or move to Google too;
  either way the code rules we tested stop being the ones that protect sign-in.
- **Data location.** No location setting for Identity Platform or Firebase Authentication data was
  found: Firebase's list of products with a location setting does not include Authentication [S9].
  Google also says that phone numbers given for authentication "will be sent and stored by Google
  to improve our spam and abuse prevention across Google services" [S7]. That is a use beyond our
  purpose (POPIA s13 and s15), and with no stated location it is an s72 transfer as well. GCP-only
  does not make the POPIA question go away here.

### B. A South African SMS gateway behind our own `SmsTransport`

`otp.ts` keeps every rule; the gateway only carries the text. ADR 0010 is untouched. No alphanumeric
sender ID is offered in South Africa on any of the three, so the message names the brand in its body.

| | SMSPortal | BulkSMS.com | Clickatell |
|---|---|---|---|
| Price per SMS to a South African mobile, smallest tier | R0.27 excl. VAT for a 500+ bundle; R0.25 for 1,001+; R0.23 for 5,001+; R0.20 for 10,001+ [S10] | 39.12c incl. VAT for 200 credits (34.0c excl.); 35.00c for 1,000 (30.4c); 30.82c for 5,000 (26.8c); one credit per SMS on every mobile network, 2.5 for landlines [S13] | "$0.01358" for 0 to 9,999 a month, an "indicative" country average; the price paid is per operator, the currency is not stated, and billing may be in ZAR [S18] |
| Free to try | 100 SMS [S10] | Not stated | Not stated |
| Sender ID | Not documented for South Africa [S12] | "Sender IDs are not available in South Africa" [S14] | Every sender ID is "overwritten with a local number" [S19] |
| Delivery reports | Webhooks over HTTPS, statuses such as DELIVRD, UNDELIV, EXPIRED [S12] | "where available", kept 30 days; failed messages are still paid for [S15] | Not found on the readable pages |
| API | REST and JSON; Basic auth with a client ID and API secret returns a token valid 24 hours [S12] | REST and JSON is the recommended API [S17]; auth details not readable without JavaScript | "One API"; the documentation link was broken on the day [S20] |
| Company | SMSPortal (Pty) Ltd, South Africa [S11] | Celerity Systems (Pty) Ltd for South African customers [S15] | Clickatell Corporation, Delaware, USA [S20] |
| Where data is kept | Teraco data centres in South Africa (clause 5.1); offshore providers allowed with protection "at least as good as" South African law (clauses 6.2, 9.4) [S11] | Not stated; cross-border transfer by the customer's consent [S16] | "AWS Ireland – all messaging and transaction services", in a notice last changed February 2021 [S20] |
| POPIA s72 | Probably not needed if messages stay at Teraco; confirm in the operator contract | Unknown until they say where | Needed (Ireland, with a US parent) |

### Cost a month

Assumptions: 1.3 SMS per sign-in on average (three in ten people ask for one resend), and a
ceiling of 3 per sign-in, which is what the per-number send cap allows in fifteen minutes. Rand
at R17 to the dollar (the latest dated rate found was R16.64 on 2 October 2026 [S21]; rounded up so
the dollar prices are not flattered). Prices exclude VAT; BulkSMS's are converted from its
VAT-inclusive figures. Google's ten free SMS a day are counted as 300 a month, which flatters it
slightly: the allowance does not roll over from quiet days. Each gateway is priced at the bundle
that covers the month.

| Sign-ins a month | SMS (expected / ceiling) | Identity Platform | SMSPortal | BulkSMS.com | Clickatell (indicative) |
|---|---|---|---|---|---|
| 200 | 260 / 600 | about R0 / R459 | R70 / R162 | R84 / R183 | R60 / R139 |
| 1,000 | 1,300 / 3,000 | R1,530 / R4,131 | R325 / R750 | R370 / R804 | R300 / R693 |
| 5,000 | 6,500 / 15,000 | R9,486 / R22,491 | R1,495 / R3,000 | R1,627 / R3,473 | R1,501 / R2,741 |

Per SMS, Google costs about R1.53 against R0.20 to R0.34 for the gateways: five to seven times as
much once past the free 300. ADR 0010 already keeps sign-ins rare (a phone in use refreshes for up to
90 days without a new code), so most of these numbers are new phones and new customers.

### WhatsApp, later

WhatsApp authentication messages are left out. Meta is our outside service for marketing; routing
sign-in through it would tie the ability to sign in to the Facebook relationship, and not every
customer has WhatsApp data. Worth a record of its own if SMS delivery proves poor.

## Decision

**Decision (the owner, 19 December 2026): B, with SMSPortal**, and BulkSMS.com as the fallback. The exception below is now in AGENTS.md non-negotiable 5 and ADR 0007.

**Recommendation: B, with SMSPortal**, and BulkSMS.com as the fallback, under a written exception to
non-negotiable 5 that is as narrow as it can be. Reasons:

1. **Cost.** At every volume past the first 300 SMS a month it is about a fifth of Identity
   Platform's price. At 1,000 sign-ins a month that is R325 against R1,530.
2. **Nothing else changes.** ADR 0010 stands as built and tested. The code rules in `otp.ts`, their
   tests and their audit stay the ones that guard sign-in, for the apps and the portal alike. The
   seam exists (`SmsTransport`), so the work is one small transport (gaps item 23).
3. **Expo Go keeps working** for phone tests, and the portal's CSP stays as strict as it is.
4. **POPIA is simpler, not harder.** A South African company that says it hosts in South African
   data centres, acting as our operator under a contract, against a Google service with no location
   setting that keeps phone numbers for its own abuse prevention.

What B gives up, honestly:

- **A second outside service**, which is exactly what non-negotiable 5 exists to prevent. The
  exception should read: *"GCP only for cloud services. Meta is the one outside service for
  marketing. An SMS gateway (ADR 0016) carries sign-in codes and nothing else: it receives a phone
  number and the code's text, never a name, address, trip or order."* The owner accepted it
  on 19 December 2026; it is in AGENTS.md and ADR 0007.
- **Pumping protection is ours to build.** Google offers a country allowlist and fraud scoring; we
  have `+27` mobiles only and per-number caps, which do not bound spend across many numbers (threat
  model AU-9). Item 23 adds a ceiling for the whole platform a day, and a prepaid balance is itself a
  hard limit on loss.
- **Less GCP evidence for the portfolio** than Identity Platform would leave. The gateway path leaves
  other evidence: a tested transport, a measured cost per sign-in, and a pumping control with a test.

If the owner puts the GCP-only rule above cost, take **A2** (the exchange), not A1, and supersede
this record.

## Note: BulkSMS first (19 December 2026)

The owner already holds a BulkSMS.com account with API tokens, and SMSPortal has no account yet, so
gaps item 23 builds the **BulkSMS** transport first. SMSPortal stays the alternative: it is a second
class behind the same `SmsTransport` and a new `SMS_PROVIDER` value, with nothing else changed. The
reasons for SMSPortal above still hold (price, Teraco hosting); two of BulkSMS's unknowns are the
owner's to close before launch, as for any gateway: where BulkSMS keeps messages (s72, [S16]) and its
operator terms (s21).

What was built differs from the design below in three places, each on purpose:

- **Variable names name the provider**: `BULKSMS_TOKEN_ID` and `BULKSMS_TOKEN_SECRET`, Secret
  Manager `bulksms-token-id` and `bulksms-token-secret`, not the neutral `SMS_API_CLIENT_ID` and
  `SMS_API_SECRET`. BulkSMS calls them a token id and secret, and a provider's key can then never
  be sent to another provider's endpoint after a switch. A change of gateway changes two names in
  Terraform; that is the price.
- **The ceiling is a counter**, `SmsDailyCount` (migration `9j_sms_daily_ceiling`), one row per South
  African day, taken by one conditional `UPDATE … WHERE sent < ceiling`. Counting `OtpCode` rows
  would let parallel requests overshoot, and the nightly prune deletes those rows. The day is a
  calendar day in South Africa, not a rolling 24 hours.
- **The portal is counted but not refused** by the ceiling: it sends only to merchant and admin
  numbers it already holds, so it cannot pump, and an admin must be able to sign in during an attack.

The API reference was read on 19 December 2026 (https://www.bulksms.com/developer/json/v1/, the
OpenAPI document it renders, and its error list): `POST https://api.bulksms.com/v1/messages`, Basic
auth with the token id and secret, `201` on success, problem bodies for 400, 401, 403 (credits or
quota) and 429 or 5xx. The request carries `to` and `body` only. BulkSMS also offers a daily **quota**
per account, a second ceiling the owner can set there.

## The transport (design only; built in gaps item 23, after the decision)

**Environment** (both the API and the portal, because both issue codes through `@ride/db/otp`):

| Variable | Meaning |
|---|---|
| `SMS_PROVIDER` | `console` (development, as now) or the chosen gateway, e.g. `smsportal`. Any other value, or a missing secret, in production returns no transport, and the route still answers 503 |
| `SMS_API_CLIENT_ID`, `SMS_API_SECRET` | The gateway's credentials, from Secret Manager. Neutral names, so a change of gateway changes no Terraform |
| `SMS_DAILY_CEILING` | Codes the whole platform may send in 24 hours; past it, sign-in answers 503 and an alert fires (AU-9). Default chosen from the expected volume, e.g. 3 × the expected daily sign-ins |

**Secret Manager:** `sms-api-client-id` and `sms-api-secret`, added to `secret_ids` and to both
`api_secret_ids` and the portal's list in `infra/gcp/secrets.tf`, values added with the PowerShell
steps in `docs/deploy.md` step 6, never through Terraform.

**Interface.** `SmsTransport.send(to, text)` stays as it is. The gateway transport:

- one HTTPS request with a 5-second timeout and **no retries**: a retry is a second paid message, and
  the person's own resend is the retry, counted by the send cap;
- throws on any failure, which `issueOtp` already handles by burning the code; the route maps a
  thrown send to 503, never "sent";
- logs the gateway's message id and `maskPhone(to)`, never the code or the full number;
- keeps the message to one GSM-7 segment (160 characters), with the brand first, since no sender ID
  is shown: "Kasi Move: your sign-in code is 123456. It expires in 10 minutes. Never share it."
  (the text now says Community Ride; item 23 changes it).

**Tests.** Unit tests inject `fetch`, as everywhere (`apps/api/src/test/setup.ts`); they never reach
the network. A recording stand-in, `recordingSmsTransport`, keeps sent messages in memory for route
tests. `smsTransportFromEnv` gets cases for production with and without both secrets. The ceiling
gets a test: the ceiling-plus-one request answers 503. Only gaps item 24 sends a real message, to the
owner's own phone.

**Before item 23 (the owner's steps; each needs a credential or a contract):** choose; open the
account; read and sign the gateway's operator terms (POPIA s21) and get in writing where messages
are stored (s72); buy a small first bundle; set a low-balance alert at the gateway.

## Consequences

- If B: a second outside service, named in AGENTS.md, ADR 0007 and the threat model's boundary B3.
  The prepaid balance must be topped up; an empty balance looks like an outage (503 on sign-in), so
  the low-balance alert matters.
- If A2: native Firebase modules in both apps, development builds for phone tests, reCAPTCHA in the
  portal's CSP, and a second record to supersede this one.
- Either way the first real code to a phone is gaps item 24, and the send cap is seen there.

## How we know it holds

Once built (items 23 and 24): the transport's unit tests and the ceiling test in CI; a dated note of
a code received on a phone and the fourth request in fifteen minutes refused; the month's SMS count
from `OtpCode` rows against the gateway's invoice, which also measures the resend rate assumed above.

## Sources

All read on **19 December 2026**. Prices are public list prices on that day; none is a quote, and
none was asked for.

- [S1] Identity Platform pricing: https://cloud.google.com/identity-platform/pricing
- [S2] Identity Platform quotas: https://docs.cloud.google.com/identity-platform/quotas
- [S3] SMS regions: https://docs.cloud.google.com/identity-platform/docs/admin/sms-regions (read
  through a search engine's summary; the page itself was not opened)
- [S4] reCAPTCHA SMS defense: https://docs.cloud.google.com/identity-platform/docs/recaptcha-tfp
  (from search results; no price found)
- [S5] Firebase pricing: https://firebase.google.com/pricing
- [S6] Firebase Authentication limits: https://firebase.google.com/docs/auth/limits
- [S7] Firebase phone sign-in on the web: https://firebase.google.com/docs/auth/web/phone-auth
- [S8] Firebase sessions: https://firebase.google.com/docs/auth/admin/manage-sessions
- [S9] Firebase locations: https://firebase.google.com/docs/projects/locations (Authentication not
  listed; Google's Identity Platform data-residency page answered 404)
- [S10] SMSPortal SMS pricing, South Africa, ZAR: https://smsportal.com/pricing/sms (prices load by
  JavaScript; read in a browser)
- [S11] SMSPortal privacy policy, "as at 13 May 2023": https://smsportal.com/privacy-policy
- [S12] SMSPortal developer documentation: https://docs.smsportal.com/docs/rest.md,
  https://docs.smsportal.com/reference/authentication.md, https://docs.smsportal.com/docs/webhooks.md,
  https://docs.smsportal.com/docs/delivery-statuses.md
- [S13] BulkSMS.com pricing, South Africa: https://www.bulksms.com/pricing/ (read in a browser)
- [S14] BulkSMS.com, South Africa: https://www.bulksms.com/countries/s/south-africa
- [S15] BulkSMS.com FAQ: https://www.bulksms.com/support/frequently-asked-questions.htm
- [S16] BulkSMS.com privacy policy, updated 21 October 2025:
  https://www.bulksms.com/company/data-processing-and-privacy-policy.htm
- [S17] BulkSMS.com developers: https://www.bulksms.com/developer/
- [S18] Clickatell bulk SMS South Africa: https://clickatell.com/promotions/bulk-sms-south-africa
- [S19] Clickatell, South Africa regulations: https://www.clickatell.com/sms-country-regulations/south-africa
- [S20] Clickatell privacy notice, last changed February 2021:
  https://www.clickatell.com/legal/general-terms-notices/privacy-notice/ ; documentation:
  https://help.clickatell.com/developer/
- [S21] Rand to dollar, 2 October 2026: https://www.exchange-rates.org/converter/usd-zar (through
  search results; no rate dated December 2026 was found)
