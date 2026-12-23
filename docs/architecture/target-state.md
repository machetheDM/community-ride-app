# Target state: GCP only

Written 6 December 2026. **Everything here is PLANNED unless tagged otherwise.** Much of it is
already written as Terraform and a workflow; those parts are tagged CONFIGURED with the file, and
none has been applied ([as-built.md](as-built.md)).

**Platform: GCP.** Decided by ADR 0007 (`docs/adr/0007-gcp-only.md`): the author's portfolio gives
each project one cloud, and this project's is GCP. Meta stays outside GCP because the customers
are on Facebook. Two more outside services exist in the code today, Expo's push service and the
Supabase development database; [why.md](why.md) says whether replacing each is worth it.

**Scale it is sized for:** one district, up to about 50 operators, 2 to 3 shopping complexes with
about 20 stores, a few events a month, and at most a few thousand trips and orders a month in the
first year (`docs/PLAN.md`, section 1, an estimate to be replaced by pilot numbers). One person
runs it. Not a city, and not a bank.

| Tier | What it is | Who it is for |
|---|---|---|
| Core | This client needs it to run safely at the scale above | The business |
| Practice | Built once to learn it; the evidence is kept and written up, with what it cost; anything that bills is switched off afterwards. Never described as something the client required | The author's skills |
| Scale | One sentence on what would change with growth; not drawn, not built | Later |

## 1. Runtime and security

![Target runtime: Cloud Run services in africa-south1, a private Cloud SQL, Secret Manager, and the outside services each named](img/target-runtime-and-security.png)

<details>
<summary>Diagram source (Mermaid) - edit this, then run <code>render-diagrams.sh</code></summary>

```mermaid
flowchart TB
  subgraph internet["Internet"]
    phones["Customer and operator apps<br/>store builds"]
    browsers["Admins and merchants<br/>browser"]
    public["Anyone with a link<br/>event and share pages"]
  end

  subgraph edge["Google front end - public"]
    dom["Custom domain<br/>Core, mechanism to choose"]
  end

  subgraph project["GCP project, africa-south1"]
    subgraph run["Cloud Run - each its own service account"]
      api["API and public pages<br/>CONFIGURED"]
      portal["Portal<br/>CONFIGURED"]
      job["Migration job<br/>CONFIGURED"]
      prune["Token prune job<br/>Cloud Scheduler<br/>Core"]
    end
    subgraph vpc["Private network, deny-all ingress"]
      sql[("Cloud SQL Postgres 16<br/>private IP, one role per workload<br/>CONFIGURED, roles Core")]
    end
    sm["Secret Manager<br/>one list per workload<br/>CONFIGURED"]
    logs["Cloud Logging and Audit Logs<br/>data access on secrets and SQL<br/>Core"]
    alerts["Budget, uptime and<br/>log-based alerts to phone<br/>CONFIGURED, phone Core"]
  end

  subgraph google["Other Google services"]
    maps["Maps Platform<br/>key restricted, quota set"]
    sms["Sign-in codes by SMS<br/>Core, provider in an ADR"]
    fcm["FCM from the runtime identity<br/>no key"]
    vertex["Vertex AI Gemini<br/>region by the owner<br/>Practice, off"]
  end

  meta["Meta: page and paid promotion<br/>posted by a person"]

  phones --> dom
  browsers --> dom
  public --> dom
  dom --> api
  dom --> portal
  run --> sql
  run --> sm
  run -->|"API: Maps, SMS, FCM<br/>portal: SMS, Vertex AI"| google
  run --> logs
  logs --> alerts
  browsers -.-> meta
```

</details>

Each workload's own grants are in the identity table below: an arrow from the Cloud Run group
does not mean every service may use every destination.

## 2. Data, models and language models

![Target data and models: Postgres as the record, pseudonymised events to BigQuery, the poster reader behind an admin, and the models that wait for data](img/target-data-and-models.png)

<details>
<summary>Diagram source (Mermaid) - edit this, then run <code>render-diagrams.sh</code></summary>

```mermaid
flowchart TB
  subgraph record["System of record"]
    pg[("Cloud SQL Postgres<br/>trips, orders, fees as events,<br/>posters, ModelCall")]
  end

  subgraph analysis["Analysis - Practice"]
    bq[("BigQuery ride_analytics<br/>pseudonymised ids,<br/>partitioned by day")]
    dash["Portal analytics page<br/>read-only account"]
  end

  subgraph lm["Poster reader and post drafter - Practice, off"]
    poster["Poster image<br/>from a partner venue"]
    gem["Gemini on Vertex AI<br/>no tools, fixed schema"]
    check["Checker<br/>schema, set-aside rules, dates"]
    person["Admin applies or approves<br/>field by field"]
    evalset["Evaluation set in CI<br/>25 synthetic posters"]
  end

  subgraph waits["Scale - waits for data"]
    eta["ETA correction<br/>200 trips"]
    seats["Seats per event<br/>about 20 events"]
  end

  pg -->|"completed trips and orders"| bq
  bq --> dash
  poster --> gem
  gem --> check
  check --> person
  person --> pg
  gem -->|"latency, tokens, cost,<br/>prompt version"| pg
  evalset -.-> check
  pg -.-> eta
  pg -.-> seats
```

</details>

## 3. Delivery pipeline

![Target delivery: pull request checks, then on main a signed, scanned build by digest, a person's approval, migrations, a candidate revision and an automatic roll-back](img/target-delivery-pipeline.png)

<details>
<summary>Diagram source (Mermaid) - edit this, then run <code>render-diagrams.sh</code></summary>

```mermaid
flowchart TB
  pr["Pull request"]
  subgraph checks["Checks on every pull request - WIRED"]
    ci["Lint, types, unit,<br/>integration, build"]
    sec["Gitleaks, audit gate,<br/>Checkov, CodeQL"]
    ev["Poster reader evaluation"]
    tf["Terraform fmt, validate"]
  end
  merge["Merge to main<br/>by the owner"]
  subgraph deploy["deploy.yml on main - CONFIGURED"]
    pre["Preflight<br/>variables, branch"]
    build["Build three images,<br/>push by digest"]
    sbom["SBOM with Syft"]
    scan["Scan the SBOM<br/>Core, not yet written"]
    sign["cosign sign and attest<br/>keyless"]
    gate["production environment<br/>a person approves"]
    verify["Verify signatures"]
    mig["Migration job"]
    cand["Candidate revisions,<br/>no traffic, smoke test,<br/>digest check"]
    promote["All traffic, smoke test"]
    back["Roll back traffic<br/>on failure"]
  end

  pr --> checks
  checks --> merge
  merge --> pre
  pre --> build
  build --> sbom
  sbom --> scan
  scan --> sign
  sign --> gate
  gate --> verify
  verify --> mig
  mig --> cand
  cand --> promote
  promote -.-> back
```

</details>

## 4. Core design

### Network layout

- One VPC, `community-ride`, with one subnet for Cloud Run's Direct VPC egress and a /24 peered to
  Google's service network for Cloud SQL (CONFIGURED, `infra/gcp/network.tf`). No Serverless VPC
  Access connector to pay for.
- Cloud SQL has no public address and refuses unencrypted connections (CONFIGURED,
  `infra/gcp/database.tf`; ADR 0009). Core addition: the apps and the job verify the server's
  certificate (`sslmode=verify-ca` with Cloud SQL's CA), closing ADR 0009's open item.
- A deny-all ingress firewall rule with logging, and flow logs at a 25% sample (CONFIGURED).
- Egress stays `PRIVATE_RANGES_ONLY`: calls to Google APIs, Expo and Maps leave directly. Filtering
  them needs Cloud NAT and egress rules (Scale).
- The two services keep `allUsers` as invoker: the apps and the public pages are anonymous to
  Cloud Run, and sign-in happens inside the application (`infra/gcp/cloudrun.tf`). A custom domain
  for the public event pages is Core before the first Facebook post links to one; Cloud Run domain
  mapping and Firebase Hosting rewrites are the free options, and whether each serves
  `africa-south1` is to be checked before choosing. A global load balancer with Cloud Armor is
  Scale.

### Identity and roles

| Identity | Who or what | Can do | Cannot do |
|---|---|---|---|
| Admin | The owner's Google account, 2-step verification with a security key | Everything in the project; the only identity that runs `terraform apply` | Be used by CI; hold a downloaded key |
| Break-glass | A second Google account, security key kept offline; a log-based alert fires on any sign-in (Core) | Owner role, for the day the first account is lost | Be used day to day |
| Read-only | `roles/viewer` for a reviewer or accountant, granted for a period and removed (Core when needed) | See resources, logs and bills | Read secret values or the database |
| Deployer | `community-ride-deployer`, through Workload Identity Federation from this repository's `main` only (CONFIGURED, `infra/gcp/iam.tf`) | Push images, deploy revisions, run the migration job (`run.developer`, `artifactregistry.writer`, act as the three runtime accounts) | Change IAM, make a service public, read secrets, hold a key |
| API workload | `community-ride-api` (CONFIGURED) | Read its 9 secrets; write to the analytics dataset; write traces | Read the portal's session key; administer anything |
| Portal workload | `community-ride-portal` (CONFIGURED) | Read its 3 secrets; read the analytics dataset; call a Vertex AI model (one permission, only when the reader is set up) | Read the analytics salt, the JWT key or the ID-number keys |
| Migration job | `community-ride-migrator` (CONFIGURED) | Read its one connection string; run `prisma migrate deploy` | Serve requests |
| Database roles | One Postgres role per workload, owner role for migrations only (Core, threat model IN-4) | Each workload only its own tables and verbs | The apps alter the schema |
| Application roles | `CUSTOMER`, `DRIVER`, `RIDER`, `MERCHANT`, `ADMIN`, read from the database on every request (WIRED, `requireActiveUser`) | What each route allows | Rely on the token's claim |

### Secrets and keys

- Values live only in Secret Manager; Terraform creates the containers and grants, never values
  (CONFIGURED, `infra/gcp/secrets.tf`; `AGENTS.md`, Refusals).
- Each workload reads only its own list. Core fix: the portal also needs `field-encryption-key`
  to decrypt report notes on `/dashboard/reports`, and its list does not have it yet (gap 5).
- No service-account keys. Core fix: initialise Firebase Admin from the API's runtime identity and
  delete the `firebase-service-account` secret (threat model PU-2).
- Rotation: a written runbook per secret, rehearsed once, with the date kept (Core). The field
  encryption key needs a re-encryption step, so it is rotated only on suspicion.
- Customer-managed encryption keys (Cloud KMS): Scale, as the Checkov skips in `infra/gcp` say.

### Logging and audit

| What | Where | Kept |
|---|---|---|
| Admin activity on GCP resources | Cloud Audit Logs, `_Required` bucket (on by default) | 400 days |
| Data access to Secret Manager and Cloud SQL | Cloud Audit Logs, switched on (Core; `docs/deploy.md` step 12) | 30 days, `_Default` bucket |
| Requests and errors, structured, with a request id | Cloud Logging from Cloud Run | 30 days |
| Spans for each request and model call | Cloud Trace over OTLP (CONFIGURED, `packages/telemetry`) | 30 days |
| Sign-ins, role changes, money, reports, poster readings, post approvals | The `AuditLog` table in Postgres (WIRED, `packages/db/src/audit.ts`) | With the data |
| Model calls: model, prompt version, latency, tokens, cost, outcome | `ModelCall` in Postgres (WIRED in code) | With the data |
| Database DDL and role changes | pgAudit to Cloud Logging (CONFIGURED, `database.tf`) | 30 days |
| A copy of audit logs that an admin cannot shorten | A log sink to a bucket with a locked retention policy | 1 year (Practice) |

Alerts (Core): the API down from two regions (CONFIGURED, `monitoring.tf`, email; add the phone),
budget at 50%, 80% and 100% (CONFIGURED), a 5xx rate above 5% for 10 minutes, any
`auth.refresh.reuse` audit row, and any break-glass sign-in.

### Backups and recovery

- **Targets:** back within 2 hours (RTO), losing at most 5 minutes (RPO), as `docs/deploy.md`
  step 13 suggests. Stated for a pilot whose fallback is cash and a phone call.
- Daily automated backups kept 14 deep, and point-in-time recovery with 7 days of logs
  (CONFIGURED, `database.tf`). Deletion protection in both Terraform and the Cloud SQL API.
- A monthly export to a Cloud Storage bucket in another region, so a lost instance or project is
  not a lost business (Core). A retention lock on that bucket is Practice.
- **Drill:** clone to a point in time, time it, check row counts and one known trip, delete the
  clone; first before real users, then every quarter (Core, PLAN 5.6).
- Images: the last ten builds of each are kept, so a roll-back finds its digest
  (CONFIGURED, `cloudrun.tf`).

### CI/CD with security scanning

| Stage | Check | Fails the build on |
|---|---|---|
| Pull request | Lint, type-check, unit tests, build (WIRED, `ci.yml`) | Any error |
| Pull request | Integration tests on a throwaway Postgres (WIRED) | Any failure |
| Pull request | Poster reader evaluation, no model call (WIRED) | A defence missed, a correct field set aside |
| Pull request | Gitleaks over full history (WIRED, `security.yml`) | Any unlisted finding |
| Pull request | npm audit gate (WIRED, `scripts/audit-gate.mjs`) | A high or critical advisory not excepted, or an exception past its date |
| Pull request | Checkov on Terraform and Dockerfiles; Terraform fmt and validate (WIRED) | A failed check not skipped with a reason |
| Pull request | Semgrep (WIRED; CodeQL until 23 December 2026) | A finding at warning level or above |
| Pull request | Three image builds (WIRED) | A build error |
| Merge | `scripts/merge-ready.mjs`, run by hand: the twelve checks must have passed (branch protection did this until the repository went private, ADR 0020) | A required check failed or missing, or a branch behind `main` |
| Main | Preflight (WIRED) | Wrong branch; malformed variables on a manual run |
| Main | Build by digest, SBOM, keyless signature and attestation (CONFIGURED, `deploy.yml`) | No digest; a signing error |
| Main | Scan each SBOM for known vulnerabilities (Core, not yet written: Grype on the Syft output) | A fixable critical in an image |
| Main | A person approves in the `production` environment (CONFIGURED, needs the owner's setting) | No approval |
| Main | Signature verified against this workflow on `main`; migrations; candidate revision with smoke test and digest check; roll-back of traffic on failure (CONFIGURED) | Any step |

Terraform `plan` on pull requests through a read-only identity is Practice; at one person the
owner runs `plan` and `apply` by hand (PLAN 5.4).

### Cost guardrails

| Service | Monthly estimate | Source |
|---|---|---|
| Cloud SQL `db-f1-micro`, 10 GiB SSD, backups | $10 to $16 | ADR 0009; `docs/deploy.md`, "Costs, estimated" (26 November 2026) |
| Cloud Run, two services and a job, scale to zero | $0 inside the free tier | `docs/deploy.md` |
| Artifact Registry, Secret Manager | about $1 | `docs/deploy.md` |
| Cloud Logging, Trace, uptime check, alerting | $0 at this volume | `docs/deploy.md`; alerting policies to be charged from no sooner than 1 September 2027 |
| Cloud Scheduler, one prune job | $0 (three jobs free) | Estimate; check the pricing page |
| Backup exports to another region | under $0.10 | Estimate: a database of a few hundred MB |
| SMS for sign-in codes | **Not estimated** | Depends on the provider the ADR chooses; price per SMS to South Africa to be read |
| Vertex AI (Practice, off) | Not measured; capped by switch-off rule T4 at $1 a day | `packages/poster-reader/MODEL_CARD.md` |
| **Total** | **about $11 to $18 a month, plus SMS** | Against the $25 budget alert (`infra/gcp/variables.tf`, `monthly_budget_usd`) |

The budget is an alert, not a cap. Every billable resource depends on it in Terraform, so it
exists first (CONFIGURED, `infra/gcp/main.tf`). Cloud SQL is off until the owner sets
`cloud_sql_enabled`. Practice items that bill are deleted after their evidence is kept.

## 5. Skill lanes: what a senior engineer is expected to design and explain

### a. Cloud security, mapped to the eleven C|CSE modules

| Module | Control in this design | GCP services | Tier | You should be able to explain |
|---|---|---|---|---|
| 1 Introduction to Cloud Security | A shared-responsibility table for this stack: what Google secures, what the owner does | Cloud Run, Cloud SQL, Secret Manager | Core | "On Cloud Run and Cloud SQL, which security tasks are still yours, and which did you hand to Google?" |
| 2 Cloud Platform and Infrastructure Security | Private database, deny-all ingress, Direct VPC egress, no keys, per-workload accounts | VPC, Private Service Access, IAM, Workload Identity Federation | Core | "Why Direct VPC egress instead of a connector, and what can a compromised API instance still reach?" |
| 3 Application Security in Cloud | Authorisation from the database per request, conditional writes, CSP, rate limits in Postgres | Cloud Run; Semgrep in CI | Core | "Why not trust the role in the JWT, and how do you stop two operators taking one trip?" |
| 4 Data Security in Cloud | Field encryption of ID numbers, codes and notes; pseudonymised analytics; data map | Cloud SQL, Secret Manager, BigQuery | Core | "Who can decrypt an ID number, and how would you prove the analytics dataset cannot be joined back to a person?" |
| 5 Security Operations in Cloud | Audit logs with data access on secrets and SQL, log-based alerts to a phone | Cloud Logging, Cloud Monitoring | Core | "Which three alerts would wake you at night, and which would you never set?" |
| 6 Penetration Testing in Cloud | A scoped test of the deployed API and portal against the threat model, by the owner; the red-team posters | Cloud Run | Practice | "What does Google's acceptable-use policy let you test without asking, and what is out of scope?" |
| 7 Incident Response in Cloud | Runbooks: leaked secret, compromised deploy, wrong event published, model switched off | Cloud Logging, Secret Manager, Cloud Run revisions | Core | "A Maps key leaks on a Saturday night. Walk me through the first hour." |
| 8 Forensic Investigation in Cloud | Audit logs kept a year in a locked bucket; snapshot a revision and the database before fixing | Log sinks, Bucket Lock, Cloud SQL clone | Practice | "How do you preserve evidence on a serverless platform with no disk to image?" |
| 9 Business Continuity and Disaster Recovery | RTO 2 h, RPO 5 min, cross-region export, quarterly restore drill; cash and phone as the business fallback | Cloud SQL backups and PITR, Cloud Storage | Core | "Your region is down for a day. What still works, and what did you decide not to pay for?" |
| 10 Governance, Risk Management, and Compliance | Risk register (the threat model), POPIA data map, the AI risk tables, ADRs | Security Command Center (Practice) | Core; SCC Practice | "How do you show an auditor that a person approves everything the model produces?" |
| 11 Standards, Policies, and Legal Issues | POPIA s72 for poster processing outside South Africa; `SECURITY.md`; data retention | Vertex AI region choice | Core | "Which POPIA ground lets you send a poster to a European region, and who signed it off?" |

### b. Other lanes

**Data and cloud security engineering**

| Control | Standard to meet | Tier |
|---|---|---|
| Data map: each personal field, its table, its protection, who reads it | Kept in [security-view.md](security-view.md) and checked against `schema.prisma` when a migration adds a column | Core |
| One database role per workload | A portal session cannot `UPDATE` a ledger row; a test proves it (IN-4) | Core |
| Encrypted fields stay encrypted outside the app | No ID number, code or note appears in logs, audit detail or BigQuery; a test per path | Core |
| Retention and deletion | Refresh tokens past expiry pruned daily; a person's data removable on request, with the audit row kept | Core |
| Analytics cannot be joined back | The salt is readable by the API only (CONFIGURED, `secrets.tf`) | Practice (BigQuery) |

**DevSecOps**

| Control | Standard to meet | Tier |
|---|---|---|
| Every action and base image pinned to a commit or digest | Already WIRED; Dependabot keeps them moving | Core |
| SBOM, signature, verification before deploy | CONFIGURED in `deploy.yml`; first run kept as evidence | Core |
| Vulnerability scan of each SBOM | Fails the deploy on a fixable critical | Core |
| Deploy by digest, candidate revision, automatic roll-back | CONFIGURED; first real roll-back rehearsed once | Core |
| Remote Terraform state with versioning | A bucket made in `docs/deploy.md` step 3 | Core |
| Binary Authorization requiring the cosign attestation | Cloud Run refuses an unsigned image | Practice |
| Plan on every pull request | A read-only identity posts the plan | Practice |

**AI and ML engineering**

| Control | Standard to meet | Tier |
|---|---|---|
| The model's output is untrusted | Fixed schema, checker, a person applies (WIRED in code) | Practice (the feature) |
| Red-team set mapped to OWASP LLM Top 10 and MITRE ATLAS, in CI | Already WIRED: 12 red-team posters, 20 compromised answers | Practice |
| Switch-off criteria with a measure each | Written (`MODEL_CARD.md`); exercised once in a drill | Practice |
| Per-call record of model, prompt version, tokens, cost | WIRED in code; a day's cost by script | Practice |
| Live run against a held-out set, accuracy per language | Needs the GCP project and a region | Practice |

**Data science**

| Control | Standard to meet | Tier |
|---|---|---|
| A baseline before any model | 4.2's manual timing; Google's ETA for the ETA model | Core |
| Held-out evaluation | Train on earlier trips, test on later ones | Scale - waits for data |
| Thresholds enforced in code | `train_eta_model.py` refuses under 200 trips | Core |

### c. The starting point, honestly

There is no trained model and no analysis today: the database holds no real trips. The one
language-model feature, the poster reader and its post drafter, is built and has never answered
a real request. Two model ideas the platform's own data could support later:

| Idea | Baseline to beat | Measured on unseen data | When it fails | Cost to run | Tier |
|---|---|---|---|---|---|
| ETA correction for rides | Google's Routes ETA (`docs/vertex-ai-eta-model.md`) | Trained on earlier trips, scored on the latest month's | The app shows Google's ETA; the script refuses a model that does not beat it | Small: a batch job; no endpoint | Scale - waits for data: 200 completed trips |
| Seats needed per event, for operators | Last similar event's bookings | Leave-one-event-out | Operators see bookings so far, as today | None beyond a query | Scale - waits for data: about 20 events |

**The poster reader and post drafter (Practice):** baseline, an admin typing the event in, timed
(PLAN 4.2, not measured). Measured on a held-out set of posters the prompt was not written
against: today 25 SYNTHETIC posters, of which 3 are in Setswana, isiZulu or Sesotho; real ones
when venues send them. Failure: the switch, with written criteria S1 to S6 and T1 to T7, and the
manual form (`packages/poster-reader/MODEL_CARD.md`). Cost: recorded per call, capped at $1 a day
by T4. Input is untrusted: the red-team set maps to OWASP LLM01, 02, 05, 06, 07, 09 and 10
(`eval/cases.json`). **Where the text goes:** the poster image to Vertex AI in a region the owner
has not chosen; Google listed no Gemini model in `africa-south1` on 26 November 2026, so posters
would leave South Africa (POPIA s72, threat model AI-6).

## 6. What would change at larger scale

- Cloud SQL `REGIONAL` with a standby, and a larger tier, once a lost hour costs more than the
  standby.
- Rate limits in Memorystore instead of Postgres once a counter row per request becomes load.
- A global load balancer with Cloud Armor and IAP-style controls for the portal, and Cloud NAT
  with egress rules.
- Customer-managed encryption keys if a client or regulator asks.
- VPC Service Controls around BigQuery and Cloud SQL once the project sits in an organisation.
- The two waiting models, once their data thresholds are met.

## 7. What deliberately stays as it is

- Posters stay in Postgres (ADR 0006): a few a month, at most 2 MB each.
- One region, `africa-south1`, for everything but the model.
- No automatic switch on the model; a person reads the measures (ADR 0008, 6 December addendum).
- Nothing posts to Facebook from code (ADR 0008); Meta stays the one outside service.
- No model trained below its threshold.
- Scale to zero, accepting a cold start (`docs/cloud-run-deployment.md`).
