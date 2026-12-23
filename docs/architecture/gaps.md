# Gap list: one item a day

Written 6 December 2026, from [as-built.md](as-built.md) to [target-state.md](target-state.md).

**Effort:** small, up to 2 hours; medium, 2 to 5; large, more than 5. Anything larger than one
sitting of 1 to 2 hours is split into parts, so every item below is small.
**Priority:** P1 now; P2 soon; P3 when convenient.
**Done** means its check passes: a command and its output, a test, or a screen, with a yes or no.

| Phase | What | Costs money? |
|---|---|---|
| 1 | Fix first: code, configuration and documents | No |
| 2 | The Core on GCP | Yes, about $11 to $18 a month once Cloud SQL is on |
| 3 | Skill lanes: Core documents, then the Practice track | Practice items bill briefly, then are switched off |

## Phase 1: fix first, at no cloud cost

**Status, 19 December 2026:** 15 of 16 done. Open: item 1, the Prisma advisories (the owner
chooses Prisma 8 or a renewal before 19 January 2027). "Done in code" means the change is in the
repository and its local check passes, but it was never applied or run in the cloud: items 4, 5, 8,
9 and 13 are confirmed on the first deploy (`docs/deploy.md`).

| # | Gap | Why it matters | Effort | The check that proves it is done | Skill | C\|CSE | Priority |
|---|---|---|---|---|---|---|---|
| 1 | **Open, the owner's. By 19 January 2027** (renewed 16 December 2026): the three accepted advisories in `security/audit-exceptions.json` (`effect`, `@prisma/config`, `prisma`) expire; move Prisma to a release whose `@prisma/config` takes `effect` 3.22.1 or later, or renew each exception with a reason. **Checked 19 December 2026:** no fix in Prisma 7. The newest stable release is still 7.10.1, and its `@prisma/config` still pins `effect` 3.20.0. npm's `latest` tag for `prisma` now points at `8.0.0-rc.45` (17 December 2026), a release candidate that no longer depends on `@prisma/config` at all. That is a major upgrade with a new toolchain, the owner's decision, not a patch to take before the date. `node scripts/audit-gate.mjs` passes today | After that date `scripts/audit-gate.mjs` fails every build | small | `node scripts/audit-gate.mjs` exits 0 on 20 January 2027 | DevSecOps | 3 | P1 |
| 2 | **Done, 19 December 2026 (the owner's setting):** GitHub's private vulnerability reporting is on; the check below answered `{"enabled":true}` that day | `SECURITY.md` sends reporters there | small | `gh api repos/machetheDM/community-ride-app/private-vulnerability-reporting` answers `{"enabled":true}` | Cloud security | 11 | P1 |
| 3 | Decide how sign-in codes are sent, in an ADR: Identity Platform phone sign-in or a South African SMS gateway, with the price per SMS from each. **Done 19 December 2026; the owner chose SMSPortal:** [ADR 0016](../adr/0016-how-sign-in-codes-are-sent.md) compares Identity Platform with SMSPortal, BulkSMS.com and Clickatell, prices dated, and recommends SMSPortal under a narrow exception to GCP-only | A deployment can sign nobody in (`packages/db/src/otp.ts:103-110`) | small | `docs/adr/0016-how-sign-in-codes-are-sent.md` exists with both options, prices and their dates (done), and the owner's decision in its Decision line (done: SMSPortal) | Cloud security | 3 | P1 |
| 4 | **Done in code, 19 December 2026 (this pull request):** variable `post_draft_enabled` (off by default, refused without the reader's region and model) in `infra/gcp/variables.tf`, `post_draft_env` in `cloudrun.tf`'s `portal_env`. Never applied. Let Terraform set `POST_DRAFT_ENABLED` | Drafting can't be switched on durably in Cloud Run; a hand-set value is lost on the next apply | small | `terraform -chdir=infra/gcp validate` passes and `cloudrun.tf`'s `portal_env` names it | DevSecOps | 2 | P3 |
| 5 | **Done in code, 19 December 2026 (this pull request):** `field-encryption-key` in `portal_secret_ids` (`secrets.tf`) and `FIELD_ENCRYPTION_KEY` in `portal_secret_env` (`cloudrun.tf`); the support desk's messages need it too. Never applied: confirm a report note shows on the first deploy | `/dashboard/reports` would show no report note on Cloud Run | small | `terraform validate` passes; both lists in `infra/gcp` name it; Checkov passes | Cloud security | 4 | P1 |
| 6 | **Done in code, 19 December 2026 (this pull request):** the daily Maps cap per account counts in Postgres (`apps/api/src/lib/shared-limit.ts`, `@ride/db/rate-counter`, migration `9h_rate_counters`); the per-account keying came first (`2547eeb`, #38, 9 December). Count Maps calls per user per day in Postgres and refuse past a cap (part 1 of RD-13) | Limits in memory hold per instance only; one account can run up the Maps bill | small | An integration test: the cap-plus-one call answers 429 | Cloud security | 3 | P2 |
| 7 | **Done in code, 19 December 2026 (this pull request):** request-otp and verify-otp count the address in the same table (`signInAddressLimit`, ten a minute); the proxy's in-memory copy stays as a burst filter. Move the sign-in address limits to the same Postgres counter (part 2 of RD-13) | The same per-instance weakness on the sign-in routes | small | An integration test across two simulated instances answers 429 | Cloud security | 3 | P2 |
| 8 | Verify Cloud SQL's server certificate: `sslmode=verify-ca` and the CA in the image or a secret. **Done in code, 8 December 2026 (ADR 0012):** the CA from Terraform, `packages/db/src/connection.ts`, and a verifying tunnel for the migration job; confirm on the first deploy | Closes ADR 0009's open item | small | The runbook's connection strings use it; a test connection to a server with a wrong CA fails | Cloud security | 2 | P2 |
| 9 | A Postgres role per workload, part 1: write the grants as a migration (API, portal, read-only analytics). **Done for the API, the portal and the prune, 8 December 2026 (ADR 0012, migration `8_db_roles`)**; no read-only analytics role, because analytics reads BigQuery, not Postgres | One user serves all three today (IN-4) | small | The migration applies to a throwaway database; `\dp` shows the grants | Data and cloud security | 4 | P1 |
| 10 | A Postgres role per workload, part 2: a test that the portal's role cannot `UPDATE` a ledger row, and the runbook's user steps. **Done, 8 December 2026:** `db-roles.int.test.ts`; `docs/deploy.md` steps 6 and 8 | Proves part 1 holds | small | The integration test passes and fails with the old single user | Data and cloud security | 4 | P1 |
| 11 | **Done, 6 December 2026 (`753cccb`, #36):** Firebase Admin signs with Application Default Credentials (`packages/push-service/src/index.ts`, `api_fcm_sender` in `infra/gcp/iam.tf`); no `firebase-service-account` secret in `infra/gcp`. Initialise Firebase Admin from the runtime identity; remove the `firebase-service-account` secret (PU-2) | The last downloaded key in the design | small | `notifications.test.ts` passes; the secret is gone from `infra/gcp/secrets.tf` | Cloud security | 2 | P2 |
| 12 | **Done, 6 December 2026 (`e6c2e8b`, #36):** `@ride/db/prune` and `packages/db/scripts/prune.ts`, run by its own role `ride_prune` (ADR 0012); since 19 December it also deletes ended rate counters. Its schedule is item 34. A prune job for used refresh tokens and dead families, as a script (ADR 0010) | Rows grow without end | small | `prune.int.test.ts` deletes only rows past retention, one hour either side of each boundary, against Postgres | Data and cloud security | 4 | P3 |
| 13 | **Done in code, 19 December 2026 (this pull request):** `deploy.yml` scans each SBOM with `anchore/scan-action` pinned to commit `11983a5` (v7.4.3, Grype v0.124.0) before signing, failing on a critical with a fix. First run 23 December 2026 (run 51257180232): it stopped the build before signing on CVE-2026-4738 (critical, `zlib` 1.3.2-r1 in the Node base image, fixed in 1.4-r0), and the three Dockerfiles moved to a newer `node:24-alpine` digest. The portal and migration scans have not run in the workflow yet. actionlint was not run locally (not installed). Scan each SBOM with Grype in `deploy.yml`, failing on a fixable critical | The audit gate does not see the image's operating-system packages | small | `actionlint` passes; the step names a pinned Grype action by commit | DevSecOps | 3 | P2 |
| 14 | **Done, 19 December 2026 (this pull request):** `docker compose config` shows `host_ip: 127.0.0.1`. A container started from the old file keeps its old binding until it is recreated. Publish Postgres on `127.0.0.1` only in `docker-compose.yml` | The container answers on the local network with a password in the file | small | `docker compose config` shows `127.0.0.1:5432:5432` | Cloud security | 2 | P3 |
| 15 | **Done, 19 December 2026 (this pull request):** section 1 lists the Phase 2 to 4 features as built and says which are CONFIGURED only. Correct the threat model's scope line, which said the Phase 2 to 4 code did not exist | It contradicts the rows below it | small | `docs/threat-model.md` section 1 names the features as built | GRC | 10 | P3 |
| 16 | **Done, 19 December 2026 (this pull request):** `docs/security/branch-protection.json` (the `gh api` output, recorded that day) and `.md`; CI's lint job runs `scripts/check-required-checks.mjs`, whose tests rename a job and expect a failure. Keep a dated record of `main`'s branch protection in the repository (switched on 6 December 2026: twelve required checks) and a CI step that fails if a required check's job name no longer exists | The settings live outside the repository; a renamed job blocks every pull request | small | `docs/` holds the `gh api …/branches/main/protection` output; renaming a job in a test branch fails the new step | DevSecOps | 10 | P2 |

## Phase 2: the Core on GCP

The owner's steps, in the order of `docs/deploy.md`. Each costs money from the step that says so.

| # | Gap | Why it matters | Effort | The check that proves it is done | Skill | C\|CSE | Priority |
|---|---|---|---|---|---|---|---|
| 17 | **Half done, 22 December 2026:** the project exists with billing on; the owner confirmed 2-step verification on 23 December 2026; a security key is not confirmed. Create the project with billing; the owner's account on a security key | Nothing can run without it | small | `gcloud projects describe` answers; the account shows 2-step verification | Cloud security | 2 | P1 |
| 18 | **Done, 22 December 2026:** in `africa-south1`, versioned and closed to the public. Make the Terraform state bucket with versioning (`docs/deploy.md` step 3) | State holds the whole design | small | `gcloud storage buckets describe` shows versioning on | DevSecOps | 2 | P1 |
| 19 | **Done, 22 December 2026:** 86 resources, a plan straight after shows no changes; no database, service or public member. The first bill is still to be kept (PLAN 5.4). First apply, nothing billed by the hour; keep the plan (PLAN 5.4) | Budget, accounts, network, secrets containers | small | The saved plan and `terraform apply` output in a dated note | DevSecOps | 2 | P1 |
| 20 | **Done, 23 December 2026.** Add the secret values with the PowerShell steps (`docs/deploy.md` step 6) | The services refuse to start without them | small | `gcloud secrets versions list` shows one version each | Cloud security | 4 | P1 |
| 21 | **Done, 23 December 2026:** private address only. Turn on Cloud SQL; create the per-workload users from items 9 and 10 | Starts billing; the database exists | small | `gcloud sql instances describe` shows no public IP | Cloud security | 4 | P1 |
| 22 | **Done, 23 December 2026:** run 51304539114, both digests equal. First deploy: images by digest, then Terraform creates the services | 5.3's check | small | The workflow's summary shows deployed digest equals built digest | DevSecOps | 2 | P1 |
| 23 | Wire the SMS route item 3 chose: transport, secret, tests, and the platform's daily ceiling (threat model AU-9), as designed in ADR 0016. **Done in code 19 December 2026, CONFIGURED:** BulkSMS first, because the owner holds an account (ADR 0016's note); `packages/db/src/sms-bulksms.ts`, the ceiling in `otp.ts` (migration `9j_sms_daily_ceiling`), secrets `bulksms-token-id` and `bulksms-token-secret`, `docs/deploy.md` step 6 | Sign-in works | small, part 1 of 2 | Unit tests for the transport pass, and the ceiling-plus-one request answers 503 | Cloud security | 3 | P1 |
| 24 | SMS route, part 2: a real code received on a phone, with the send cap seen. **Done, 23 December 2026, by the owner:** four requests to the live API for the owner's own number between 12:33:49 and 12:33:51 answered 200, 200, 200 and 429; the Cloud Run log shows three messages accepted by BulkSMS, then "OTP send cap reached"; the owner received all three. Signing in with a received code waits for the first admin. As planned: `scripts/sms-smoke.ps1 -To <own number>`, then three codes and a refused fourth through a local API with `SMS_PROVIDER=bulksms` (`docs/phone-testing.md`, "Real SMS"). WIRED only after it | Proves the path | small | A dated note: code received, and the fourth request within fifteen minutes refused (`SEND_CAP_SHORT` is 3) | Cloud security | 3 | P1 |
| 25 | Custom domain for the public pages, by the mechanism checked for `africa-south1` | Links in Facebook posts | small | `curl -I https://<domain>/e/<slug>` answers 200 with the CSP header | Cloud security | 3 | P2 |
| 26 | Data-access audit logs on Secret Manager and Cloud SQL (step 12) | Who read a secret | small | A secret access appears in Logs Explorer | Security operations | 5 | P1 |
| 27 | The phone as an alert channel; the uptime alert seen arriving (PLAN 5.5) | 5.5's check | small | A dated note with the time the alert arrived | Security operations | 5 | P1 |
| 28 | Log-based alerts: 5xx rate, `auth.refresh.reuse`, break-glass sign-in | The three events worth waking for | small | Each fires once in a test, note kept | Security operations | 5 | P2 |
| 29 | Break-glass account, key kept offline | Lost account, lost project | small | A sign-in with it raises item 28's alert | Cloud security | 7 | P2 |
| 30 | Restore drill, timed against RTO 2 hours, RPO 5 minutes (PLAN 5.6) | Proves recovery | small | A dated note with the measured time and row counts | BC/DR | 9 | P1 |
| 31 | Monthly export to a bucket in another region | Survives losing the instance | small | The export's object listed in the other region | BC/DR | 9 | P2 |
| 32 | **Mostly done, 23 December 2026:** the server key works for three APIs only, and each daily limit was set and read back (`docs/maps-platform-cost-estimate.md`). The same day each account was held to a quarter of those limits or less, suggestions and the arrival check included (`apps/api/src/lib/shared-limit.ts`). Left: the project's limits in Terraform, and raising both together before launch. Restrict the Maps key and set a daily quota (RD-13, part 3) | A leaked key's bill is capped | small | The console shows the restrictions and quota | Cloud security | 2 | P1 |
| 33 | Read `X-Forwarded-For` once and confirm `TRUST_PROXY_HOPS=1` | Rate limits key on the right address | small | A dated note with the header's shape | Cloud security | 3 | P2 |
| 34 | Schedule item 12's prune job with Cloud Scheduler | Runs it daily | small | The job's last run succeeded | Data and cloud security | 4 | P3 |

## Phase 3: skill lanes

Core documents first, then the Practice track. For Practice items the check is the evidence to keep.

| # | Gap | Why it matters | Effort | The check that proves it is done | Skill | C\|CSE | Priority |
|---|---|---|---|---|---|---|---|
| 35 | A shared-responsibility table for Cloud Run, Cloud SQL and Secret Manager | Module 1's question | small | `docs/architecture/shared-responsibility.md` exists | Cloud security | 1 | P2 |
| 36 | Check the data map in [security-view.md](security-view.md) against `schema.prisma`, column by column | POPIA records | small | Every personal column appears in the table | Data and cloud security | 4 | P2 |
| 37 | Runbook: a leaked secret | The first hour, written before it is needed | small | `docs/runbooks/leaked-secret.md` with the rotation commands | Incident response | 7 | P2 |
| 38 | Runbook: a wrong or planted event published; a model switched off under S1 to S6 | The language-model incident | small | `docs/runbooks/wrong-event.md` | Incident response | 7 | P2 |
| 39 | The poster reader's region and its POPIA s72 ground, as a dated line in ADR 0008 and threat model AI-6 (the owner) | The reader cannot be switched on without it | small | The line exists | Standards and legal | 11 | P2 |
| 40 | A native speaker checks the Setswana, isiZulu and Sesotho posters' wording | The model card says no one has | small | A dated line in `MODEL_CARD.md` naming what changed | AI and ML | 10 | P2 |
| 41 | Practice: the live run with promptfoo; record answers; accuracy per language | The first measured number for the model | small | `eval/recorded/poster-read-v1/` committed; section 3 shows both columns | AI and ML | 6 | P2 |
| 42 | Practice: a switch-off drill, timing S1's steps | RV.2.2 exercised | small | A dated note with the time from decision to the new revision | AI and ML | 7 | P3 |
| 43 | Practice: Binary Authorization requiring the cosign attestation | Cloud Run refuses unsigned images | small | An unsigned image's deploy is refused, screenshot kept | DevSecOps | 2 | P3 |
| 44 | Practice: a locked log sink kept a year | Evidence an admin cannot shorten | small | The bucket's retention lock shown | Forensics | 8 | P3 |
| 45 | Practice: Security Command Center findings, if an organisation can be had | Module 10's tooling | small | The findings list exported, then switched off | GRC | 10 | P3 |
| 46 | Practice: a scoped test of the deployed API and portal against the threat model | Module 6 | small, part 1 of 2: scope and plan | `docs/pentest/scope.md` | Cloud security | 6 | P3 |
| 47 | Practice: the test itself, findings filed through `SECURITY.md`'s process | Module 6 | small | Findings with threat-model rows | Cloud security | 6 | P3 |
| 48 | Practice: first real events in BigQuery, a dashboard query under its byte cap | The analytics path run once | small | Query job shows bytes billed under the cap | Data science | 4 | P3 |

## Not gaps: decided against at this scale

| Not doing | Why |
|---|---|
| A load balancer with Cloud Armor | Bills more than the database for a few thousand trips a month (Scale) |
| Cloud SQL high availability | A lost hour is handled with cash and a phone call; restore meets the targets |
| Memorystore for rate limits | Postgres counters hold at this volume |
| Customer-managed encryption keys | Not in this threat model (the Checkov skips in `infra/gcp` give the reason) |
| VPC Service Controls | Needs an organisation; the per-workload grants stand in |
| An automatic model switch | A few calls a month give no stable rate (ADR 0008, 6 December addendum) |
| Training any model before its threshold | `scripts/train_eta_model.py` refuses, on purpose |
| Posting to Facebook from code | A person posts (ADR 0008) |

## Counting it up

| Phase | Items | Done | Open | Hours left (estimate) |
|---|---|---|---|---|
| 1: fix first | 16 (1 to 16) | 15 | 1 (item 1, the owner's) | about 1.5 |
| 2: Core on GCP | 18 (17 to 34) | 0 | 18 | about 27 |
| 3: skill lanes | 14 (35 to 48) | 0 | 14 | about 21 |
| **Total** | **48** | **15** | **33** | **about 49.5** |

Hours: every item is small, counted as 1.5. Counted on 19 December 2026; items 4, 5, 8, 9 and 13
count as done in code and are confirmed on the first deploy.
