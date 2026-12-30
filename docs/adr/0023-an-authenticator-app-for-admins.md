# 0023. An admin also shows a code from an authenticator app

- Status: Accepted
- Decided: 28 December 2026, by the owner ("Yes, add it")

## Context

Everyone signs in to the portal with a code by SMS. For an admin that is one step too few: the admin's
account opens every person's records, every fee and every approval, and a text message can be read by
others:

- somebody with the admin's SIM, stolen or swapped at a shop;
- somebody who has taken over the API's server. It cannot read or write the portal's codes in the
  database (OC-8), but it holds the BulkSMS token, and BulkSMS's reference says a token can list the
  messages already sent, with their text (threat model OC-9).

## Decision

1. **An admin signs in with the SMS code and then a six-digit code from an authenticator app** (RFC 6238, as
   Google Authenticator and the others read it). It is not optional. Store owners sign in as before.
2. **The first sign-in sets the app up**, before anything opens: scan a square, type the code it shows,
   save eight recovery codes. The secret waits in that browser's own signed, encrypted cookie until a code
   confirms it, and is only then stored, so nobody's half-finished set-up becomes the admin's.
3. **A set-up is never replaced by a sign-in.** Moving to another phone asks for a code from the present
   app, or a recovery code, on the page "Sign-in security". So do new recovery codes.
4. **The API has no right on the table** (`AdminAuthenticator`, migration `9v_admin_authenticator`). The secret
   is encrypted there and the recovery codes are hashes. No app role may delete a row.
5. **Five wrong answers in fifteen minutes** stop even the right one until the time has passed. Each code
   works once. Only somebody who already has the SMS code reaches this step, so a stranger cannot use it to
   lock an admin out.
6. **An admin's session says that the second step was passed**, and the portal refuses one that does not. No
   other way of starting a session, present or future, can leave the step out by accident. Admin sessions
   from before this version end when it goes live.
7. **For an admin who has lost the phone and the codes**, the owner runs one job as the database's owner
   (`docs/deploy.md` step 8b). It removes the app, ends the admin's sessions and writes an audit row.

## Alternatives considered

- **A separate BulkSMS account for the portal.** Closes OC-9 but not a stolen or swapped SIM, and is one
  more account to pay for and watch.
- **Passkeys.** Stronger: a false sign-in page cannot use one, while a code can be typed into it and
  passed on within the minute. More to build and to recover from for one admin. The next step up if there
  are more admins, and nothing here stands in its way.
- **Asking only when something changes, or only sometimes.** The admin pages show personal data from the first
  screen, so the check belongs at the door.
- **The portal's own secret as the encryption key**, which the API does not hold. Changing that secret, the
  quickest way to end every session, would then lock every admin out. `FIELD_ENCRYPTION_KEY` is shared
  with the API, so what keeps the API out is the missing database right, not the key.

## Consequences

- The owner needs a phone with an authenticator app at the first sign-in after this goes live, and should
  do it at once: until then, the SMS code alone still sets up the app.
- Losing the phone and the codes together means running a job, which only the project's owner can.
- One small package joins the portal, `uqr` 0.1.3 (MIT, no dependencies of its own), to draw the square on our
  own server: no outside service sees the secret. The codes themselves are Node's own cryptography.
- No new secret, setting or cost.

**What this does not close:** an admin's number can still sign in to the *phone apps'* API with an SMS code
alone, and there the ADMIN role reads every ride, order and driver, and can move an order's status (threat
model OC-13, open). Neither app has a screen for it.

## How we know it holds

`apps/api/src/test/integration/admin-authenticator.int.test.ts` runs the portal's real actions as
`ride_portal`: the first set-up, one use per code even for requests sent together, the limit, a stranger who
reads the texts, a set-up begun before the admin's, the API's role refused, and the job. With the old
sign-in put back on purpose, 15 of its 16 tests fail. `totp.test.ts` uses the RFCs' own test vectors.
Seen in a browser on 28 December 2026 at desktop and phone width, with a separate QR reader and code
calculator in place of the app. Live since 30 December 2026 (run 52792546425), and the
owner set up a real app on it that day. **Not tried yet:** a recovery code, and the job for a lost phone.
