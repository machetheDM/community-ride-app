/**
 * Secret containers — values are NOT managed here.
 *
 * Terraform creates the secret and grants access to it. It never receives the
 * value, because anything passed through a Terraform variable is written to the
 * state file in plaintext. State lives in a bucket, gets copied to laptops, ends
 * up in CI caches — it is a much softer target than Secret Manager, and putting a
 * secret in it while calling the result "managed secrets" is worse than not
 * bothering.
 *
 * `lifecycle.ignore_changes` on nothing here: there is no version resource to
 * drift. Add versions out of band, before the first Cloud Run deploy:
 *
 *   printf '%s' "$KEY" | gcloud secrets versions add google-maps-server-key --data-file=-
 *   printf '%s' "$SALT" | gcloud secrets versions add analytics-hash-salt --data-file=-
 *
 * There is no Firebase key: FCM is sent as the API's own runtime account
 * (iam.tf, threat model PU-2).
 *
 * `printf` rather than `echo`: echo appends a newline, which becomes part of the
 * secret and produces authentication failures that look nothing like a trailing
 * whitespace problem.
 */

locals {
  secret_ids = [
    "google-maps-server-key",
    "analytics-hash-salt",
    "database-url",
    "jwt-secret",
    # Phase 1 (November 2026). Each fails closed in production when missing.
    "portal-session-secret",
    "otp-hash-key",
    "field-encryption-key",
    "blind-index-key",
    # ADR 0010: keys the stored hash of each mobile refresh token.
    "refresh-token-hash-key",
    # Phase 5 (ADR 0009). The migration job's connection string, readable by that
    # job alone. The same user as database-url until the apps get a smaller role
    # (threat model IN-4); then only this secret's value changes.
    "database-migrate-url",
    # The pruning job's connection string (prune.tf), readable by that job alone.
    # The same user as database-url until the database roles land (IN-4); that
    # job needs DELETE on three tables and INSERT on the audit log, nothing else.
    "database-prune-url",
  ]

  # One list per workload, so no secret is readable by a service that has no use
  # for it (PRACTICES SEC-3). The portal's session key is the portal's alone.
  api_secret_ids = [
    "google-maps-server-key",
    "analytics-hash-salt",
    "database-url",
    "jwt-secret",
    "otp-hash-key",
    "field-encryption-key",
    "blind-index-key",
    "refresh-token-hash-key",
  ]
  # The portal signs merchants in (the shared OTP table, so the shared OTP key)
  # and keeps its own session. It verifies no mobile token, so it no longer reads
  # jwt-secret, and it shows only the last four digits of an ID number, so it
  # reads neither ID-number key.
  portal_secret_ids = [
    "database-url",
    "portal-session-secret",
    "otp-hash-key",
  ]
  # The migration job reads its own connection string and nothing else.
  migrator_secret_ids = [
    "database-migrate-url",
  ]
  # The pruning job likewise.
  pruner_secret_ids = [
    "database-prune-url",
  ]
}

resource "google_secret_manager_secret" "runtime" {
  for_each  = toset(local.secret_ids)
  secret_id = each.value

  replication {
    auto {}
  }

  labels = {
    component = "runtime-config"
  }

  depends_on = [
    google_project_service.required,
    google_billing_budget.monthly,
  ]
}

/**
 * The API reads the secrets on its own list.
 *
 * `secretAccessor` grants reading the value and nothing else — not listing
 * secrets, not adding versions, not deleting. Granted per secret, from an explicit
 * list: until November 2026 this granted every secret in `runtime`, so adding the
 * portal's session key would silently have handed it to the API as well.
 */
resource "google_secret_manager_secret_iam_member" "api_access" {
  for_each  = toset(local.api_secret_ids)
  secret_id = google_secret_manager_secret.runtime[each.value].id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.api.email}"
}

/**
 * The portal reads only what it actually needs.
 *
 * It renders a dashboard from BigQuery and authenticates merchants. It has no use
 * for the Maps server key or the analytics salt — and
 * the salt in particular is what makes the pseudonymised ids in BigQuery
 * non-reversible, so the service that can *read* those ids is deliberately not
 * given the means to correlate them back.
 */
resource "google_secret_manager_secret_iam_member" "portal_access" {
  for_each  = toset(local.portal_secret_ids)
  secret_id = google_secret_manager_secret.runtime[each.value].id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.portal.email}"
}

# The migration job (cloudrun.tf) reads only the schema owner's connection string.
resource "google_secret_manager_secret_iam_member" "migrator_access" {
  for_each  = toset(local.migrator_secret_ids)
  secret_id = google_secret_manager_secret.runtime[each.value].id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.migrator.email}"
}

# The pruning job (prune.tf) reads only its own connection string.
resource "google_secret_manager_secret_iam_member" "pruner_access" {
  for_each  = toset(local.pruner_secret_ids)
  secret_id = google_secret_manager_secret.runtime[each.value].id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.pruner.email}"
}
