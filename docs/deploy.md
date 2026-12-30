# Deploying to Google Cloud: the owner's runbook

**State: steps 1 to 8 done on 22 and 23 December 2026.** The project `community-ride-prod` has billing on (a paid account, no free credit), the
database, the API, the portal and the two jobs. The first admin was made on 23 December (step 8a). No bill has
been paid, and steps 9 onwards have not been run. **Live now: commit `ba5ce47`**, since 26 December 2026 (run 51977080598).

The owner signed in, opened the billing account, entered the card and typed the secret values. An
assistant ran the other steps, each after the owner's yes, and saw no credential. The same holds for the steps left: the owner may
run them in PowerShell, or approve them one at a time.

This is `docs/PLAN.md` Phase 5. Claims are tagged (PRACTICES ALL-1):

| Tag | Meaning |
|---|---|
| **WIRED** | Running in the project and exercised there |
| **APPLIED** | Created in the project by Terraform and confirmed there; nothing uses it yet |
| **CONFIGURED** | Written and checked by CI (`terraform validate`, Checkov, the image builds), never applied |
| **DOCS ONLY** | A step written here; nothing in the repository enforces it |
| **PLANNED** | Named, not yet written |

| Piece | State | Proof |
|---|---|---|
| Cloud Run: API, portal, migration job | WIRED since 23 December 2026 | `infra/gcp/cloudrun.tf` |
| Nightly pruning job and its Cloud Scheduler trigger (ADR 0010) | WIRED: it finished on 24, 25 and 26 December 2026; the deletes are tested against Postgres | `infra/gcp/prune.tf`, `packages/db/src/prune.ts`, `apps/api/src/test/integration/prune.int.test.ts` |
| FCM signed as the API's own account, no key (threat model PU-2) | CONFIGURED, granted when `fcm_enabled` is set; unit tests prove no key is read | `infra/gcp/iam.tf` (`api_fcm_sender`), `packages/push-service`, `apps/api/src/test/unit/notifications.test.ts` |
| Cloud SQL, private IP only (ADR 0009) | WIRED since 23 December 2026: no public address, encrypted connections only | `infra/gcp/database.tf`, `network.tf` |
| Secret Manager containers, names only | APPLIED, 22 December 2026; the owner gave them values on 23 December | `infra/gcp/secrets.tf` |
| One database identity per workload; IAM sign-in for the API and portal; server certificate verified (ADR 0012) | CONFIGURED; grants and verification tested on a local Postgres | `infra/gcp/database.tf`, `packages/db/prisma/migrations/8_db_roles`, `packages/db/src/connection.ts` |
| Workload Identity Federation, main only | WIRED since 23 December 2026: every deploy run signs in with it | `infra/gcp/iam.tf` |
| Least-privilege accounts (API, portal, migrator, pruner, prune trigger, deployer) | APPLIED, 22 December 2026 | `infra/gcp/iam.tf` |
| Vertex AI call permission for the portal only | CONFIGURED, created only when the region is chosen | `iam.tf`, `google_project_iam_custom_role.model_caller` |
| Spans to Cloud Trace | CONFIGURED; tests prove it is off by default | `packages/telemetry`, `apps/api/src/test/unit/telemetry.test.ts` |
| Budget alert | APPLIED, 22 December 2026: $25 a month; no alert seen arriving | `infra/gcp/main.tf` |
| Uptime check with an email alert (5.5) | APPLIED, on `/api/health/ready`; no alert seen arriving | `infra/gcp/monitoring.tf` |
| Deploy workflow: digest, SBOM, keyless signature, smoke test (5.3) | WIRED since 23 December 2026 (run 51304539114), and in two runs, build then go live, on 26 December (runs 51963757150 and 51977080598), 27 December (runs 52142460142 and 52144226920), 29 December (runs 52374943717 and 52561086140) and 30 December (runs 52789394164 and 52792546425); its roll-back has not been exercised | `.github/workflows/deploy.yml` |
| The owner's apply, plan output and first bill (5.4) | First apply done, 22 December 2026; the first bill is still to come | step 4 |
| Audit logs for data reads; Security Command Center (5.5) | DOCS ONLY | step 12 |
| Timed restore drill (5.6) | PLANNED | step 13 |
| The five architecture documents (5.1) | PLANNED | — |

## Costs, estimated

Read from Google's pricing pages on **26 November 2026**. Estimates, not bills: confirm in the
pricing calculator for `africa-south1` before each step that bills.

| Service | Expected at pilot volume | Source and figure |
|---|---|---|
| Cloud SQL `db-f1-micro`, 10 GiB SSD, backups | **$10 to $16 a month** from the hour it is created | ADR 0009 has the breakdown and both sources |
| Cloud Run (API and portal, scale to zero) | $0 | cloud.google.com/run/pricing: 180,000 vCPU-seconds, 360,000 GiB-seconds and 2 million requests free a month per billing account; `africa-south1` is Tier 1 |
| Artifact Registry | under $1 a month | cloud.google.com/artifact-registry/pricing: 0.5 GiB free, then $0.000136986 per GiB-hour (about $0.10 per GiB-month). Ten builds of three images kept, about 5 GiB |
| Secret Manager | about $0.25 a month | cloud.google.com/secret-manager/pricing: 6 active versions and 10,000 accesses free a month, then $0.000082192 per version-hour (about $0.06 a month). Ten secrets |
| Cloud Trace | $0 | cloud.google.com/products/observability/pricing: first 2.5 million spans a month per billing account free, then $0.20 a million |
| Cloud Scheduler (the nightly prune) | $0 | cloud.google.com/scheduler/pricing: three jobs free a month per billing account, then $0.10 a job a month (from memory on 4 December 2026: confirm on the page). One job here. The job's own run, a few seconds a night, is inside Cloud Run's free tier |
| Uptime check | $0 | same page: 1 million executions a month per project free. This check makes about 26,000 (3 regions, every 5 minutes) |
| Alerting policy | $0 now | same page: Google will charge $0.35 a month per metric in a policy from no sooner than 1 September 2027 |
| Vertex AI (poster reader) | not measured | depends on the model and region chosen in step 9; each call's tokens and cost are recorded (`ModelCall`) |
| **Total** | **about $11 to $18 a month** with Cloud SQL on; under $2 without | — |

The $25 budget alert (`monthly_budget_usd`) is an alert, not a cap. GCP has no hard spending limit.

---

## 1. Create the project and link billing

**Done, 22 December 2026.** Install the tool first, then open a new terminal:

```powershell
winget install --id Google.CloudSDK --exact --source winget
```

Under an organisation, add `--organization=ORGANIZATION_ID` to `projects create`.

```powershell
gcloud auth login
gcloud projects create community-ride-prod --name="Kasi Move"
gcloud config set project community-ride-prod
gcloud billing accounts list
```

```powershell
gcloud billing projects link community-ride-prod --billing-account=BILLING_ACCOUNT_ID
```

Note the project **number** (the budget needs it, and it is not the id):

```powershell
gcloud projects describe community-ride-prod --format="value(projectNumber)"
```

## 2. Credentials for Terraform, and the APIs it needs to start

**Done, 22 December 2026.**

Terraform uses your own login through Application Default Credentials. No key file.

```powershell
gcloud auth application-default login
gcloud auth application-default set-quota-project community-ride-prod
gcloud services enable serviceusage.googleapis.com cloudresourcemanager.googleapis.com cloudbilling.googleapis.com billingbudgets.googleapis.com iam.googleapis.com
```

Terraform enables every other API itself (`main.tf`, `google_project_service.required`). `iam` is here
because the first apply stopped without it: the providers name this project on every call
(`user_project_override`), which the budget needs, and Terraform then reads accounts through it.

## 3. A bucket for Terraform state

**Done, 22 December 2026.**

Versioned, so a bad apply can be undone. State holds resource metadata, never a secret value.

```powershell
gcloud storage buckets create gs://community-ride-tfstate --location=africa-south1 --uniform-bucket-level-access --public-access-prevention
gcloud storage buckets update gs://community-ride-tfstate --versioning
```

`infra/gcp/backend.tf` names the bucket (CI's `terraform init -backend=false` ignores it).

## 4. First apply: nothing that bills by the hour

**Done, 22 December 2026:** 86 resources; a plan straight after showed no changes. `alert_email` was left
empty: set it before the first deploy, or no uptime alert is created.

```powershell
Set-Location infra/gcp
Copy-Item terraform.tfvars.example terraform.tfvars
notepad terraform.tfvars
```

Fill in `project_id`, `project_number`, `billing_account_id`, the GitHub ids, and
`alert_email`. Leave every `*_image` empty and `cloud_sql_enabled = false`.

```powershell
terraform init
terraform plan -out=first.tfplan
```

**Read the plan.** It should show the budget, APIs, six service accounts, the WIF pool, the
network, secret containers, BigQuery and Artifact Registry, and no Cloud Run service or Cloud SQL
instance. Keep the plan text outside the repository (PLAN 5.4):

```powershell
terraform show -no-color first.tfplan | Out-File -Encoding utf8 $HOME\community-ride-first-plan.txt
terraform apply first.tfplan
```

Check the budget exists before going on:

```powershell
gcloud billing budgets list --billing-account=BILLING_ACCOUNT_ID
```

## 5. Turn on Cloud SQL (this starts billing, about $10 to $16 a month)

Set `cloud_sql_enabled = true` in `terraform.tfvars`, then:

```powershell
terraform plan -out=sql.tfplan
terraform apply sql.tfplan
```

Creating the instance takes ten minutes or more. Confirm it has a private address only:

```powershell
gcloud sql instances describe community-ride-pg --format="value(ipAddresses)"
```

The output should list one address with type `PRIVATE`.

## 6. Secret values: added out of band, never through Terraform

A value passed to Terraform lands in state in plaintext. Each value goes straight into Secret
Manager. PowerShell 5.1 adds a newline to anything piped into `gcloud`, and that newline becomes part
of the secret, so this helper writes the value to a temporary file without one and deletes it:

```powershell
function New-RandomHex([int]$Bytes = 32) {
  $b = New-Object byte[] $Bytes
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  -join ($b | ForEach-Object { $_.ToString("x2") })
}

function Set-SecretValue([string]$Name, [string]$Value) {
  $tmp = [IO.Path]::GetTempFileName()
  try {
    [IO.File]::WriteAllText($tmp, $Value)
    gcloud secrets versions add $Name --data-file=$tmp
  } finally {
    Remove-Item $tmp -Force
  }
}
```

The database's one password: the schema owner, which only the migration job uses (ADR 0009,
ADR 0012). The API and the portal have no database password at all: Terraform made their IAM
database users in step 5, and they sign in with a token for their own service account. Hex, so
the password needs no URL-encoding:

```powershell
$dbPassword = New-RandomHex 24
gcloud sql users create ride_migrator --instance=community-ride-pg --password=$dbPassword
$dbHost = terraform output -raw cloud_sql_private_ip
Set-SecretValue database-migrate-url "postgresql://ride_migrator:$dbPassword@${dbHost}:5432/community_ride"
Remove-Variable dbPassword
```

The string carries no `sslmode`: the job verifies the server against the instance's CA, which
Terraform passes to it, and it refuses to connect otherwise. Check the IAM users exist:

```powershell
gcloud sql users list --instance=community-ride-pg --format="table(name,type)"
```

Four rows: `ride_migrator` (BUILT_IN), and `community-ride-api@community-ride-prod.iam`,
`community-ride-portal@community-ride-prod.iam` and `community-ride-pruner@community-ride-prod.iam`
(CLOUD_IAM_SERVICE_ACCOUNT). The pruning job signs in like the services, as a member of
`ride_prune`, which may delete expired sign-in rows and nothing else; it has no secret.

The keys the apps generate nothing for. Each is made once and never seen again:

```powershell
foreach ($s in "jwt-secret", "analytics-hash-salt", "portal-session-secret", "otp-hash-key", "field-encryption-key", "blind-index-key", "refresh-token-hash-key") {
  Set-SecretValue $s (New-RandomHex 48)
}
```

The Maps server key (create it first, `infra/gcp/README.md` step 5). **Done, 23 December 2026:** version 1,
checked against the key without showing either. This copies it across, so it is never on screen or in
your PowerShell history:

```powershell
$k = "$(gcloud services api-keys get-key-string maps-server --project community-ride-prod --format='value(keyString)')".Trim()
if ($k -like 'AIza*') { Set-SecretValue google-maps-server-key $k } else { 'Could not read the key; nothing was stored.' }
Remove-Variable k
```

**The BulkSMS token for sign-in codes** (ADR 0016, gaps item 23). Make a token for production at
bulksms.com, **Settings → Developers → API Tokens**, separate from the one on your laptop, so either
can be revoked alone. Type each value at the prompt; `-AsSecureString` keeps it off the screen as
well as out of the history, and `Set-SecretValue` writes it without the newline PowerShell 5.1
would add:

```powershell
function Read-Secret([string]$Prompt) {
  $secure = Read-Host $Prompt -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}
Set-SecretValue bulksms-token-id (Read-Secret "BulkSMS token id")
Set-SecretValue bulksms-token-secret (Read-Secret "BulkSMS token secret")
```

Both services read them (`infra/gcp/secrets.tf`), with `SMS_PROVIDER=bulksms` set by Terraform. If
either secret is missing, sign-in answers 503 "SMS is not configured" rather than pretend a code was
sent. Check the two versions exist without printing them:

```powershell
gcloud secrets versions list bulksms-token-id --format="table(name,state)"
gcloud secrets versions list bulksms-token-secret --format="table(name,state)"
```

Then, at BulkSMS: set a **low-balance alert** (an empty balance looks like an outage: every sign-in
answers 503 and the "Sign-in codes are not being sent" alert fires), and consider BulkSMS's own
**daily quota** on the account as a second ceiling behind `sms_daily_ceiling` (threat model AU-9).
`scripts/sms-smoke.ps1` shows both the balance and the quota.

To change the platform's ceiling, set `sms_daily_ceiling` in `terraform.tfvars` (default 500 codes a
South African day) and apply. To change the token, add a new version the same way; the services read
`latest` when a new revision starts.

**Push through FCM: no key to download** (threat model PU-2). The API signs FCM calls as its own
runtime account, so there is no Firebase secret. Leave `fcm_enabled` off until a development or
EAS build of the apps issues native FCM tokens; Expo carries every push until then. To turn it on:

1. In the Firebase console, **Add project** and choose the existing `community-ride-prod` Google
   Cloud project, so Firebase uses it rather than creating a second one. Check that **Project
   settings → Cloud Messaging** shows the Firebase Cloud Messaging API (V1) enabled.
2. Never press **Generate new private key** under Service accounts. If a key was ever downloaded,
   delete it there and in **IAM & Admin → Service accounts → Keys**.
3. Optional, narrower: check whether the send permission can go in a custom role. If this prints
   `cloudmessaging.messages.create` with `SUPPORTED`, a role holding that one permission can replace
   `roles/firebasecloudmessaging.admin` in `iam.tf`:

   ```powershell
   gcloud iam list-testable-permissions //cloudresourcemanager.googleapis.com/projects/community-ride-prod --filter="name:cloudmessaging.messages.create" --format="value(name,customRolesSupportLevel)"
   ```

4. Set `fcm_enabled = true` in `terraform.tfvars` and run `terraform apply`. That grants the API's
   account the FCM role and sets `FCM_ENABLED=true` on the service. On the first FCM push the API
   logs `Firebase Admin initialised with Application Default Credentials`.

## 7. GitHub: variables, not secrets, and a reviewer

Neither value below is a secret: the provider accepts tokens from this repository's `main` only.

```powershell
$wif = terraform output -raw workload_identity_provider
$sa = terraform output -raw deployer_service_account
gh variable set GCP_PROJECT_ID --body community-ride-prod
gh variable set GCP_REGION --body africa-south1
gh variable set GCP_WORKLOAD_IDENTITY_PROVIDER --body $wif
gh variable set GCP_SERVICE_ACCOUNT --body $sa
```

Create the `production` environment with yourself as required reviewer. In the browser: **Settings →
Environments → New environment → production → Required reviewers**, and under **Deployment branches**
allow `main` only. **This lock works only while the repository is public:** on the Free, Pro and Team
plans GitHub ignores it in a private one. The lock that stays is the "go live" run below.

### Going live takes two runs

1. **Build.** Makes, scans and signs the images. Nothing changes for anyone.

   ```powershell
   gh workflow run deploy.yml --ref main -f action=build
   ```

2. **Go live, the owner only, in the browser:** **Actions → Deploy → Run workflow**, action
   **go live**, type `go live`, and paste the commit from the build's summary (empty means the newest
   on `main`). `scripts/go-live-gate.mjs` refuses anyone but the repository's owner, any branch but
   `main`, and a run without the words. The job then refuses any image not signed by this workflow for
   that very commit. An assistant's session never starts this run.

It is as strong as the reviewer's button and no stronger: whoever holds the owner's GitHub sign-in can
start it, so that account keeps two-factor sign-in on.

Leave `DEPLOY_ENABLED` unset for now: pushes to `main` then skip the deploy with a notice.

## 8. First deploy: push the images, then let Terraform create the services

```powershell
gh workflow run deploy.yml --ref main -f action=build
gh run watch
```

Then the go-live run (step 7). It finds no services yet, and ends with the three images' digests in
the run summary. Copy them into `terraform.tfvars`:

```hcl
api_image     = "africa-south1-docker.pkg.dev/community-ride-prod/community-ride/api@sha256:…"
portal_image  = "africa-south1-docker.pkg.dev/community-ride-prod/community-ride/portal@sha256:…"
migrate_image = "africa-south1-docker.pkg.dev/community-ride-prod/community-ride/migrate@sha256:…"
```

```powershell
terraform plan -out=services.tfplan
terraform apply services.tfplan
```

Run the first migration by hand, then the first prune (it should report zero deletes and write one
`maintenance.prune` audit row), then deploy through the workflow from now on:

```powershell
gcloud run jobs execute community-ride-migrate --region africa-south1 --wait
```

**Check the database identities (ADR 0012), first deploy only.** The job's log must end with
three lines, `… is a member of ride_api`, `… of ride_portal` and `… of ride_prune`:

```powershell
gcloud logging read 'resource.type=cloud_run_job AND resource.labels.job_name=community-ride-migrate AND textPayload:member' --limit 3 --format="value(textPayload)"
```

(No double quotes inside the filter: Windows PowerShell 5.1 strips them, and the command fails.)

Then the API's readiness check must answer `{"status":"ok"}`. It answers that only when the
database does, so it proves IAM sign-in and certificate verification together (the API refuses an
unverified server on Cloud Run). `/api/health` alone proves nothing here: it never touches the
database (threat model IN-11).

```powershell
Invoke-RestMethod "$(terraform output -raw api_url)/api/health/ready"
```

If it says "permission denied" or the job says a user does not exist, stop and read ADR 0012
before changing anything. Then the first prune, which signs in as `ride_prune`'s member:

```powershell
gcloud run jobs execute community-ride-prune --region africa-south1 --wait
```

Then build and go live once more (step 7).

The workflow's summary says "deployed digest equals built digest" for each service: that is PLAN
5.3's check. Keep the run link. **Seen on 23 December 2026:** run 51304539114, both services.

If the plan stops on the nightly timer with "Location 'africa-south1' is not a valid location", set
`scheduler_region = "europe-west1"` in `terraform.tfvars`: Cloud Scheduler is not offered in
Johannesburg (23 December 2026). Only the start signal is there; the job runs in `africa-south1`.

## 8a. The first admin: once, by the owner

A new database has nobody who can sign in to the portal, and nothing in the portal can make an admin
(threat model OC-1). This makes one, with the migration job's image and database account, running
`scripts/first-admin.ts` instead of the migrations. Use your own number and name:

```powershell
gcloud run jobs execute community-ride-migrate --region africa-south1 --args="/repo/node_modules/.bin/tsx,scripts/first-admin.ts" --update-env-vars="FIRST_ADMIN_PHONE=+27XXXXXXXXX,FIRST_ADMIN_NAME=Your Name" --wait
```

`--args` and `--update-env-vars` apply to that one run: the job itself is unchanged, and the next
deploy migrates as before. The log says `[first-admin] done` with the outcome and the masked number:

| Outcome | Meaning |
|---|---|
| `created` | A new admin account |
| `promoted` | The number was a customer's; it is now the admin, and its old sessions are ended |
| `corrected` | The admin made by an earlier run had not signed in yet; their number was changed |
| `unchanged` | That number is already the admin |

It refuses once another admin exists. **If you mistyped the number, run it again at once with the right
one**: that works only until the first sign-in. Each change writes an audit row.

Then sign in at the portal's address (`terraform output -raw portal_url`). The code is a real SMS, so
`SMS_PROVIDER=bulksms` and its two secrets must be in place.

Google keeps the run's settings, the number among them, inside this project. Delete the run when you
have signed in; the name is in the command's output:

```powershell
gcloud run jobs executions delete EXECUTION_NAME --region africa-south1
```

## 8b. An admin who has lost the phone and the recovery codes: the owner

An admin signs in with the SMS code and a code from an authenticator app (ADR 0023). With the old phone,
or one recovery code, a new phone is set up in the portal under **Sign-in security**. Only with neither, run
this, with the last four digits of that admin's number:

```powershell
gcloud run jobs execute community-ride-migrate --region africa-south1 --args="/repo/node_modules/.bin/tsx,scripts/reset-admin-authenticator.ts" --update-env-vars="ADMIN_PHONE_LAST4=XXXX" --wait
```

It removes the app, ends that admin's sessions and writes an audit row; the log says
`[reset-admin-authenticator] done`. **Then sign in at once**: until a new app is set up, the SMS code alone is
enough to do it. It refuses, and changes nothing, unless the digits name exactly one admin.

State: tested against Postgres and run on a laptop; never run on Google Cloud (DOCS ONLY there).

## 9. The poster reader's region: your decision, and POPIA s72

The reader stays **off** until you choose. On 26 November 2026 Google's Gemini locations page
(docs.cloud.google.com/vertex-ai/generative-ai/docs/learn/locations) listed no Gemini model in
`africa-south1`. So every choice sends posters outside South Africa:

| Option | Where posters go | Note |
|---|---|---|
| A European region, e.g. `europe-west4` | That region | Check the model is listed there on the day you choose |
| `global` | Wherever Google routes the call | Google's page says not to use it where data residency is required |

POPIA s72 allows a transfer outside South Africa when, among other grounds, the recipient is bound
by law or contract to protection comparable to POPIA, or the person consents. A poster usually
names a venue and an organiser's phone number. Write the decision down: which region, which s72
ground, and the date, as a line in `docs/adr/0008-poster-reader.md` and in threat model row AI-6.
Then:

```hcl
poster_reader_location = "europe-west4"   # your choice
poster_reader_model    = "gemini-…"       # a model listed for that region
```

```powershell
terraform apply
```

This adds the reader's settings to the portal and a role with one permission
(`aiplatform.endpoints.predict`) for the portal's account only. Accuracy stays "not measured" until
a live run (`npm run eval:live -w @ride/poster-reader`) is recorded.

## 10. Point the apps at each other

```powershell
$api = terraform output -raw api_url
$portal = terraform output -raw portal_url
```

Set `public_events_url = $api` and `cors_allowed_origins = $portal` in `terraform.tfvars`, then
`terraform apply`. Check that the trusted-proxy setting is right (AGENTS.md, Open): send one
request and read the logged `X-Forwarded-For` once.

Set who the public privacy policy names, in `terraform.tfvars`. All four are printed on `/privacy`, so
use only what may be public; until all four are there the page says it is a draft (ADR 0019):

```hcl
privacy_contact = {
  responsible_party   = "..."
  address             = "..."
  information_officer = "..."
  email               = "..."
}
```

The same `terraform apply` gives the API the right to store till slips and prescription photos, which it
did not have before 23 December 2026 (`photos.tf`): run it before the first Errand Agent works.

Since 28 December 2026 it also gives the API the right to store people's profile photos, under `people/` in the
same bucket (applied on 29 December 2026: 3 added, 2 changed). In a new project, run it before the version with migration
`9t_profile_photos` goes live: until then the app answers "We could not save your photo" and nothing else is affected.

## 11. Build on every push to main

Only once a manual deploy has worked:

```powershell
gh variable set DEPLOY_ENABLED --body true
```

Each push to `main` then builds and signs its images. It never goes live by itself: that is always the
owner's own run (step 7). Each build costs Actions minutes, so leave this off in a private repository.

## 12. Audit logs and Security Command Center (5.5, DOCS ONLY)

Admin activity is logged by default. Data-access logs for Secret Manager and Cloud SQL are off by
default; turn them on in **IAM & Admin → Audit Logs** for *Secret Manager API* and *Cloud SQL
Admin API* (Data Read). They bill as Cloud Logging ingestion above 50 GiB a project a month.

Security Command Center is activated at an organisation. A project made from a personal account
has none; whether the free tier can be turned on for this project is to be confirmed in the
console. Write down what you find.

The uptime alert (`monitoring.tf`) emails `alert_email`. PLAN 5.5's check is an alert seen
arriving. To see one on purpose, close the API to the internet for fifteen minutes, then open it
again:

```powershell
gcloud run services update community-ride-api --region africa-south1 --ingress internal
```

```powershell
gcloud run services update community-ride-api --region africa-south1 --ingress all
```

Note the time the email arrived. Add the Google Cloud app on your phone as a second channel.

## 13. Backups and the restore drill (5.6, PLANNED)

Backups run daily with point-in-time recovery (`database.tf`). The drill: restore to a new instance,
time it, and write the time down against a target (suggested: back within 2 hours, losing at most
5 minutes).

```powershell
gcloud sql backups list --instance=community-ride-pg
gcloud sql instances clone community-ride-pg community-ride-pg-drill --point-in-time=2026-12-01T10:00:00Z
gcloud sql instances delete community-ride-pg-drill
```

The clone bills by the hour while it exists: delete it when the drill ends.

---

**After any restore, delete again whoever left since that backup** (ADR 0019): a restored
database does not know them, so take the user ids from the API's logs ("Account … deleted by its
owner", kept 30 days, longer than the backups). `SELECT ride.delete_account('<id>')` erases each.

## Roll back

The workflow rolls back by itself if the live smoke test fails after traffic moves. By hand:

```powershell
gcloud run revisions list --service community-ride-api --region africa-south1
gcloud run services update-traffic community-ride-api --region africa-south1 --to-revisions REVISION_NAME=100
```

Same for `community-ride-portal`. Moving traffic is instant and does not rebuild anything.

**A migration is not undone by a roll-back.** The old revision runs against the new schema, so
every migration must be safe for the code already running: add columns and tables first, remove
them only in a later release once nothing reads them. A migration that cannot be made that way
needs a written plan before it is merged.

## Tearing down

```powershell
terraform destroy
```

Cloud SQL has deletion protection in both Terraform and the API, and the BigQuery tables have
`deletion_protection = true`, so trip history and the ledger survive a destroy until removed on
purpose.
