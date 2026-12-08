# 0010. Mobile sign-in is a 15-minute access token and a rotating refresh token

- Status: Accepted
- Decided: 1 December 2026

## Context

The customer and operator apps signed in by SMS code and received one JWT that lasted 30
days (threat model AU-4). Earlier work made the server re-read `isActive`, the role and
`User.tokenVersion` on every request (`requireActiveUser`, `d7b4f1e`, `7cd6ee8`), so a
suspension or "sign out everywhere" already took effect at once. What was left:

- a token copied off a phone, out of a log or from a proxy stayed usable for up to 30 days,
  and nothing would notice;
- the only revocation was all-or-nothing: no way to sign out one phone;
- each forced sign-in costs an SMS, which costs us money, so the fix should not make people
  sign in more often than every 30 days of inactivity.

## Decision

**Access token.** An HS256 JWT, as before (issuer, audience and algorithm pinned, AU-5), now
with `typ: "access"` and a 15-minute lifetime, enforced twice: `expiresIn` when signing and
`maxAge` when verifying, so a token signed with a longer `exp` by mistake still dies at 15
minutes (`apps/api/src/lib/auth.ts`). `requireActiveUser` still reads the user from the
database on every request; the token's role remains a hint for screens.

Why 15 minutes: suspension and sign-out-everywhere do not depend on it, because of the
per-request read. It bounds the two things that read cannot see: an access token copied while
the user's own session carries on, and the last access token of a phone signed out on its own
(the refresh family is revoked, the access token is not). Shorter would mean more refreshes on
2G for little gain; an hour would quadruple the window.

**Refresh token** (`packages/db/src/refresh.ts`, migration `7_refresh_tokens`):

- Opaque: `rt1_` and 32 random bytes in base64url. The prefix lets a secret scanner find one.
- Stored only as HMAC-SHA256 under `REFRESH_TOKEN_HASH_KEY` (a Secret Manager secret the API
  alone reads), in `RefreshToken.tokenHash`, unique. A copy of the table cannot be replayed.
- One `RefreshTokenFamily` per OTP sign-in (one per device). The family records the user's
  `tokenVersion` at sign-in, a 90-day absolute end, and when and why it was revoked.
- Rotated on every use. `POST /api/auth/refresh` marks the presented token used with a
  conditional write on `usedAt IS NULL` and issues the next one in the same family, in one
  transaction. Each token expires 30 days after issue if never exchanged.
- **Reuse detection.** A token already exchanged, presented again, revokes the whole family:
  two holders of one chain means one copied it, and the server cannot tell which, so both
  sign in again by SMS. Two simultaneous exchanges of one token count as reuse too: the
  conditional write lets exactly one through.
- Revoked by: sign out (`POST /api/auth/logout`, holding the token is the authority, so it
  works with an expired access token); sign out everywhere (`/api/auth/logout-all`, and the
  portal's button, both through `signOutEverywhere`, which bumps `tokenVersion` and revokes
  every family in one transaction); suspension (`isActive` is read at every exchange, the
  family is revoked, and reinstating the account does not revive it); and any `tokenVersion`
  change since the family began.
- The refresh route is limited per address in `proxy.ts` (30 a minute, its own bucket so it
  never spends the sign-in allowance), and every outcome is audited: `auth.refresh.ok`,
  `auth.refresh.fail` with the reason, and `auth.refresh.reuse` as its own action so it can be
  counted and alerted on without parsing.

**The apps** (`apps/*/lib/session.ts`): the access token, refresh token and user live in
`expo-secure-store` (already a dependency of both, `~58.0.2`, the SDK 58 version). Every
authenticated request goes through `authFetch`, which sends the current access token and, on a
401, makes one exchange and retries once. Concurrent 401s share a single exchange, because two
would trip reuse detection. The new refresh token is written to secure storage before anything
else. A 401 or 403 from the refresh route clears the session and the navigation guard returns
to sign-in; no signal, a 429 or a 5xx leave the session alone. Both profile screens gained
"Sign out on all devices".

**Existing 30-day tokens: forced re-login.** Tokens issued before this have no `typ` and are
refused, and `maxAge` would refuse them anyway. An app holding one and no refresh token
deletes it at start-up and shows sign-in. Accepting them until expiry would keep the very
hole this closes open for another month, and nothing is deployed, so no real user pays the
SMS.

## Alternatives considered

- **Keep one long token, rely on the per-request database read.** Already in place; it does not
  bound a copied token, and cannot sign out one phone.
- **A grace window for reuse** (accept the just-rotated token for some seconds, as some
  providers do). It forgives a response lost to bad signal, which is a real risk here. Not
  taken yet: it weakens detection, and there is no measurement of how often responses are
  lost. If `auth.refresh.reuse` rows show users signed out by their own retries, add it.
- **Check the family on every request** (a session id in the access token). Makes single-phone
  sign-out immediate for one more indexed read per request. Not taken: 15 minutes is the
  accepted bound, and sign-out-everywhere is immediate already.
- **Refresh tokens as signed JWTs.** Still needs a database row to revoke and to detect reuse,
  so the signature adds nothing but length.

## Consequences

- Sign-in issues two tokens; an active phone makes one extra small request every 15 minutes.
- One more secret to create before deploy: `refresh-token-hash-key` (`infra/gcp/secrets.tf`).
- The audit log gains a row per refresh, about 30 a day for a phone in use all day.
- A refresh response lost in transit, followed by a retry with the old token, signs that user
  out (see the grace window above). Killing the app between receiving and storing a new token
  does the same.
- Old families and used tokens accumulate, about 96 token rows a day for a phone in use all day.
  A nightly job deletes them (`packages/db/src/prune.ts`, `infra/gcp/prune.tf`, December 2026):
  tokens 7 days after they expire, used or not, and families 30 days after they were revoked,
  reached their 90-day end, or went idle past the 30-day token limit. A used token stays while it
  can still be presented, because presenting it is what reveals a copied chain; deleting it
  earlier would turn a replay into an "unknown token" and lose the revocation. Expired sign-in
  codes go after 48 hours. Each run writes one `maintenance.prune` audit row with its counts;
  the audit log itself is never pruned. Proved by `prune.int.test.ts` against Postgres. The job
  is written, not deployed.
- No suspension action exists in the portal yet (an admin edits `isActive`). When one is built,
  it should call `signOutEverywhere` as well; the refresh route refuses suspended users either
  way.

## How we know it holds

`apps/api/src/test/integration/auth-refresh.int.test.ts`, against Postgres:

- an access token issued 16 minutes ago is refused even with a 30-day `exp`, and a token of
  the pre-0010 shape is refused at once;
- a refresh rotates, the new access token works, and only hashes are stored;
- a rotated token presented again is refused and revokes its family, the newest token
  included; of two simultaneous exchanges, exactly one succeeds;
- sign out revokes one family and leaves the others; sign out everywhere revokes all of them
  and the access token; a `tokenVersion` bump revokes on the next exchange;
- a suspended user cannot refresh (403), the family is revoked, and reinstating does not
  revive it.

Unit tests (`auth.test.ts`, `auth-routes.test.ts`) check the 15-minute lifetime, the `typ`
claim, that verify-otp starts a family stored as a keyed hash, and that a suspended account
gets no token of either kind.

Not verified: the apps' refresh path has not run on a phone. It type-checks; nothing more.
