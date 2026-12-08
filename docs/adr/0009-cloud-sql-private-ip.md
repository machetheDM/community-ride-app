# 0009. The production database is Cloud SQL in africa-south1, with no public address

- Status: Accepted (CONFIGURED in `infra/gcp/database.tf`; never applied)
- Decided: 26 November 2026, for `docs/PLAN.md` 5.2

## Context

The project began on Supabase, and the root `.env` still points at a Supabase database. ADR 0007
already says Cloud SQL will be the production database and Supabase will not; PLAN 5.2 asks for
that choice to be written down with its costs, and the threat model leaves one residual risk open
until it is ("Database on a public endpoint", `docs/threat-model.md` §7).

What the database holds decides the bar: phone numbers, encrypted ID numbers, pickup points and
the fee ledger. POPIA s72 asks where personal information goes when it leaves South Africa.

## Decision

- **Cloud SQL for PostgreSQL 16, Enterprise edition, `db-f1-micro`, zonal, in `africa-south1`
  (Johannesburg)**, 10 GiB SSD growing to 50 GiB at most. Postgres 16 because CI's integration tests
  run against `postgres:16-alpine`; the two move together.
- **No public IP at all** (`ipv4_enabled = false`). Cloud SQL gets a private address through
  Private Service Access, and the two Cloud Run services and the migration job reach it through
  Direct VPC egress on a subnet of our own network (`infra/gcp/network.tf`). No Serverless VPC
  Access connector, which bills by the hour. A deny-all ingress firewall rule makes the
  "nothing connects in" decision visible.
- **Encrypted connections only** (`ssl_mode = ENCRYPTED_ONLY`).
- **Backups daily with point-in-time recovery**, 14 backups and 7 days of transaction log kept.
  Deletion protection on in both Terraform and the Cloud SQL API.
- **No passwords in Terraform.** A password set there is written to state in plaintext. The owner
  creates the schema owner with `gcloud` (`docs/deploy.md` step 6) and puts its connection string
  straight into Secret Manager as `database-migrate-url`, readable by the migration job's account
  alone. *Superseded in part by ADR 0012 (6 December 2026):* the API and the portal no longer share
  a `database-url` secret; each signs in as its own service account with no password, as a member
  of a group role whose grants are in migration `8_db_roles`.
- **Migrations run as a Cloud Run job** (`google_cloud_run_v2_job.migrate`) on the private
  network, because a GitHub runner is on the internet and cannot reach a private database. The
  deploy workflow runs it before any service gets new code.
- **Off on a first apply.** `cloud_sql_enabled` defaults to false: this is the first resource that
  bills by the hour whether or not anyone uses it, so the owner switches it on deliberately.

## Costs

Estimates, read on 26 November 2026. Nothing has been billed.

| Item | Figure | Source |
|---|---|---|
| `db-f1-micro` instance | $0.0105 an hour, about $7.70 a month. The same figure showed when Johannesburg was picked, which I could not confirm had re-rendered | cloud.google.com/sql/pricing |
| `db-f1-micro` in `africa-south1` | $0.018 an hour, about $13 a month | sparecores.com/database/gcp/db-f1-micro (third party) |
| 10 GiB SSD | $0.000232877 per GiB-hour, about $1.70 a month | cloud.google.com/sql/pricing |
| Backups, about 10 GiB used | $0.000109589 per GiB-hour, about $0.80 a month | cloud.google.com/sql/pricing |
| **Total** | **about $10 to $16 a month** | — |

Check the figure in the pricing calculator for `africa-south1` before switching it on. The
budget alert (`main.tf`, $25 a month by default) catches it if the estimate is wrong.

`db-f1-micro` is shared-core and Google gives it no SLA. That is acceptable for a pilot with no
real users; a dedicated-core tier (1 vCPU at $0.0413 an hour plus memory at $0.007 per GiB-hour,
us-central1 figures, about $50 a month for 1 vCPU and 3.75 GiB) is the step before real trips depend
on it.

## Alternatives considered

- **Keep Supabase.** Free tier; already holds the development data. Rejected: it is outside GCP,
  which ADR 0007 rules out; its database is reachable from the internet by design, protected by
  a password alone; and which region it sits in would have to be written down for s72. The free
  tier also pauses an idle project.
- **Cloud SQL with a public IP and the Cloud SQL Auth Proxy.** Simpler (no network, no peering).
  Rejected: the address is on the internet and the protection is IAM plus a password. Private IP
  removes the endpoint instead of guarding it.
- **AlloyDB.** Far more than a pilot needs, at many times the cost.
- **A dedicated-core instance now.** Better performance and an SLA, at about four times the cost
  with no users yet. Taken at the pilot, not before.

## Consequences

- The threat model's "Database on a public endpoint" risk is closed in the Terraform as written.
- **The server certificate is verified** (ADR 0012, 6 December 2026). Terraform passes the
  instance's server CA to all three workloads (`DATABASE_SERVER_CA`), and
  `packages/db/src/connection.ts` refuses a server that does not chain to it. The
  `sslmode=no-verify` and `accept_invalid_certs` strings this record first described are gone.
  Prisma's own engine cannot verify this certificate, so the migration job reaches the database
  through a tunnel that does.
- **One identity per workload** (ADR 0012, threat model IN-4). Only the migration job's user is a
  member of `cloudsqlsuperuser`; the apps' IAM users hold only their group role's grants.
- There is no connection pooler in front of Cloud SQL, so Prisma's CLI needs no separate
  `DIRECT_URL`.

## How we know it holds

- Checkov in CI (`security.yml`): CKV_GCP_60 fails the build if the instance gets a public IP,
  CKV_GCP_6 if unencrypted connections are allowed, CKV_GCP_14 if backups are off.
- `terraform validate` in CI; the provider list in `main.tf` holds Google's only.
- After the first apply: `gcloud sql instances describe community-ride-pg --format="value(ipAddresses)"`
  lists one address, of type PRIVATE (`docs/deploy.md` step 8).
