# 0018. Calls between an operator and a customer: data first, then a masked number

- Status: **Proposed.** The order (data call first, masked call second) is the owner's decision of
  21 December 2026. The providers, the accounts, the money and the numbers marked *proposed* below are
  still the owner's to decide.
- Built so far: the interim fix only (below). No call feature exists, no account was opened and no call
  was made. Everything else here is PLANNED.

## Context

The call buttons in both apps open the phone's dialler with the other person's real number
(`apps/customer-app/app/ride/[id].tsx`, `apps/driver-app/app/ride/[id].tsx`,
`apps/driver-app/app/delivery/[id].tsx`). So the caller's airtime pays, and each side keeps the
other's number for good. The owner decided (backlog R11):

1. First try an in-app call over data: no airtime, no number shown.
2. If the other person cannot be reached that way, use a masked call: both sides see one Kasi Move
   number and the platform pays per minute.
3. Until then, keep today's calls but never show a full number on screen.

Non-negotiable 5 allows GCP, Meta and one SMS gateway (ADR 0016), which may carry sign-in codes and
nothing else. **No GCP product we use connects ordinary phone calls, so any masked call needs a second
named exception.** ADR 0016's exception does not cover it.

## The interim fix (built)

- No app screen shows anyone's full number, the person's own included: the last four digits at most
  (`maskPhone` in both apps' `lib/phone.ts`). The portal's sign-in page does the same.
- The API sends the other side's number only on `GET /api/rides/{id}` and `GET /api/orders/{id}`, only
  while the job is active, because those two screens have a call button. Lists, accepts and status
  changes no longer carry it (`DialOption` in `apps/api/src/lib/views.ts`).
- Admin-only portal pages still show full numbers: an admin has to be able to phone a member, and
  those views are audited.

**What it does not fix.** The app hands the number to the phone's dialler, which shows it and keeps it
in the call log, and the person called sees the caller's number. Someone who reads the API's answer
with their own token also sees it. Only R11 itself closes that.

## Part 1: the data call

Both options carry sound by WebRTC, and both need native code that **Expo Go does not have**: the
config plugin [S1] and LiveKit's Expo guide [S2] each say so. So R11 needs a development build (the
`development` profile in `apps/*/eas.json`, never run) and an Expo account. The rest of the apps can
still be tested in Expo Go if the call button falls back to the dialler there.

One version risk: the plugin's table, read on 21 December 2026, lists Expo SDK 56 as its newest [S1].
Our apps are on SDK 58. The first step of the build is to prove that it compiles.

| | A. WebRTC with our own relay on GCP | B. A managed service (LiveKit Cloud) |
|---|---|---|
| How | The phones connect to each other through a TURN relay (coturn) on a small Compute Engine VM. Our API passes the set-up messages and issues relay passwords that last minutes | The phones join a room on LiveKit's servers with a token from our API |
| Outside service | None: GCP only | A new one, so a third exception |
| Price read | An e2-small VM was $0.016752855 an hour in the page's default region, Iowa [S3], about $12 a month. **The Johannesburg price and the price of data leaving it were not read** | Free plan: 5,000 WebRTC minutes a month. Ship, $50 a month: 150,000 minutes, then $0.0005 a minute [S4]. Two people for one minute are two minutes |
| Where the sound goes | A VM in `africa-south1` | LiveKit lists a Johannesburg region [S5], but pinning traffic to a region starts on the $500 Scale plan [S4], so on a cheaper plan it may leave South Africa (POPIA s72) |
| Work for us | More: the VM, its patches and firewall, the set-up messages, reconnection | Less: LiveKit's SDK does most of it |

**Recommendation: A.** It keeps the GCP-only rule and keeps the sound in South Africa. Two conditions:

- **Relay only.** Each phone connects to the relay and never directly to the other phone. A direct
  connection would tell each side the other's internet address, which swaps one identifier for another.
- **It is a VM.** A TURN relay needs UDP ports, and Cloud Run handles even WebSockets as HTTP requests
  [S6]. This would be our first VM: a new thing to patch and watch.

If the first build shows that set-up or reconnection is too much to maintain, B is the way out, with
its own exception.

**Ringing.** A closed app has to be woken by a push. On Android, an incoming-call screen uses the
full-screen notification permission; for apps targeting Android 14 and later, Google Play grants it by
default only to calling and alarm apps, after a declaration [S7]. Whether Kasi Move qualifies as a
calling app is Google's decision, so the design must also work with an ordinary loud notification. FCM
is CONFIGURED, not live. iPhones have their own call rules, not researched here.

**What it costs the user.** No airtime, but some data: by our own estimate, well under 1 MB a minute for
speech. This has not been measured.

## Part 2: the masked call

There are two ways to connect it, and they answer "who pays" differently:

- **Call-back.** The caller presses Call and our server has the provider phone both people and join
  them. Each sees the Kasi Move number. **The platform pays for both legs; neither person uses
  airtime.** The caller's app must be able to reach our server.
- **Dial-in.** The caller dials the Kasi Move number, and the provider asks our server whom to connect.
  It works with no data at all, but **the caller's airtime pays for their own leg**; the platform pays
  for the other.

**Recommendation: call-back whenever the caller has data, dial-in only when they have none.** Call-back
also tells the server exactly which job the call is about. With dial-in it must work that out from the
caller's number, and refuse if that person has no active job.

### Providers, from pages read on 21 December 2026

Only prices on a page that was opened and read are given. Call-back for one minute is two outbound
calls; that column is our arithmetic, and excludes number rental.

| Provider | Published price | One call-back minute | What is not known |
|---|---|---|---|
| CM.com | Calls starting in South Africa, excl. VAT, billed per second: MTN and Vodacom R0,2871 a minute, Cell C R0,3917, Telkom Mobile R0,4119 [S8] | R0.57 to R0.82 | The price is for its SIP trunk. Whether that includes joining two calls from an API, a +27 number and its rental: ask |
| Twilio | To mobile from a Twilio South African number, $0.0499 a minute; incoming $0.0107 a minute; a mobile number $4.00 a month [S9] | $0.0998 | Data location. Its ready-made masking product, Proxy, is a public beta with no SLA [S10], so we would use the plain voice API |
| Plivo | To South African mobiles, $0.3390 a minute; incoming calls "Not Supported" [S11] | $0.678 | Ruled out: the dearest, and no dial-in |
| Infobip | Has a number-masking product that asks our server whom to connect [S12] | Not found | Price and South African numbers: ask |
| Africa's Talking | Its pages refuse automated reading | Not read | A search result quoted rand prices; they are not repeated here because the page was not read |

Twilio lists what a business must supply for a South African mobile number: its registration, proof of a
South African address, and the ID of an authorised representative [S13]. Expect the same elsewhere. Those
documents are the owner's to give.

**Recommendation:** ask CM.com and Infobip for a written quote first. CM.com's published price is low and
in rand. Twilio is the only one read whose whole price is public, so it is the fallback and the benchmark.
Keep the provider behind one interface, as `SmsTransport` does for SMS, so that it can change.

### The exception this needs

> One voice provider may receive the two phone numbers of an active job, for the length of a call, to
> connect a masked call. It receives no name, address, order, trip or role, and it records nothing.

It becomes part of non-negotiable 5 only if the owner accepts this ADR.

## When the fallback starts

The server decides, not the app, and it tries the data call first every time.

| What happens | Then |
|---|---|
| The other person's app has not answered the server's push within 10 seconds (offline, no data, app removed) | Offer the masked call |
| It rings for 30 seconds with no answer | Offer the masked call |
| The call connects but the sound drops and does not return within 10 seconds | Offer the masked call |
| The other person presses Decline | **No fallback.** They said no; ringing them another way would go around it |
| The caller has no data | The app shows the Kasi Move number to dial |
| A limit below is reached, or the provider is down | Say so, and point to the Help chat. Never fall back to the real number |

"Offer" means that the caller taps once more. A paid call never starts by itself.

## Who pays

- **Data call:** each person's own data, and our relay.
- **Masked call:** the platform, per minute, from the 5 points of our 30% set aside for running costs.
  Nothing is added to the fare, and no ledger entry is raised against a member.
- **In proportion:** on a R50 ride our fee is R15 and the running-cost share is R2.50. At CM.com's
  dearest published rate (R0.82 a call-back minute) R2.50 buys about three minutes. So the limits below
  matter, and the data call has to be the normal route.

## Limits (all proposed, all settings)

- Only the two people on an **active** job may call each other: from accepted until completed or
  cancelled, checked in the database on every attempt.
- A masked call lasts at most **3 minutes**, with a warning tone at 2 minutes 30.
- At most **3 masked calls and 6 masked minutes** a job, for both people together. The worst case is
  R4.94 a job at R0.8238 a minute.
- At most **10 call attempts** a job of any kind, so that ringing cannot be used to harass.
- A **platform-wide daily ceiling** of masked minutes, proposed at 200 (at most about R165 a day), taken
  by one conditional update as `SMS_DAILY_CEILING` is. An unset or unreadable value means the default,
  never "no limit".
- Calls go to South African mobile numbers only, plus a spending limit in the provider's own account.

## POPIA

- **No recording, ever:** not by us, and switched off at the provider. A recording would hold a third
  person's words and needs its own lawful basis.
- **What we keep for a call:** the job's id, which side called, data or masked, start time, length, how it
  ended, and the cost. No phone number and no sound.
- **How long:** *proposed* 90 days, then the nightly prune deletes the row, long enough for a dispute or a
  safety report. **The owner decides** (s14), together with trips and orders.
- **The provider keeps its own call records, with both numbers.** It is our operator: it needs a written
  contract (s21), a stated retention, and a ground for the transfer if it keeps them outside South Africa
  (s72). Ask all three in the quote.
- **Tell people.** The privacy policy, which Google Play also needs, must name the call provider. The apps
  must ask for the microphone only when someone first places or answers a call.
- **RICA.** Whether offering calls makes Kasi Move responsible for customer identification or call records
  under RICA was **not established**. Ask the attorney and the provider before launch.

## Threats

`docs/threat-model.md` section 6d: CA-1 is the interim fix, DONE. CA-2 to CA-7 are PLANNED, and each needs
a test before the feature is switched on.

## Build order, once the owner accepts

1. A development build on one Android phone, with the WebRTC module compiling on SDK 58.
2. The relay and the data call between two phones, off by default. Measure how often it connects on real
   township mobile data. This number decides how much the fallback will cost.
3. The call record, the limits and their tests.
4. The provider behind an interface, tested with an injected stand-in. Then a live test, made by the owner.
5. Remove `phone` from the ride and order answers. From then on neither app ever receives a number.

## Alternatives considered

- **Keep `tel:` for good.** Free for us, but it leaves both numbers in both call logs.
- **Masked calls only.** Simpler, with no development build, but every call costs us money.
- **Data calls only.** No provider and no exception, but it fails for the people with no data, who are part
  of the market this is for.
- **WhatsApp calls.** They show each side the other's number.
- **In-app text messages.** Cheap, and worth considering beside calls, but a driver should not be typing.

## Consequences

- Expo Go stops being enough to test one feature.
- We run a VM, and hold a second outside contract that touches phone numbers.
- An outage of the relay and the provider together leaves no way to call. The Help chat is the last route.

## How we know it holds

Now: `apps/api/src/test/unit/phone-on-screen.test.ts` reads every screen's code and fails the build if one
shows a whole number; `views.test.ts`, `drivers.int.test.ts` and `dispatch.int.test.ts` prove which answers
carry a number.
When built: a call outside an active job is refused; the minute after the ceiling is refused; no answer from
any route carries a phone number.

## What the owner decides

1. Accept data calls with our own relay on GCP (option A)?
2. Which voice provider, after the quotes, and accept the exception above? Opening the account and supplying
   the business documents are the owner's.
3. Call-back, where we pay both legs, as the normal masked call?
4. The limits: 3 minutes a call, 6 minutes a job, 200 minutes a day.
5. How long call records are kept (proposed 90 days).

## Sources, read 21 December 2026

- [S1] Expo config plugin for react-native-webrtc: https://github.com/expo/config-plugins/tree/main/packages/react-native-webrtc
- [S2] LiveKit, Expo quickstart: https://docs.livekit.io/transport/sdk-platforms/expo.md
- [S3] Google Cloud, general-purpose VM prices: https://cloud.google.com/products/compute/pricing/general-purpose
- [S4] LiveKit pricing: https://livekit.com/pricing.md
- [S5] LiveKit regions and endpoints: https://docs.livekit.io/deploy/admin/regions/endpoints.md
- [S6] Google Cloud, WebSockets on Cloud Run: https://docs.cloud.google.com/run/docs/triggering/websockets
- [S7] Google Play, foreground service and full-screen intent: https://support.google.com/googleplay/android-developer/answer/13392821
- [S8] CM.com, SIP trunk South Africa: https://www.cm.com/en-za/voice/sip-trunk/
- [S9] Twilio, voice pricing for South Africa: https://www.twilio.com/en-us/voice/pricing/za
- [S10] Twilio Proxy: https://www.twilio.com/docs/proxy
- [S11] Plivo, voice pricing for South Africa: https://www.plivo.com/voice/pricing/za/
- [S12] Infobip, number masking: https://www.infobip.com/docs/voice-and-video/number-masking
- [S13] Twilio, South Africa regulatory guidelines: https://www.twilio.com/en-us/guidelines/za/regulatory
