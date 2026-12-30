# 0012. Each workload signs in to Postgres as itself, and every connection verifies the server

- Status: Accepted (WIRED in code and tests; CONFIGURED in `infra/gcp`, never applied)
- Decided: 6 December 2026, for threat model IN-4; the nightly prune's role added 8 December 2026

## Context

ADR 0009 left two things open. The API, the portal and the migration job all connect to Cloud SQL
as one database user, and a user made with `gcloud` belongs to `cloudsqlsuperuser`, so a portal
compromise was a full-database compromise (threat model IN-4, PRACTICES SEC-3). And no connection
checked the server's certificate: `sslmode=no-verify` for the apps and
`sslaccept=accept_invalid_certs` for the migration job.

What each workload does was read from the code on 6 December 2026: every `prisma.<model>.<call>`,
every nested `create`, every `include` and `select` of a relation, and the shared functions in
`@ride/db` each app imports. No code path deletes a row. The ledger and the audit log are only ever
inserted into. The portal never reads refresh tokens, location traces, earnings or notifications,
and changes only `tokenVersion` on a user.

## Decision

**Three identities.**

| Workload | Database user | Password | Privileges |
|---|---|---|---|
| API (Cloud Run) | `community-ride-api@PROJECT.iam`, a Cloud SQL IAM user | None: a token per connection | Member of `ride_api` |
| Portal (Cloud Run) | `community-ride-portal@PROJECT.iam`, a Cloud SQL IAM user | None: a token per connection | Member of `ride_portal` |
| Nightly prune (Cloud Run job, ADR 0010) | `community-ride-pruner@PROJECT.iam`, a Cloud SQL IAM user | None: a token per connection | Member of `ride_prune` |
| Migration job | `ride_migrator`, a built-in user | In Secret Manager (`database-migrate-url`) only | Owns the schema; member of `cloudsqlsuperuser` |

- **IAM database sign-in for the two services and the prune.** `pg` accepts a function as the password and calls
  it for every new connection; `packages/db/src/connection.ts` passes one that returns a token for
  the runtime's own service account (`google-auth-library`, scope `sqlservice.login`). Google
  documents this "manual" IAM sign-in for direct connections. Terraform creates the users
  (`google_sql_user`, type `CLOUD_IAM_SERVICE_ACCOUNT`), turns on `cloudsql.iam_authentication`,
  and grants `roles/cloudsql.instanceUser`. No password exists for any of the three, so none can
  leak; the `database-url` and `database-prune-url` secrets are gone.
- **Grants live in a migration, on group roles.** `8_db_roles` creates `ride_api`, `ride_portal`
  and `ride_prune` as `NOLOGIN` roles with no password, only where the migrating user may create
  roles. It grants each exactly what its code does, table by table. A missing role skips its grants
  and the workload fails closed with "permission denied". Neither app role may `DELETE`,
  `TRUNCATE`, update the ledger or the audit log, create anything in the schema, or read
  `_prisma_migrations`. `ride_prune` may `DELETE` from `OtpCode`, `RefreshToken` and
  `RefreshTokenFamily`, may read only the `id` and timestamp columns its `WHERE` clauses use
  (never a code hash, a token hash or a phone number), and may append to the audit log.
- **The audit log is append-only for the portal and the prune.** `recordAudit` writes with
  `createMany`, which returns nothing. Prisma's `create` would return the row, and
  `INSERT … RETURNING` needs SELECT on the table. So both can write their audit rows but neither
  can read the audit trail. The API keeps SELECT, because check-in counts wrong attempts from it.
- **Membership is the migration job's last step.** IAM user names contain the project id, so the
  migration cannot name them. Terraform passes `DATABASE_ROLE_MEMBERS` to the job, which grants
  each group role to its user and reads the membership back (`packages/db/scripts/migrate-job.ts`).
  It refuses any role but the two workload roles. It runs on every deploy, so a re-created user gets
  its role back without anyone connecting by hand (no one can: ADR 0009).
- **The migration job keeps a password.** It must own the tables and create the group roles, which
  needs `CREATEROLE`. Cloud SQL gives an IAM user no privileges, and Prisma's schema engine takes a
  connection string, not a token callback.

**Every connection verifies the server.**

- **Against the instance's own CA, not its address.** Cloud SQL's default server CA is per instance.
  Google's guide says that in this mode "verifying the CA also verifies the server identity", and
  the certificate names the instance rather than the private IP. So `connection.ts` trusts that one
  CA (`DATABASE_SERVER_CA`, set by Terraform from `server_ca_cert`), and checks chain and expiry
  with Node's `tls`. It skips only the hostname comparison, which would always fail on an IP. This is
  libpq's `verify-ca`.
- **The migration job goes through a verifying tunnel.** Prisma's schema engine refused this
  certificate shape in strict mode, and its other modes check nothing. The test ran in the migration
  image (Alpine, OpenSSL) on 6 December 2026, against a Postgres whose certificate named
  `project:instance` and no IP. The result: `certificate verify failed … (IP address mismatch)`.
  So the job listens on `127.0.0.1` inside its container, sends Postgres's SSLRequest to the real
  server, and verifies it with the same `serverTlsOptions` as the apps. It forwards bytes only after
  that check passes, which is what Cloud SQL's Auth Proxy does.
- **Refused on Cloud Run when unverified.** `K_SERVICE` (services) or `CLOUD_RUN_JOB` (jobs) with a
  non-loopback host and no CA throws before connecting. Without a CA anywhere else, the URL goes to
  `pg` unchanged: local Docker, CI, the integration tests and the phone test behave as before.

## Alternatives considered

- **Separate built-in users with passwords in Secret Manager.** Works with any driver. Rejected for
  the services: three passwords to rotate instead of one, and a leaked one works from anywhere on
  the private network until rotated. IAM sign-in has no password to leak, and access ends when the
  IAM binding is removed. Kept for the migration job, for the reasons above.
- **Cloud SQL's Node.js connector and the Auth Proxy.** Automatic IAM sign-in, short-lived client
  certificates, and server identity checked through the Admin API. Rejected for now: a new runtime
  dependency in both apps, a binary to pin in the migration image, `roles/cloudsql.client` for each
  account, and nothing in it can be tested without a GCP project. The CA approach was tested end to
  end here. Revisit if Google's guidance for per-instance CAs changes or the instance moves to the
  shared CA.
- **The shared CA (`GOOGLE_MANAGED_CAS_CA`) and full hostname verification.** Its certificate
  carries a DNS name (`*.sql-psa.goog` for private access), so Prisma's strict mode would work
  without a tunnel. Rejected for now: it needs a private Cloud DNS zone and record, server
  certificates rotate yearly, and none of it can be tried without a project.
- **Generate the migrator's password in Terraform with write-only attributes**
  (`password_wo`, `secret_data_wo`). Keeps it out of state, but adds the `random` provider. The
  provider list in `main.tf` holds Google's only, and the `gcloud` step works.
- **Grant to the login users directly, from the migration.** The names differ per project, and a
  pattern match on role names would hand privileges to whatever matched.

## Consequences

- IN-4 is closed in code and configuration. A portal compromise reaches the portal's tables: it can
  read most of them, but it cannot change money, read or change the audit trail, change a user's
  role or phone, or touch anything belonging to sign-in. A prune compromise can delete sign-in
  codes and refresh tokens, which signs people out, and nothing else.
- **A new table needs a grant in the migration that creates it.** `db-roles.int.test.ts` fails on a
  table that is neither granted nor listed as used by no workload.
- **A new query on a table an app could not touch before needs a grant too.** For the API, the
  integration suite finds it: every route handler runs as `ride_api`. The portal has no route-level
  tests, so a portal page that reads a new table fails in production with "permission denied" unless
  its grant is added. The fix is one line in a new migration.
- The CA rotates rarely (per-instance CAs last ten years). When Google announces a rotation,
  `terraform apply` puts the new bundle in the environment of all three workloads.
- The plaintext leg between Prisma's engine and the tunnel stays inside the job's container, on
  `127.0.0.1`.
- Prisma's `DIRECT_URL` no longer reaches the API on Cloud Run. Only the CLI reads it, and the
  migration job runs the CLI.

## How we know it holds

- `apps/api/src/test/integration/db-roles.int.test.ts`: the portal's and the API's forbidden
  statements fail with `42501`, no role holds `DELETE`, `TRUNCATE`, `REFERENCES` or `TRIGGER`, no
  table is undecided, and the portal's own `signOutEverywhere` and `approveEventPost` work under
  `ride_portal`, and the prune's `pruneExpired` under `ride_prune`. Only `ride_prune` holds
  `DELETE`, on exactly four tables: the three sign-in tables and, since 19 December 2026, the
  rate counters (addendum below). The membership step gives a fresh login user its group's
  privileges and nothing else.
- The whole integration suite runs its route handlers as `ride_api`. Against a throwaway database
  (`ride_roles`): on 8 December 2026, with the prune merged in, 207 passed with migration 8, and 146
  failed with it moved aside (on 6 December: 188 passed, 144 failed).
- The phone rehearsal (`scripts/rehearse-phone-flows.mjs`) passed 31 of 31 steps against the API in
  development, signed in as `ride_api`, on a database migrated and seeded as the phone test does.
- `apps/api/src/test/unit/db-connection.test.ts`: the settings, the Cloud Run refusal, and the
  tunnel against a fake server with a Cloud SQL-shaped certificate (accepted with the right CA,
  refused with another, refused when TLS is declined).
- Run by hand on 6 December 2026 against a local Postgres with TLS and a Cloud SQL-shaped
  certificate:
  - The job, as a migrator without `CREATEROLE`, migrated through the tunnel, made no roles and did
    not fail.
  - With the wrong CA it stopped before Prisma saw a byte.
  - `pg` with the CA and a token-callback password signed in over TLS; with the wrong CA it was
    refused.
- Not yet measured: a real Cloud SQL instance. The first deploy must confirm three things. The job
  logs all three memberships. `/api/health/ready` answers `{"status":"ok"}`. And
  `SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()` is `true` (`docs/deploy.md` step 8).

## Addendum, 19 December 2026: the rate counters

`docs/architecture/gaps.md` items 6 and 7 moved the Maps daily cap and the sign-in limit per
address into Postgres, so they hold across instances (`RateCounter`, migration
`9h_rate_counters`, `@ride/db/rate-counter`). Two grants follow from it:

- `ride_api` gets `SELECT, INSERT, UPDATE` on `RateCounter`: each hit is one
  `INSERT ... ON CONFLICT DO UPDATE ... RETURNING`. Still no `DELETE`.
- `ride_prune` gets `DELETE` on it, and `SELECT` on `"resetAt"` only, to find rows whose window has
  ended. It cannot read `"key"`, which can be a client address. This is the one widening of the
  prune's role since this decision: a counter's key is personal information under POPIA, and
  nothing else may delete it, because no app role holds `DELETE`.

`db-roles.int.test.ts` checks both: the prune cannot read a key or change a count, the portal
cannot read the table, the API cannot delete from it, and the list of `DELETE` holders is exact.

## Addendum, 22 December 2026: cancelling an order

A cancelled order must return its stock and end its delivery, or the rider who took it can take no
other job. `ride_portal` can write neither `Product` nor `Delivery`, and it stays that way. Instead,
migration `9l_cancel_order` adds `ride.cancel_order`, a `SECURITY DEFINER` function that does the
three writes together, only from the status the caller read, and refuses an errand's order. `EXECUTE`
goes to `ride_api` and `ride_portal` and to nobody else. It does not decide who may cancel: that stays
in `packages/db/src/lifecycle.ts`, so a caller must check it first, and both do.

`db-roles.int.test.ts` runs the cancel as `ride_portal`, and checks that the role still cannot write
either table and that the other roles cannot call the function.

## Addendum, 23 December 2026: who may set a role

`ride_api` held `INSERT` and `UPDATE` on the whole of `User`, so a compromised API could have made an
admin, or put its own number on one's account (threat model OC-6). Migration `9p_api_cannot_set_role`:

- `UPDATE` is now on five columns: the push token and its provider, marketing consent, the token version
  and `updatedAt`.
- A trigger refuses anyone but the table's owner who creates a user that is not a customer, or changes a
  role. The migration job and the `SECURITY DEFINER` functions run as the owner, so members, store owners
  and the first admin are made as before.

**Why a trigger and not a column grant on `INSERT`:** Prisma names `role` in every insert, with its default,
so without that grant nobody could sign up. An insert function, like the portal's, would have refused
sign-ups to the version already running until the new one took its traffic, and again after a roll-back.

It did not close every way from the API to an admin's account: the sign-in codes were shared (OC-8, below).

## Addendum, 24 December 2026: the portal's own sign-in codes

The API and the portal checked sign-in codes in one table, `OtpCode`, which `ride_api` may read and
write, under one key. A compromised API could write a code for an admin's number and sign in to the
portal with it (threat model OC-8). Migration `9r_portal_sign_in_codes`:

- `PortalOtpCode`, the same shape: `SELECT, INSERT, UPDATE` for `ride_portal`, the prune's usual three
  columns and `DELETE`, and nothing for `ride_api`.
- Its hashes are keyed by `PORTAL_SESSION_SECRET`, with a label in front of the code. **Not a new
  secret:** the table is what keeps the API out, the key only has to be one the API does not hold, and
  the portal already has one. A new one would have needed an apply and a value before the deploy, and
  nobody could have signed in to the portal if either was missed.
- A number that uses both has separate send caps: at most three more codes in fifteen minutes and ten
  more a day, for merchants and admins only. In return nobody can lock an admin out of the portal by
  asking the apps' sign-in for codes. The daily count of the whole platform still covers both.

`ride_portal` keeps its rights on `OtpCode`, and its service `otp-hash-key`, because the version now
running needs them until its traffic has moved, and again after a roll-back. A later change removes both.

**What this does not close:** the two services share one BulkSMS token, and BulkSMS returns sent texts to
any token of the account (OC-9). Closed for admins on 28 December 2026 by a second step no text carries (ADR 0023).

## Addendum, 28 December 2026: online times

Migration `9u_online_periods` records when drivers and riders are online (threat model OC-12).

- `ride_api` gets `EXECUTE` on `ride.note_online(user)` and nothing on the table: it cannot read the
  history, and cannot choose a time or a state, because the function reads the online switch itself.
- `ride_portal` gets `SELECT`, for the owner's dashboard.
- `ride_prune` gets `DELETE`, and `SELECT` on `"id"` and `"lastSeenAt"` only: it never reads whose it is.
