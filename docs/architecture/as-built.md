# As built: what exists today

Written 6 December 2026 from the code on `main` at `57c9e92`, together with pull request #32
(`bbed98b`, the AI governance tables), which this branch is built on. Read-only: nothing in the
application, its configuration or its infrastructure was changed to produce this file.

**Evidence tags**

| Tag | Meaning |
|---|---|
| WIRED | Called by running code and exercised: a test, a deployed path, or a recorded run |
| CONFIGURED | Present in config, infrastructure code or dependencies, but not exercised end to end |
| DOCS ONLY | Mentioned in a document, with no code behind it |
| PLANNED | Target state only ([target-state.md](target-state.md)) |

**Update, 22 December 2026:** the first Terraform apply created the GCP project's foundations (budget,
network, accounts, secret containers, BigQuery, Artifact Registry, the photo bucket). On 23 December 2026 the Maps server
key was created and stored, the only secret with a value, with daily limits on its APIs. There is no
database and no running service. The pictures below were drawn before it.

**Update, 26 December 2026: the rest of this file is a picture of 6 December, before anything was online.** Since
23 December the API, the portal, Cloud SQL and the nightly prune run in GCP, and sign-in codes go out through
BulkSMS.com. What runs now: [`docs/deploy.md`](../deploy.md) and `AGENTS.md`, "State". Redrawing this file is still to do.

**The one fact that framed everything else on 6 December: nothing is deployed, and no real person's data is held
anywhere.** The code runs on the owner's laptop and in GitHub Actions.
The services and the database in `infra/gcp/`, and every deploy step past the first check in
`.github/workflows/deploy.yml`, have never run (`AGENTS.md`, "State"; `infra/gcp/main.tf:4`).
"WIRED" in this file therefore always means a test or a CI run, never production.

A second fact follows from reading the code: **a deployment made today could sign nobody in.**
Sign-in, for the apps and the portal alike, is a code sent by SMS. The only SMS transport in the
code writes to the console, and it refuses to run when `NODE_ENV=production`
(`packages/db/src/otp.ts:103-110`). The API then answers 503
(`apps/api/src/app/api/auth/request-otp/route.ts:20-24`), as the Refusals in `AGENTS.md` require.
An SMS provider is the owner's to choose ([gaps.md](gaps.md), item 3).

## 1. What runs, and where

![What runs today: the laptop, GitHub Actions, and the outside services the code can call](img/as-built-what-runs.png)

<details>
<summary>Diagram source (Mermaid) - edit this, then run <code>render-diagrams.sh</code></summary>

```mermaid
flowchart TB
  subgraph people["People - none real yet"]
    admin["Admin and merchant<br/>browser"]
    phoneuser["Customer, driver, rider<br/>phone"]
  end

  subgraph phones["Phones - CONFIGURED"]
    capp["Customer app<br/>Expo SDK 58<br/>never run on a phone"]
    dapp["Operator app<br/>Expo SDK 58<br/>never run on a phone"]
  end

  subgraph laptop["Owner's laptop - the only place it runs"]
    api["API and public pages<br/>Next.js 16, port 3000<br/>WIRED by tests"]
    portal["Portal<br/>Next.js 16, port 3001<br/>WIRED by tests"]
    pg[("Postgres 16 in Docker<br/>schema ride, 38 models<br/>WIRED")]
    sms["Console SMS transport<br/>development only<br/>WIRED"]
  end

  subgraph outside["Outside services - no call recorded"]
    supa[("Supabase Postgres<br/>root .env, old dev database<br/>CONFIGURED")]
    maps["Google Maps Routes and Places<br/>CONFIGURED"]
    push["Expo Push and FCM<br/>CONFIGURED"]
    bq[("BigQuery<br/>no-op without a dataset<br/>CONFIGURED")]
    vertex["Vertex AI Gemini<br/>poster reader, post drafter<br/>CONFIGURED, off"]
    trace["Cloud Trace over OTLP<br/>off unless enabled<br/>CONFIGURED"]
  end

  admin --> portal
  phoneuser -.-> capp
  phoneuser -.-> dapp
  capp -.-> api
  dapp -.-> api
  api --> pg
  portal --> pg
  api --> sms
  portal --> sms
  api -.->|"Maps, push, BigQuery, traces"| outside
  portal -.->|"Vertex AI, BigQuery, traces"| outside
```

</details>

Solid arrows are paths a test or a local run exercises. Dotted arrows exist in code with no
recorded run against the real service; which app calls which service is in section 2. The
Supabase database is named only in the laptop's `.env`. Every outside call is tested against a
stand-in (`apps/api/src/test/setup.ts` stubs `fetch`).

## 1b. Delivery and operations

![Delivery today: CI and security scans run on every push; the deploy workflow stops at its first check; the GCP design is written, never applied](img/as-built-delivery.png)

<details>
<summary>Diagram source (Mermaid) - edit this, then run <code>render-diagrams.sh</code></summary>

```mermaid
flowchart TB
  dev["Owner and agent sessions<br/>pull requests to main"]

  subgraph github["GitHub - public repository"]
    ci["ci.yml<br/>lint, types, unit, integration,<br/>build, Terraform validate, 3 images<br/>WIRED"]
    sec["security.yml<br/>Gitleaks, audit gate,<br/>Checkov, CodeQL<br/>WIRED"]
    evalci["Poster reader evaluation<br/>25 synthetic posters<br/>WIRED"]
    pre["deploy.yml preflight<br/>ends with a notice<br/>WIRED"]
    build["deploy.yml build<br/>digest, SBOM, cosign<br/>CONFIGURED"]
    ship["deploy.yml deploy<br/>verify, migrate, candidate,<br/>smoke test, roll back<br/>CONFIGURED"]
    dbot["Dependabot<br/>WIRED"]
  end

  subgraph gcp["GCP - no project exists"]
    wif["Workload Identity Federation<br/>main branch only<br/>CONFIGURED"]
    ar[("Artifact Registry<br/>CONFIGURED")]
    run["Cloud Run: API, portal,<br/>migration job<br/>CONFIGURED"]
    sql[("Cloud SQL, private IP<br/>CONFIGURED, off by default")]
    mon["Budget, uptime check,<br/>email alert<br/>CONFIGURED"]
  end

  dev --> ci
  dev --> sec
  ci --> evalci
  dev --> pre
  pre -.-> build
  build -.-> wif
  build -.-> ar
  build -.-> ship
  ship -.-> run
  run -.-> sql
  mon -.-> run
  dbot --> dev
```

</details>

## 2. Components and evidence

| Component | Tag | Evidence |
|---|---|---|
| API: 45 route handlers under `/api`, the public event page `/e/[slug]` and the share page `/t/[token]` | WIRED by tests; runs locally | `apps/api/src/app/`; 36 unit test files in `apps/api/src/test/unit/` and 12 integration files in `apps/api/src/test/integration/`, run by `ci.yml` jobs `test` and `integration`; CI passed on `main` at `57c9e92` (4 December 2026) |
| Request hook: address limits, CORS allow-list, security headers | WIRED | `apps/api/src/proxy.ts`; `proxy.test.ts`, `rate-limit.test.ts` |
| Rate limits | WIRED, **in memory per process** | `apps/api/src/lib/rate-limit.ts:15` says a shared store is needed for a real rollout. The OTP send cap alone is counted in the database (`issueOtp`, `packages/db/src/otp.ts`) |
| Authorisation from the database on every request | WIRED | `requireActiveUser` in `apps/api/src/lib/auth.ts`; `auth.test.ts` |
| Mobile sessions: 15-minute access token, rotating refresh token | WIRED | `packages/db/src/refresh.ts`; `auth-refresh.int.test.ts`; ADR 0010 |
| Sign-in code by SMS | WIRED for development (console); **absent for production** | `packages/db/src/otp.ts:103-110`; `apps/api/src/app/api/auth/request-otp/route.ts:20-24` answers 503 |
| Merchant and admin portal: 16 dashboard pages and a sign-in page | WIRED by tests for sign-in, access, the poster apply and post approval rules; the rest builds in CI | `apps/merchant-portal/src/app/`; `portal-session.test.ts`, `portal-access.test.ts`, `poster-reader.test.ts`, `post-drafts.test.ts`, `event-posts.int.test.ts` |
| Customer and operator apps | CONFIGURED: type-check and bundles pass; never started on a phone | `apps/customer-app/`, `apps/driver-app/`; `docs/PLAN.md` Progress, Phase 2 ("Left: 2.1's check that both apps start on a phone") |
| Postgres 16, schema `ride`, 38 models, 8 migrations | WIRED | `packages/db/prisma/schema.prisma`; `packages/db/prisma/migrations/0_init` to `7_refresh_tokens`; CI's `integration` job runs `postgres:16-alpine` |
| Field encryption of ID numbers, codes and report notes | WIRED | `packages/db/src/crypto.ts`; `field-crypto.test.ts` |
| Audit log in the database | WIRED | `packages/db/src/audit.ts` (`recordAudit`, `recordAuditStrict`); called from the portal's actions, e.g. `apps/merchant-portal/src/lib/poster-actions.ts` |
| Local database container | WIRED | `docker-compose.yml` (a development password, port 5432 published on the host) |
| Supabase database | CONFIGURED; not verified | The root `.env` points at it (`AGENTS.md`, Conventions; ADR 0007, Alternatives). Not opened for this file |
| Maps: Routes and Places (New), server key only | CONFIGURED: tested against a stand-in; the key is in Secret Manager since 23 December 2026 and has made no call; no key in any tracked file | `packages/maps-service/`; `maps-service.test.ts`, `maps-cache.test.ts` |
| Push: Expo and FCM | CONFIGURED: tested against a stand-in | `packages/push-service/src/index.ts`; `notifications.test.ts`; FCM from a downloaded key (threat model PU-2) |
| Analytics to BigQuery, pseudonymised | CONFIGURED: a no-op without a dataset | `packages/analytics/`; `analytics.test.ts`, `analytics-privacy.test.ts` |
| Poster reader and post drafter (Gemini on Vertex AI) | CONFIGURED, off | `packages/poster-reader/`; ADR 0008; `packages/poster-reader/MODEL_CARD.md`. Never answered a real request |
| Poster reader evaluation in CI | WIRED | `npm run eval -w @ride/poster-reader` in `ci.yml` job `test`; 25 SYNTHETIC posters and 20 compromised answers for the reader, 32 for the drafter |
| promptfoo live run | CONFIGURED, validated offline only | `packages/poster-reader/eval/promptfoo/` |
| Tracing (OpenTelemetry to Cloud Trace over OTLP) | CONFIGURED, off | `packages/telemetry/`; `apps/*/src/instrumentation.ts`; `telemetry.test.ts` |
| ETA model | CONFIGURED; refuses to train under 200 trips | `scripts/train_eta_model.py`; `docs/vertex-ai-eta-model.md` |
| CI: lint, type-check, unit, integration, build, Terraform validate, three image builds | WIRED | `.github/workflows/ci.yml` |
| Security scans: Gitleaks (full history), npm audit gate, Checkov, CodeQL | WIRED | `.github/workflows/security.yml`; `scripts/audit-gate.mjs` |
| Branch protection on `main`: twelve required checks (lint and type-check, unit, integration, build, Terraform, three image builds, Gitleaks, the audit gate, Checkov, CodeQL); not strict; no force pushes or deletion; admins can override; no review required; auto-merge allowed | WIRED (6 December 2026) | Repository settings: `gh api repos/machetheDM/community-ride-app/branches/main/protection` |
| Dependabot | WIRED | `.github/dependabot.yml`; open pull requests #26 and #33 |
| Deploy workflow, preflight job | WIRED: runs on every push to `main` and ends with "Deploy skipped" | `.github/workflows/deploy.yml:51-108`; the Deploy run on `57c9e92` (4 December 2026) passed |
| Deploy workflow: build by digest, SBOM, keyless signature, verify, migrate, candidate revision, smoke test, roll-back | CONFIGURED, never run | `.github/workflows/deploy.yml:110-414` |
| Terraform for GCP | Foundations applied 22 December 2026; the database and services CONFIGURED, never created; `fmt` and `validate` in CI, Checkov in CI | `infra/gcp/*.tf`; `ci.yml` job `terraform`; `security.yml` job `iac` |
| Cloud Run: API, portal, migration job | CONFIGURED | `infra/gcp/cloudrun.tf` |
| Cloud SQL on a private network | CONFIGURED, off by default (`cloud_sql_enabled = false`) | `infra/gcp/database.tf`, `infra/gcp/network.tf`; ADR 0009 |
| Workload Identity Federation, main branch only | CONFIGURED | `infra/gcp/iam.tf` (`github_impersonation`) |
| Secret Manager, one list per workload | CONFIGURED | `infra/gcp/secrets.tf` |
| Budget alert ($25), uptime check with email | CONFIGURED | `infra/gcp/main.tf` (`google_billing_budget`), `infra/gcp/monitoring.tf` |
| Audit logs for data access, Security Command Center | DOCS ONLY | `docs/deploy.md` step 12 |
| Backups and restore drill | Backups CONFIGURED (`database.tf`); the drill DOCS ONLY | `docs/deploy.md` step 13 |
| SMS provider, Meta page and promotion | Absent | No code; `docs/PLAN.md` section 9 |

## 3. Trust boundaries and exposure

Today nothing is reachable from the internet, because nothing is hosted. The table gives today's
exposure first, then what the Terraform would expose if it were applied.

| What is reachable | Protection today | Evidence |
|---|---|---|
| **Today:** the API and portal on the laptop (ports 3000, 3001) | Whatever the laptop's firewall allows; development mode | `README.md`, "Run web apps" |
| **Today:** Postgres in Docker, port 5432 published on all the host's addresses | A development password in a tracked file; holds seed data only (`DEMO-…` ID values) | `docker-compose.yml`; `AGENTS.md`, Refusals |
| **Today:** the public GitHub repository, its workflows and their logs | `main` protected: twelve required checks, no force pushes; admins can override; secrets scanned on every push; no cloud credential exists to leak | Repository settings; `.github/workflows/security.yml` |
| **Today:** the Supabase database named in the root `.env` | Supabase's own access rules; not verified | `AGENTS.md`, Conventions |
| **As designed:** the API on Cloud Run, `allUsers` may invoke | Every route that matters calls `requireActiveUser`; address limits in `proxy.ts`; 60-second timeout; at most 4 instances | `infra/gcp/cloudrun.tf` (`api_public`, `google_cloud_run_v2_service.api`) |
| **As designed:** the portal on Cloud Run, `allUsers` may invoke | Its own sign-in and an `httpOnly` session cookie; pages check the role from the database | `infra/gcp/cloudrun.tf` (`portal_public`); `apps/merchant-portal/src/lib/session.ts:73` |
| **As designed:** Cloud SQL | No public address (`ipv4_enabled = false`), encrypted connections only, a deny-all ingress firewall, reached by Direct VPC egress | `infra/gcp/database.tf`, `infra/gcp/network.tf`; ADR 0009 |
| **As designed:** deploying | Only this repository's `main` branch may impersonate the deployer, checked by repository and owner id; a `production` environment for a reviewer | `infra/gcp/iam.tf`; `deploy.yml:236-238` |
| **As designed:** calls out to Google APIs, Expo and Vertex AI | Egress `PRIVATE_RANGES_ONLY`: only the database goes through the VPC; the rest leaves directly, unfiltered | `infra/gcp/cloudrun.tf` (`vpc_access`) |

## 4. Live versus local

| Part | On the laptop | In CI | In GCP |
|---|---|---|---|
| API, portal | Runs (`npm run dev`) | Built, unit and integration tested | Not deployed |
| Mobile apps | Bundles build | Type-checked | Not published; never run on a phone |
| Database | Docker Postgres 16; the root `.env` also names Supabase | `postgres:16-alpine`, throwaway | Cloud SQL written, never created |
| Sign-in codes | Printed to the console | Tested with the console transport | 503: no provider |
| Maps, push, BigQuery, Vertex AI, Cloud Trace | Off unless the owner sets keys; no record that any was set | Stand-ins only | Not created |
| Images | — | Built for all three (`ci.yml` job `docker`) | Never pushed |
| Secrets | `.env` files, untracked | None used | Containers created; only the Maps key has a value |

## What could not be verified

1. Whether the Supabase database named in the root `.env` still exists, and what it holds. The
   file was not opened, by rule.
2. Whether a Maps, Firebase or Vertex AI key has ever been set on the laptop and used.
3. Whether the mobile apps start on a phone (`docs/PLAN.md`, Phase 2, left to do).
4. Branch protection on `main` was read from GitHub's API on 6 December 2026; no file in the
   repository records it, so a later change to the settings would not show in a diff.
5. That the Terraform applies cleanly: `validate` and Checkov pass, but `plan` needs a project.
6. The cost estimates in `docs/deploy.md` and ADR 0009: read from Google's pricing pages on
   26 November 2026, never billed.
7. That `TRUST_PROXY_HOPS=1` is right for Cloud Run (`AGENTS.md`, Open): needs one real request.
