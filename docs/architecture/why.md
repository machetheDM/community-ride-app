# Why each target component is there

Written 6 December 2026. Every row is a component of [target-state.md](target-state.md), with the
same tier.

## Read this first

1. **Nothing was deployed when this was written** (it is since 23 December 2026). A reason given here is a design argument, not a lesson from running
   it. Costs are estimates from Google's pricing pages, read on 26 November 2026
   (`docs/deploy.md`), never a bill.
2. **The one-platform rule costs something.** GCP is this project's assigned cloud (ADR 0007).
   Where a simpler tool outside GCP would do, the row says so and says the rule decided it.
3. **Practice is for learning.** A Practice row is built once, its evidence kept, and anything that
   bills switched off. It is never what the client needed. The poster reader and the post drafter
   are Practice until the 4.2 baseline shows they save an admin time.
4. **The scale is small:** one district, a few thousand trips a month. Most "enterprise" answers
   are rejected for that reason, and the row says so.

## Edge and compute

| Component | Why it is there | Simpler alternative, and verdict | Failure it prevents | Cost |
|---|---|---|---|---|
| Cloud Run for the API and the portal (Core) | Runs the two Next.js servers from images, scales to zero, no machine to patch | One small VM with Docker Compose: **rejected**, a VM bills idle and needs patching by one person; Cloud Run's free tier covers the pilot | An unpatched server; paying for idle hours | $0 in the free tier |
| A Cloud Run job for migrations (Core, CONFIGURED) | The database has no public address and GitHub's runners are on the internet | Migrate from CI through a public IP: **rejected**, it would undo ADR 0009 | A migration path that requires opening the database | none |
| Custom domain for the public pages (Core) | Facebook posts link to the event pages; a `run.app` address looks like phishing and changes if the service is renamed | Keep the `run.app` address: **accepted for the first test only** | Lost trust; broken links in old posts | none to low |
| Global load balancer and Cloud Armor (Scale) | A web firewall and a fixed address | **Rejected at this scale**: a forwarding rule alone bills by the hour (estimate, about $18 a month; not read from the pricing page for this file), more than the database | Volumetric and common web attacks | medium |
| Supabase replaced by Cloud SQL (Core, ADR 0009) | One platform; private IP; backups in the same project | Keep Supabase: **simpler and free at first; rejected by the one-platform rule and by the wish for a database with no public endpoint** (ADR 0009 weighs both) | A database reachable from the internet | $10 to $16 a month |

## Data

| Component | Why it is there | Simpler alternative, and verdict | Failure it prevents | Cost |
|---|---|---|---|---|
| Cloud SQL, private IP only (Core, CONFIGURED) | The record of trips, fees and identities, reachable only from the workloads | Public IP with authorised networks: **rejected** (ADR 0009) | A password guessed from anywhere | in the line above |
| Point-in-time recovery and 14 daily backups (Core, CONFIGURED) | A bad migration or a delete is undone to the minute | Daily backups only: **rejected**, a day of lost fees and trips is too much | Losing a day's records | included |
| Monthly export to another region (Core) | Survives the loss of the instance, the region or the project | Trust automated backups alone: **rejected**, they die with the instance's project | Losing everything to one deletion | under $0.10 |
| One database role per workload (Core) | A portal compromise cannot write the ledger or alter tables | One user (today): **rejected** (threat model IN-4) | A full-database compromise from the weakest app | none |
| Server certificate verification (Core) | Encryption plus proof of who answers | Encryption only (today): **accepted until the first deploy**, then rejected | A machine in the path reading traffic | none |
| BigQuery analytics (Practice, CONFIGURED) | Partitioned, pseudonymised trip and order events for dashboards | Query Postgres directly: **simpler and enough at this scale; accepted for the client**. BigQuery is kept as Practice: it is written, costs nothing at this volume, and is a skill the author is building | Dashboard queries loading the operational database | $0 in the free tier |
| Field encryption in the application (Core, WIRED) | ID numbers and notes stay unreadable to anyone with only a database copy | Rely on disk encryption: **rejected**, it does not protect against a leaked backup or a broad database user | A leaked dump exposing ID numbers | none |
| Customer-managed keys (Scale) | Control over Google's encryption keys | **Rejected at this scale**, as the Checkov skips in `infra/gcp` record | A threat (Google staff) not in this threat model | low, plus work |

## Identity, secrets and keys

| Component | Why it is there | Simpler alternative, and verdict | Failure it prevents | Cost |
|---|---|---|---|---|
| Workload Identity Federation from `main` only (Core, CONFIGURED) | CI deploys without a stored key; a branch or a fork cannot | A JSON key in GitHub secrets: **rejected**, the repository is public and keys do not expire | A leaked deploy key | none |
| A service account per workload, per-resource grants (Core, CONFIGURED) | A compromised service reaches only its own secrets and data | One account for all: **rejected** | One bug exposing every secret | none |
| Secret Manager, values added out of band (Core, CONFIGURED) | Secrets never enter Terraform state | Terraform variables: **rejected**, state holds them in plain text | Secrets leaking through state | about $0.30 a month |
| FCM from the runtime identity (Core) | Removes the last downloaded key (PU-2) | Keep the key: **rejected** | A copied key that never expires | none |
| Break-glass account (Core) | The business survives the owner losing a phone or account | One account: **rejected**, a lost account is a lost project | Being locked out of production | none |
| Sign-in codes by SMS (Core) | Without it nobody can sign in to a deployment (`packages/db/src/otp.ts:103-110`) | Two routes, decided in an ADR: Identity Platform phone sign-in keeps to GCP but replaces the project's own code sending; a South African SMS gateway keeps the code as it is and becomes a second outside service beside Meta. **Not decided**: it needs the price per SMS to South Africa from each, and the owner's account | No sign-ins at all | not estimated |
| Expo's push service (development) | Push works in Expo Go today | Replace with FCM only: **worth doing at the first store build**, when the apps leave Expo Go; until then it is only there for development. The one-platform rule alone would not justify the work earlier | Notifications depending on a third party's relay | none |

## Detection, response and recovery

| Component | Why it is there | Simpler alternative, and verdict | Failure it prevents | Cost |
|---|---|---|---|---|
| Data-access audit logs on Secret Manager and Cloud SQL (Core) | Who read a secret, who connected | Admin activity only (the default): **rejected** for these two services | A secret read with no record | $0 under 50 GiB |
| Uptime check and alert to email and phone (Core, CONFIGURED for email) | A person learns the API is down before customers call | Wait for complaints: **rejected** | Silent outage | $0 |
| Log-based alerts: 5xx rate, refresh-token reuse, break-glass sign-in (Core) | The three events worth waking for | Read logs weekly: **rejected** for these three | A stolen token or account used unnoticed | $0 now |
| Budget alert, created before anything billable (Core, CONFIGURED) | A leaked Maps key or a loop shows as spend | Read the bill monthly: **rejected** | A month of runaway cost | none |
| Restore drill each quarter (Core) | Proves the RTO and RPO are real | Trust the backups: **rejected** | Learning the restore during the emergency | a few cents per drill |
| Written incident runbooks (Core) | One person decides fast and keeps evidence | Decide on the day: **rejected** | A hasty fix that destroys evidence | none |
| Locked log bucket, 1 year (Practice) | Logs an admin cannot shorten | `_Required` bucket's 400 days for admin activity: **accepted for the client** | Evidence deleted by an attacker with owner rights | low |
| Security Command Center (Practice) | Misconfiguration findings across the project | Checkov in CI (WIRED): **accepted for the client**; SCC needs an organisation | Drift from the reviewed Terraform | free tier, needs an organisation |
| Rate limits in Postgres (Core) | Limits hold across Cloud Run instances, and Maps spend per user is capped | In-memory (today): **rejected** once more than one instance runs; Memorystore: **rejected at this scale** (Scale) | One account running up the Maps bill (RD-13) | none |

## Models and language models

| Component | Why it is there | Simpler alternative, and verdict | Failure it prevents | Cost |
|---|---|---|---|---|
| Poster reader and post drafter on Vertex AI (Practice, CONFIGURED, off) | Saves an admin typing an event and writing a post; a person approves every field and post | An admin types it (today, always available): **accepted until the 4.2 baseline says otherwise** | — | not measured; capped at $1 a day (T4) |
| Fixed schema, checker, person applies (Practice, WIRED in code) | A poster that carries instructions cannot publish, price or post | Trust the prompt: **rejected**, the model can be talked out of it | A planted instruction or link on a public page | none |
| Red-team and local-language evaluation in CI (Practice, WIRED) | A prompt or checker change cannot quietly weaken a defence | Test by hand: **rejected** | A regression nobody measured | none |
| Written switch-off criteria (Practice, written) | The decision to stop is made before anyone is attached to it | Judgement on the day: **rejected** (ADR 0008, 6 December addendum) | Running a model that is wrong, costly or illegal to run | none |
| ETA and seat models (Scale - waits for data) | Better times and fewer empty seats | Google's ETA and last event's bookings: **accepted until the data exists** | — | none until trained |

## Delivery

| Component | Why it is there | Simpler alternative, and verdict | Failure it prevents | Cost |
|---|---|---|---|---|
| Deploy by digest with a candidate revision and roll-back (Core, CONFIGURED) | What runs is what was built and smoke-tested; a failure moves traffic back | `gcloud run deploy --source`: **rejected** | An untested or unknown image serving | none |
| SBOM and keyless signature, verified before deploy (Core, CONFIGURED) | Proof of what is in each image and who built it | No SBOM: **rejected** | An image built elsewhere being deployed | none |
| SBOM vulnerability scan in the deploy (Core) | A fixable critical stops the release | Rely on the npm audit gate: **rejected**, it does not see the base image's packages | A known hole in the Node or Alpine layer shipping | none |
| A person approves each deploy (Core, CONFIGURED) | One person, one deliberate step | Deploy on every merge: **rejected** until the first manual deploys work (`docs/deploy.md` step 11) | A bad merge reaching users at night | none |
| Binary Authorization (Practice) | Cloud Run itself refuses unsigned images | The workflow's own `cosign verify` (CONFIGURED): **accepted for the client** | A deploy that bypasses the workflow | none |
| Terraform plan on pull requests (Practice) | The reviewer sees the infrastructure change | The owner runs plan by hand: **accepted at one person** | An unseen infrastructure change | none |
