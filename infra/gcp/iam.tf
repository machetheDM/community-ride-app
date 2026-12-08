/**
 * Identity and access.
 *
 * Two principles:
 *
 * 1. **No service-account keys, anywhere.** A downloadable JSON key is a
 *    long-lived credential that can be copied out of CI, committed by accident,
 *    or kept by anyone who ever had access, and it does not expire. GitHub Actions
 *    authenticates through Workload Identity Federation instead, exchanging a
 *    short-lived OIDC token from GitHub for a short-lived GCP token. Nothing
 *    persistent is ever issued. Cloud Run uses its attached service account.
 *
 *    Firebase Cloud Messaging was the one exception until December 2026: it was
 *    initialised from a downloaded key held in Secret Manager. It now signs with
 *    Application Default Credentials, which on Cloud Run are the API's own
 *    account (the grant below, threat model PU-2), and that secret is gone.
 *
 * 2. **Roles are granted per-resource, not per-project.** The API can write to one
 *    BigQuery dataset and read its five named secrets — not `roles/bigquery.admin`
 *    and not `roles/secretmanager.admin`. A compromised runtime should reach the
 *    minimum that keeps it working.
 */

# ─── Runtime service accounts ─────────────────────────────────

resource "google_service_account" "api" {
  account_id   = "community-ride-api"
  display_name = "Community Ride API (Cloud Run runtime)"
  description  = "Writes analytics events, reads runtime secrets. No key is ever issued for this account."
}

resource "google_service_account" "portal" {
  account_id   = "community-ride-portal"
  display_name = "Community Ride merchant portal (Cloud Run runtime)"
  description  = "Reads analytics for the dashboard. Read-only on BigQuery by design."
}

resource "google_service_account" "migrator" {
  account_id   = "community-ride-migrator"
  display_name = "Community Ride migration job (Cloud Run job runtime)"
  description  = "Runs prisma migrate deploy against the private database. Reads one secret. No key is ever issued for this account."
}

resource "google_service_account" "pruner" {
  account_id   = "community-ride-pruner"
  display_name = "Community Ride pruning job (Cloud Run job runtime)"
  description  = "Deletes expired sign-in codes and refresh tokens each night (prune.tf). Reads one secret. No key is ever issued for this account."
}

resource "google_service_account" "deployer" {
  account_id   = "community-ride-deployer"
  display_name = "GitHub Actions deployer"
  description  = "Impersonated via Workload Identity Federation. Never has a downloadable key."
}

# ─── BigQuery access ──────────────────────────────────────────

# The API writes events. dataEditor on the dataset, not the project.
resource "google_bigquery_dataset_iam_member" "api_writer" {
  dataset_id = google_bigquery_dataset.analytics.dataset_id
  role       = "roles/bigquery.dataEditor"
  member     = "serviceAccount:${google_service_account.api.email}"
}

# The portal only reads. It renders a dashboard; it has no reason to be able to
# modify or delete trip history.
resource "google_bigquery_dataset_iam_member" "portal_viewer" {
  dataset_id = google_bigquery_dataset.analytics.dataset_id
  role       = "roles/bigquery.dataViewer"
  member     = "serviceAccount:${google_service_account.portal.email}"
}

/**
 * Running a query is a project-level permission, separate from data access.
 *
 * `jobUser` allows starting a query and nothing else — it does not grant sight of
 * any data on its own. Combined with the dataset-scoped roles above, each account
 * can query exactly the one dataset it was granted and no other.
 */
resource "google_project_iam_member" "api_job_user" {
  project = var.project_id
  role    = "roles/bigquery.jobUser"
  member  = "serviceAccount:${google_service_account.api.email}"
}

resource "google_project_iam_member" "portal_job_user" {
  project = var.project_id
  role    = "roles/bigquery.jobUser"
  member  = "serviceAccount:${google_service_account.portal.email}"
}

# ─── Workload Identity Federation for GitHub Actions ──────────

resource "google_iam_workload_identity_pool" "github" {
  workload_identity_pool_id = "github-actions"
  display_name              = "GitHub Actions"
  description               = "Short-lived credentials for CI. Replaces service-account key files."

  depends_on = [google_project_service.required]
}

resource "google_iam_workload_identity_pool_provider" "github" {
  # checkov:skip=CKV_GCP_125:The check accepts only an equality on the `sub` claim. This pool checks the repository by name and by GitHub's numeric repository and owner ids (names can be re-registered; ids cannot), and the only binding requires this repository's main branch (repository_ref below). Pinning `sub` here would also block the read-only plan on pull requests planned for Phase 5.
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github-oidc"
  display_name                       = "GitHub OIDC"

  attribute_mapping = {
    "google.subject"       = "assertion.sub"
    "attribute.repository" = "assertion.repository"
    "attribute.ref"        = "assertion.ref"
    # Repository id and ref in one value, so a single binding can require both.
    "attribute.repository_ref" = "assertion.repository_id + ':' + assertion.ref"
  }

  /**
   * Restricts the pool to this repository.
   *
   * Without this condition, ANY GitHub Actions workflow in ANY repository on
   * github.com could present a valid token from this issuer. The provider would
   * accept it, and the binding below would decide the rest. This is the single
   * most important line in the file.
   *
   * Checked by numeric id as well as by name (November 2026). A name is reusable:
   * rename or delete the repository and someone else can register the old name and
   * mint tokens that carry it. The ids cannot be taken over.
   */
  attribute_condition = join(" && ", [
    "assertion.repository == '${var.github_repository}'",
    "assertion.repository_id == '${var.github_repository_id}'",
    "assertion.repository_owner_id == '${var.github_repository_owner_id}'",
  ])

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

/**
 * Which workflows may impersonate the deployer: this repository's main branch only.
 *
 * A pull request runs with ref `refs/pull/N/merge` and a feature branch with its
 * own `refs/heads/...`, so neither can deploy. Until November 2026 the comment here
 * said this while the binding named the repository alone, so any branch could have
 * impersonated a deployer that holds `run.admin` (found by the threat model, row
 * IN-2). The combined attribute keeps the branch rule even if the pool's condition
 * is ever widened to admit a second repository.
 */
resource "google_service_account_iam_member" "github_impersonation" {
  service_account_id = google_service_account.deployer.name
  role               = "roles/iam.workloadIdentityUser"
  member = join("", [
    "principalSet://iam.googleapis.com/",
    google_iam_workload_identity_pool.github.name,
    "/attribute.repository_ref/${var.github_repository_id}:refs/heads/main",
  ])
}

# ─── Deployer permissions ─────────────────────────────────────

# Push images. writer, not admin — CI publishes versions, it does not manage
# repositories or delete them.
resource "google_artifact_registry_repository_iam_member" "deployer_writer" {
  location   = google_artifact_registry_repository.containers.location
  repository = google_artifact_registry_repository.containers.name
  role       = "roles/artifactregistry.writer"
  member     = "serviceAccount:${google_service_account.deployer.email}"
}

/**
 * Deploy revisions, move traffic, update and run the migration job.
 *
 * `run.developer`, not `run.admin` (changed in Phase 5): the difference is IAM
 * policy on Cloud Run resources. Who may invoke a service is set here, in
 * Terraform (cloudrun.tf), so CI has no reason to change it, and a compromised
 * workflow cannot make a private service public or hand itself `run.invoker`.
 */
resource "google_project_iam_member" "deployer_run_developer" {
  project = var.project_id
  role    = "roles/run.developer"
  member  = "serviceAccount:${google_service_account.deployer.email}"
}

/**
 * Required so the deployer can assign the runtime service accounts to a revision.
 *
 * Granted on the specific accounts rather than project-wide: `iam.serviceAccountUser`
 * at project scope would let the deployer run workloads as *any* service account in
 * the project, which is a privilege-escalation path out of CI.
 */
resource "google_service_account_iam_member" "deployer_uses_api_sa" {
  service_account_id = google_service_account.api.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deployer.email}"
}

resource "google_service_account_iam_member" "deployer_uses_portal_sa" {
  service_account_id = google_service_account.portal.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deployer.email}"
}

resource "google_service_account_iam_member" "deployer_uses_migrator_sa" {
  service_account_id = google_service_account.migrator.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deployer.email}"
}

# The workflow points the pruning job at each new image (deploy.yml).
resource "google_service_account_iam_member" "deployer_uses_pruner_sa" {
  service_account_id = google_service_account.pruner.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deployer.email}"
}

# ─── Push: FCM without a key (threat model PU-2) ──────────────

/**
 * The API sends FCM messages as itself.
 *
 * Firebase Admin builds its credential from Application Default Credentials
 * (packages/push-service): on Cloud Run, an hour-long token for this account
 * from the metadata server, never written to disk or to Secret Manager.
 *
 * Sending (`projects.messages.send`) needs `cloudmessaging.messages.create`.
 * Google's IAM reference (read 4 December 2026) lists it in two predefined
 * roles with the same permissions: `firebasecloudmessaging.admin` and
 * `cloudmessaging.editor`, each also allowing topic subscriptions and reading
 * delivery data. A custom role holding only the send permission would be
 * narrower; whether that permission may go in a custom role was not confirmed,
 * so the predefined role stands until `gcloud iam list-testable-permissions`
 * says it can (docs/deploy.md step 6). Only on the API's account; the portal
 * sends nothing through FCM directly in production yet, and the switch is off
 * until Firebase is added to the project.
 */
resource "google_project_iam_member" "api_fcm_sender" {
  count = var.fcm_enabled ? 1 : 0

  project = var.project_id
  role    = "roles/firebasecloudmessaging.admin"
  member  = "serviceAccount:${google_service_account.api.email}"
}

# ─── Tracing ──────────────────────────────────────────────────

/**
 * The two web workloads write spans to Cloud Trace over OTLP (packages/telemetry).
 *
 * The roles Google's guide lists for the Telemetry API endpoint ("Migrate from
 * the Trace exporter to the OTLP endpoint", updated 23 November 2026):
 * `telemetry.tracesWriter` writes spans and cannot read or delete them;
 * `serviceusage.serviceUsageConsumer` lets the call be counted against this
 * project. Neither has a scope narrower than the project.
 */
resource "google_project_iam_member" "trace_writer" {
  for_each = {
    api    = google_service_account.api.email
    portal = google_service_account.portal.email
  }
  project = var.project_id
  role    = "roles/telemetry.tracesWriter"
  member  = "serviceAccount:${each.value}"
}

resource "google_project_iam_member" "trace_usage" {
  for_each = {
    api    = google_service_account.api.email
    portal = google_service_account.portal.email
  }
  project = var.project_id
  role    = "roles/serviceusage.serviceUsageConsumer"
  member  = "serviceAccount:${each.value}"
}

# ─── Vertex AI, for the poster reader ─────────────────────────

/**
 * One permission: call a model.
 *
 * The predefined `roles/aiplatform.user` also creates endpoints, datasets,
 * training jobs and notebooks, any of which bills. The poster reader only sends
 * `generateContent` to a Google publisher model, which needs
 * `aiplatform.endpoints.predict` and nothing more. Publisher models are not
 * resources IAM can be granted on, so the grant is on the project, and only to
 * the portal (the API never reads a poster). Created only when the reader is
 * configured.
 */
resource "google_project_iam_custom_role" "model_caller" {
  count = local.poster_reader_on ? 1 : 0

  role_id     = "communityRideModelCaller"
  title       = "Community Ride model caller"
  description = "Call a Vertex AI model and nothing else. For the poster reader (ADR 0008)."
  permissions = ["aiplatform.endpoints.predict"]
}

resource "google_project_iam_member" "portal_model_caller" {
  count = local.poster_reader_on ? 1 : 0

  project = var.project_id
  role    = google_project_iam_custom_role.model_caller[0].id
  member  = "serviceAccount:${google_service_account.portal.email}"
}

# ─── Signing in to the database ───────────────────────────────

/**
 * The API, the portal and the nightly prune sign in to Cloud SQL as themselves
 * (ADR 0012).
 *
 * `cloudsql.instanceUser` holds `cloudsql.instances.login` (and `get`): it lets
 * the account present a token as its database password and nothing more. What
 * the account may then do inside Postgres is decided by its group role's grants
 * (migration 8_db_roles), not here. Project-wide because there is one instance;
 * an IAM condition naming it was left out, since its exact form could not be
 * tested without a project. The migration job is not here: it signs in as the
 * schema owner with a password (database-migrate-url).
 */
resource "google_project_iam_member" "db_login" {
  for_each = var.cloud_sql_enabled ? {
    api    = google_service_account.api.email
    portal = google_service_account.portal.email
    prune  = google_service_account.pruner.email
  } : {}

  project = var.project_id
  role    = "roles/cloudsql.instanceUser"
  member  = "serviceAccount:${each.value}"
}
