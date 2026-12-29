# Product photos (backlog R3; threat model UP-1 to UP-5). The bucket exists
# since 22 December 2026 and is empty: nothing has written to it.
#
# A private bucket. Nobody outside the project reads it: public access prevention is
# enforced, and no member such as allUsers is ever granted. Customers get approved photos
# through the API (/api/product-photos/[id]), which checks each photo's state on every
# request; the portal reads pending ones for the store that owns them and for admins.
# Both sign in to Cloud Storage as their own service accounts (no key).

resource "google_storage_bucket" "product_photos" {
  #checkov:skip=CKV_GCP_62:Access is through two service accounts only; Cloud Audit Logs record their Data Access, and every upload, approval and removal is an AuditLog row in the database.
  #checkov:skip=CKV_GCP_78:No versioning on purpose: a removed or rejected photo may show a person (POPIA), and an old version would keep it.
  name     = "${var.project_id}-product-photos"
  location = var.region

  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"

  # A deleted photo is gone at once, not kept for the default seven days.
  soft_delete_policy {
    retention_duration_seconds = 0
  }

  depends_on = [google_project_service.required]
}

# The API reads approved product photos, never writes or deletes one.
resource "google_storage_bucket_iam_member" "api_reads_photos" {
  bucket = google_storage_bucket.product_photos.name
  role   = "roles/storage.objectViewer"
  member = "serviceAccount:${google_service_account.api.email}"
}

# Till slips and prescription photos come in through the API (storeErrandPhoto in
# apps/api/src/lib/errands.ts), which also deletes them when an order is cancelled or an
# account is deleted (ADR 0019). Only under errands/: a product photo stays out of its reach.
resource "google_storage_bucket_iam_member" "api_manages_errand_photos" {
  bucket = google_storage_bucket.product_photos.name
  role   = "roles/storage.objectUser"
  member = "serviceAccount:${google_service_account.api.email}"

  condition {
    title      = "errand-photos-only"
    expression = "resource.name.startsWith(\"projects/_/buckets/${google_storage_bucket.product_photos.name}/objects/errands/\")"
  }
}

# A person's own profile photo, which the API stores, replaces and deletes. Only under people/.
resource "google_storage_bucket_iam_member" "api_manages_profile_photos" {
  bucket = google_storage_bucket.product_photos.name
  role   = "roles/storage.objectUser"
  member = "serviceAccount:${google_service_account.api.email}"

  condition {
    title      = "profile-photos-only"
    expression = "resource.name.startsWith(\"projects/_/buckets/${google_storage_bucket.product_photos.name}/objects/people/\")"
  }
}

# The portal writes uploads, reads them for review, and deletes removed and rejected ones.
resource "google_storage_bucket_iam_member" "portal_manages_photos" {
  bucket = google_storage_bucket.product_photos.name
  role   = "roles/storage.objectUser"
  member = "serviceAccount:${google_service_account.portal.email}"
}
