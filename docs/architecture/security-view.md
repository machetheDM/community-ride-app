# Security view

Written 6 December 2026 from the code at `bbed98b` (`main` at `57c9e92` plus pull request #32).
The API and the portal are online since 23 December 2026, with no real customer. When this was written nothing was, so "who can read it" means who could, by
the code and the Terraform as written. The full threat model, row by row, is
`docs/threat-model.md`; this file is the summary a reviewer reads first.

## 1. Data classification

Classes: **Credential** (lets someone act as a person or a service), **Special** (a government
identifier, or an allegation about a person), **Personal** (POPIA personal information),
**Financial** (money owed or paid), **Internal**, **Public**.

| Data | Class | Where it lives | Who can read it |
|---|---|---|---|
| Sign-in codes | Credential | `OtpCode.codeHash`, a keyed hash (`OTP_HASH_KEY`); the portal's in `PortalOtpCode`, under its own key | Nobody; the code is checked, never read back |
| An admin's authenticator secret and recovery codes | Credential | `AdminAuthenticator`: the secret encrypted, the codes as hashes (ADR 0023) | The portal, to check a code; the API has no right on the table |
| Refresh tokens | Credential | `RefreshToken.tokenHash`, keyed (`REFRESH_TOKEN_HASH_KEY`, ADR 0010) | Nobody; only compared |
| Access tokens and portal sessions | Credential | The phone's secure store (`apps/*/lib/session.ts`); an `httpOnly` cookie (`apps/merchant-portal/src/lib/session.ts`) | The holder |
| Runtime keys and connection strings | Credential | Secret Manager (CONFIGURED); `.env` on the laptop, untracked | Each workload its own list (`infra/gcp/secrets.tf`) |
| South African ID numbers of drivers and riders | Special | `Driver.idNumberEnc`, `Rider.idNumberEnc` (AES-256-GCM, `packages/db/src/crypto.ts`), a blind index `idNumberHash`, and `idNumberLast4` | The API decrypts; every screen shows the last four (`AGENTS.md`, non-negotiable 6) |
| Operator document numbers (licence, permit) | Personal | `OperatorDocument.referenceEnc`, `referenceLast4` | API decrypts; admins see the last four |
| Trip report notes | Special (an allegation) | `TripReport.noteEnc`, encrypted; kept out of the audit log | Admins on `/dashboard/reports`, decrypted by the portal (ADR 0011) |
| Phone numbers, names, email addresses | Personal | `User`; erased when the person deletes the account (ADR 0019) | The person; admins; the operator on a booked trip sees a first name |
| Profile photo (a face) | Personal | The private photo bucket, under `people/`; its key in `User.avatar`; deleted when changed, removed or with the account | The person (`api/users/photo`); an admin, to check it (`/dashboard/profile-photos`); once approved, the other person on a running job (`api/job-photo`) |
| Pickup and drop-off points, live positions | Personal (movement) | `Ride`, `RideLocation`, `DeliveryLocation`, `Driver.currentLat` | The trip's own passenger and operator; admins |
| Vehicle plate | Personal | `Vehicle` | Passengers only from `PLATE_WINDOW_HOURS` before departure (`packages/db/src/reports.ts`) |
| Handover, check-in and share codes | Credential (narrow) | `handoverCodeEnc`, `checkInCodeEnc` encrypted; `shareTokenHash` hashed | The parties to that trip or order |
| Fees owed and paid, payment references | Financial | `LedgerEntry` (events, never a stored balance, ADR 0003); `Payment` | The operator their own statement; admins |
| Analytics events | Personal, pseudonymised | BigQuery `ride_analytics` (CONFIGURED), ids salted with `ANALYTICS_HASH_SALT` | The API writes, the portal reads; the portal cannot read the salt |
| Audit log | Internal, holds addresses and user ids | `AuditLog` | Admins, through the database |
| Event posters before publishing | Internal; may print an organiser's personal phone | `Event` (bytes in Postgres, ADR 0006); Vertex AI when the reader is on | Admins; the model's region is not chosen |
| Model call records | Internal | `ModelCall`: proposal after checks, never the raw answer or the image | Admins |
| Published events, pickup points | Public | `Event`, `PickupPoint`; `/e/[slug]` | Anyone |

## 2. Identities and permissions, today and target

| Identity | Today | Target ([target-state.md](target-state.md)) |
|---|---|---|
| Owner | A GitHub account, a laptop and the owner's Google account, an administrator of the GCP project | Google account with a security key; a break-glass second account kept offline, alert on use |
| Reviewer | None | `roles/viewer` for a period, removed after |
| CI | GitHub Actions with `contents: read`; no cloud credential | Workload Identity Federation from `main` only, `run.developer` and `artifactregistry.writer` (CONFIGURED, `infra/gcp/iam.tf`) |
| API workload | The laptop's `.env` | `community-ride-api`: 9 secrets, analytics write, traces (CONFIGURED) |
| Portal workload | The laptop's `.env` | `community-ride-portal`: 3 secrets, analytics read, one Vertex AI permission when set up (CONFIGURED); needs `field-encryption-key` added |
| Migration job | `prisma migrate` from the laptop against Docker | `community-ride-migrator`: one secret (CONFIGURED) |
| Database users | One user in the local container; the group roles exist there too, so the integration suite runs every route as `ride_api` (WIRED) | API, portal and prune sign in as their own service accounts with IAM and no password, as members of `ride_api`, `ride_portal`, `ride_prune`; only the migration job holds a password (CONFIGURED, ADR 0012, IN-4) |
| Application users | `CUSTOMER`, `DRIVER`, `RIDER`, `MERCHANT`, `ADMIN`; the role read from the database on each request (WIRED) | Unchanged |

## 3. Secrets inventory

Names and locations only. None has been rotated, because none has been created outside a laptop.

| Secret (Secret Manager name) | Read by (as designed) | Rotated | Fallback value in code |
|---|---|---|---|
| `database-url` | Retired by ADR 0012: the API and the portal sign in with IAM | — | — |
| `database-migrate-url` | Migration job | Never created | None |
| `jwt-secret` | API | Never created | None in production: refused when missing or left at the development value (`apps/api/src/lib/auth.ts:61-80`) |
| `portal-session-secret` | Portal | Never created | None in production |
| `otp-hash-key` | API, portal | Never created | None in production |
| `field-encryption-key` | API (the portal needs it too, gap 5) | Never created | None in production |
| `blind-index-key` | API | Never created | None in production |
| `refresh-token-hash-key` | API | Never created | None in production |
| `analytics-hash-salt` | API | Never created | Analytics is a no-op without it |
| `google-maps-server-key` | API | Created 23 December 2026, never rotated | `/api/maps/*` answers 503 without it |
| `firebase-service-account` (a downloaded key, PU-2) | API | Never created | Expo Push alone without it |
| Local development password for Postgres | The Docker container | — | Written in `docker-compose.yml`; development only |

"None in production" means the code refuses to run with the key missing, shorter than 32
characters, or set to its published development value (`packages/db/src/crypto.ts:11-33`, which
the other keys are read through). Outside production a missing key falls back to a value derived
from its name and published in this repository; that is what lets tests run without secrets.

## 4. Top five security gaps, ranked by risk

| # | Gap | Why it ranks here | Evidence |
|---|---|---|---|
| 1 | One database user serves the API, the portal and the migration job, and a user made with `gcloud` is a member of `cloudsqlsuperuser` | A portal compromise, the side with the most admin screens, reaches every table with schema rights | Threat model IN-4. **Addressed in code and configuration on 8 December 2026 (ADR 0012)**; holds once the first deploy confirms it |
| 2 | Rate limits live in each process's memory; booking and location updates call Maps with no per-user cap, and no quota is set on the server key (since fixed: calls are counted per account, at a quarter or less of the daily limits set on 23 December 2026) | On Cloud Run with up to 4 instances each limit is per instance, and one account can run up the Maps bill; the budget only alerts | `apps/api/src/lib/rate-limit.ts:15`; threat model RD-13 (OPEN) |
| 3 | FCM is initialised from a downloaded service-account key | The one long-lived Google credential in the design; it does not expire | Threat model PU-2 (OPEN); `infra/gcp/iam.tf` comment |
| 4 | The apps and the migration job do not verify Cloud SQL's server certificate | Encryption is on, but a machine in the path could present its own certificate; on a private network the risk is low, the fix is cheap | ADR 0009, Consequences. **Addressed in code on 8 December 2026 (ADR 0012)**; holds once the first deploy confirms it |
| 5 | The poster reader's region and its POPIA s72 ground are not chosen | Turning the reader on sends posters, which can print personal numbers, outside South Africa | Threat model AI-6 (OPEN); `docs/deploy.md` step 9 |

**Smaller findings**

- The portal's Cloud Run service is not given `field-encryption-key`, so `/dashboard/reports`
  would show "could not be decrypted" for every note (`apps/merchant-portal/src/app/dashboard/reports/page.tsx:36-38`;
  `infra/gcp/secrets.tf`, `portal_secret_ids`).
- The portal's CSP allows inline scripts until a nonce is set per request (`AGENTS.md`, Open).
- `docker-compose.yml` publishes Postgres on all the host's addresses with a password in the file.
- GitHub's private vulnerability reporting was off on 6 December 2026 (`SECURITY.md`).
- Used refresh tokens and dead families are never pruned (ADR 0010).
- Egress from Cloud Run to the internet is unfiltered (`PRIVATE_RANGES_ONLY`).
- The health check queries the database on every call (threat model IN-11, low).
- Terraform does not set `POST_DRAFT_ENABLED`; a value set by hand is lost on the next apply.

## 5. What is already done well

- Authorisation is read from the database on every request, and state changes are conditional
  writes (`requireActiveUser`; `AGENTS.md`, non-negotiable 7), with integration tests against
  Postgres in CI.
- ID numbers, document numbers, report notes and trip codes are encrypted; codes and tokens are
  stored only as keyed hashes; screens show the last four digits.
- No secret value passes through Terraform, and each workload reads only its own list
  (`infra/gcp/secrets.tf`).
- The database is designed with no public address, and the deploy identity is limited to this
  repository's `main` by numeric id (`infra/gcp/iam.tf`).
- `main` is protected: twelve CI and security checks must pass before a merge, no force pushes
  (repository settings, 6 December 2026).
- Every action pinned to a commit; Gitleaks over full history, an audit gate with dated
  exceptions, Checkov and CodeQL on every push; SBOMs and keyless signatures designed into the
  deploy.
- The language-model features cannot publish, price or post: a fixed schema, a checker tested by
  a red-team set in CI, a person approving every field and post, and written conditions for
  switching them off (ADR 0008; `packages/poster-reader/MODEL_CARD.md`).
- The production sign-in path refuses to pretend: no SMS provider means 503, not a silent failure.
