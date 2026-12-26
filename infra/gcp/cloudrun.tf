/**
 * Artifact Registry, the two Cloud Run services and the migration job.
 *
 * Cloud Run is the scaling story for this platform: pay per request, scale to zero
 * when idle, scale up automatically as ride volume grows across new townships.
 * During the growth phase `min_instances = 0` means an idle service costs nothing
 * — the trade-off being a cold start on the first request after a quiet period.
 * See docs/cloud-run-deployment.md for when to change that and why.
 *
 * Each workload is created only once its image variable is set: Cloud Run cannot
 * create a service without an image, and the first images are pushed by the
 * deploy workflow after the first apply (docs/deploy.md). After that the workflow
 * deploys new revisions by digest, so Terraform ignores the image and the traffic
 * split it sets.
 */

resource "google_artifact_registry_repository" "containers" {
  # checkov:skip=CKV_GCP_84:Google-managed encryption at rest is used. Customer-managed keys add a Cloud KMS key to run, rotate and pay for, and protect against a threat (Google staff reading the data) that is not in this project's threat model at one-district scale. Revisit if a client or regulator requires it (Scale tier).
  location      = var.region
  repository_id = "community-ride"
  description   = "Container images for the API, the merchant portal and the migration job"
  format        = "DOCKER"

  # Untagged images accumulate on every rebuild and are billed as storage
  # indefinitely. Nothing depends on an untagged layer after a week.
  cleanup_policies {
    id     = "delete-untagged"
    action = "DELETE"
    condition {
      tag_state  = "UNTAGGED"
      older_than = "604800s" # 7 days
    }
  }

  # The last ten builds of each image stay, so a roll-back to any recent
  # revision finds its digest still there.
  cleanup_policies {
    id     = "keep-recent-tagged"
    action = "KEEP"
    most_recent_versions {
      keep_count = 10
    }
  }

  depends_on = [
    google_project_service.required,
    google_billing_budget.monthly,
  ]
}

locals {
  # Settings both web workloads read. Secrets are not here: they are mounted by
  # reference below, per workload.
  common_env = {
    NODE_ENV             = "production"
    GOOGLE_CLOUD_PROJECT = var.project_id
    BIGQUERY_DATASET     = google_bigquery_dataset.analytics.dataset_id
    BIGQUERY_LOCATION    = var.bigquery_location
    # Cloud Run's front end appends the caller's address to X-Forwarded-For, so
    # the trustworthy entry is the last one (apps/api/src/lib/client-ip.ts). Set
    # to 2 if an external load balancer is ever put in front.
    TRUST_PROXY_HOPS = "1"
    # Spans go to Cloud Trace only when this is "true" (packages/telemetry).
    CLOUD_TRACE_ENABLED      = var.cloud_trace_enabled ? "true" : "false"
    CLOUD_TRACE_SAMPLE_RATIO = tostring(var.cloud_trace_sample_ratio)
    # Product photos live in the private bucket (photos.tf); the local-disk store refuses
    # to run in production (packages/db/src/photo-store.ts).
    PHOTO_STORE  = "gcs"
    PHOTO_BUCKET = google_storage_bucket.product_photos.name
    # Sign-in codes go out through BulkSMS (ADR 0016), with the token mounted below.
    # Either secret missing, and sign-in answers 503 rather than claim a code was sent.
    SMS_PROVIDER = "bulksms"
  }

  # Optional settings, left out entirely when empty so the app's own default
  # (and its refusal to guess) applies.
  public_events_env = var.public_events_url != "" ? { PUBLIC_EVENTS_URL = var.public_events_url } : {}

  api_env = merge(
    local.common_env,
    local.public_events_env,
    var.cors_allowed_origins != "" ? { CORS_ALLOWED_ORIGINS = var.cors_allowed_origins } : {},
    # Database user, address and server CA, none of them secret (database.tf).
    local.api_db_env,
    # FCM signs with the service's own account (threat model PU-2): no key, only
    # the switch. The Firebase project is this project (GOOGLE_CLOUD_PROJECT).
    { FCM_ENABLED = var.fcm_enabled ? "true" : "false" },
    # Threat model AU-9: codes the whole platform may send in a South African day.
    # The portal is counted but never refused, so it does not read this.
    { SMS_DAILY_CEILING = tostring(var.sms_daily_ceiling) },
    # The privacy policy's responsible party (ADR 0019), left out when empty.
    { for name, value in {
      PRIVACY_RESPONSIBLE_PARTY   = var.privacy_contact.responsible_party
      PRIVACY_ADDRESS             = var.privacy_contact.address
      PRIVACY_INFORMATION_OFFICER = var.privacy_contact.information_officer
      PRIVACY_EMAIL               = var.privacy_contact.email
    } : name => value if value != "" },
    # Threat model RD-13: one account's share of the project's daily Maps limits.
    {
      MAPS_CALLS_PER_DAY          = tostring(var.maps_account_daily_limits.calls)
      MAPS_SUGGESTIONS_PER_DAY    = tostring(var.maps_account_daily_limits.suggestions)
      MAPS_PLACES_PER_DAY         = tostring(var.maps_account_daily_limits.places)
      MAPS_ARRIVAL_CHECKS_PER_DAY = tostring(var.maps_account_daily_limits.arrival_checks)
    },
  )

  # The poster reader stays off unless a location and a model are both chosen
  # (packages/poster-reader/src/config.ts refuses to guess either). The region
  # is an open decision: ADR 0009 and docs/deploy.md step 9.
  poster_reader_on = var.poster_reader_location != "" && var.poster_reader_model != ""
  vertex_env = local.poster_reader_on ? {
    POSTER_READER_GCP_PROJECT = var.project_id
    POSTER_READER_LOCATION    = var.poster_reader_location
    POSTER_READER_MODEL       = var.poster_reader_model
  } : {}
  poster_reader_env = local.poster_reader_on ? merge(local.vertex_env, { POSTER_READER_ENABLED = "true" }) : {}

  # The Facebook post drafter has its own switch (ADR 0008), off by default, and
  # uses the reader's project, region and model; variables.tf refuses it without
  # them. Set here so a value switched on by hand is not lost on the next apply.
  post_draft_env = var.post_draft_enabled ? merge(local.vertex_env, { POST_DRAFT_ENABLED = "true" }) : {}

  portal_env = merge(local.common_env, local.public_events_env, local.poster_reader_env, local.post_draft_env, local.portal_db_env)

  # Environment variable name to Secret Manager secret, per workload. Each list
  # matches the grants in secrets.tf, so a workload cannot mount what it may not read.
  # No database password: the API signs in to Postgres as its own service
  # account (ADR 0012), so its connection settings are plain values in api_env.
  api_secret_env = merge({
    JWT_SECRET             = "jwt-secret"
    GOOGLE_MAPS_SERVER_KEY = "google-maps-server-key"
    ANALYTICS_HASH_SALT    = "analytics-hash-salt"
    OTP_HASH_KEY           = "otp-hash-key"
    FIELD_ENCRYPTION_KEY   = "field-encryption-key"
    BLIND_INDEX_KEY        = "blind-index-key"
    # ADR 0010: keys the stored hash of each mobile refresh token. The portal's
    # sign-out-everywhere revokes by user and family id, so it does not read it.
    REFRESH_TOKEN_HASH_KEY = "refresh-token-hash-key"
    BULKSMS_TOKEN_ID       = "bulksms-token-id"
    BULKSMS_TOKEN_SECRET   = "bulksms-token-secret"
    # Off by default: without it, the API refuses the reviewers' numbers (ADR 0022).
  }, var.review_sign_in_enabled ? { REVIEW_SIGN_IN = "review-sign-in" } : {})
  portal_secret_env = {
    PORTAL_SESSION_SECRET = "portal-session-secret"
    OTP_HASH_KEY          = "otp-hash-key"
    BULKSMS_TOKEN_ID      = "bulksms-token-id"
    BULKSMS_TOKEN_SECRET  = "bulksms-token-secret"
    # Report notes (/dashboard/reports) and support messages (/dashboard/support)
    # are encrypted with it; without it the portal shows neither (gaps.md item 5).
    FIELD_ENCRYPTION_KEY = "field-encryption-key"
  }
}

/**
 * The API service: the mobile apps' backend and the public event pages.
 */
resource "google_cloud_run_v2_service" "api" {
  count = var.api_image != "" ? 1 : 0

  name     = "community-ride-api"
  location = var.region

  # Requests only reach the container through Google's front end.
  ingress = "INGRESS_TRAFFIC_ALL"

  template {
    service_account = google_service_account.api.email

    scaling {
      min_instance_count = var.cloud_run_min_instances
      max_instance_count = var.cloud_run_max_instances
    }

    # Direct VPC egress: private ranges (the database) go through the VPC,
    # everything else (Google APIs, Expo, Maps) leaves directly.
    vpc_access {
      network_interfaces {
        network    = google_compute_network.private.id
        subnetwork = google_compute_subnetwork.run.id
      }
      egress = "PRIVATE_RANGES_ONLY"
    }

    containers {
      image = var.api_image

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
        # CPU is throttled between requests rather than always allocated. On a
        # request/response API this is the cheaper mode; it would be wrong only if
        # background work had to continue after a response was sent.
        cpu_idle = true
      }

      ports {
        container_port = 8080
      }

      dynamic "env" {
        for_each = local.api_env
        content {
          name  = env.key
          value = env.value
        }
      }

      # Secrets are mounted by reference. The value never appears in the Terraform
      # configuration, in state, or in the service's environment as plaintext in
      # any console view.
      dynamic "env" {
        for_each = local.api_secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.runtime[env.value].secret_id
              version = "latest"
            }
          }
        }
      }

      # Startup checks readiness, database included, so a revision that cannot
      # reach the database never takes traffic. Liveness does not: a database
      # outage restarting every instance would mend nothing (threat model IN-11).
      startup_probe {
        http_get {
          path = "/api/health/ready"
          port = 8080
        }
        initial_delay_seconds = 5
        timeout_seconds       = 3
        period_seconds        = 5
        # Generous: a cold start from zero has to boot Node and open a database
        # pool. Too few failures here turns a slow start into a crash loop.
        failure_threshold = 10
      }

      liveness_probe {
        http_get {
          path = "/api/health"
          port = 8080
        }
        initial_delay_seconds = 20
        timeout_seconds       = 3
        period_seconds        = 30
        failure_threshold     = 3
      }
    }

    # Bounded so a hung upstream cannot hold an instance — and therefore billing —
    # open indefinitely.
    timeout = "60s"

    max_instance_request_concurrency = 80
  }

  traffic {
    type    = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST"
    percent = 100
  }

  depends_on = [
    google_billing_budget.monthly,
    google_secret_manager_secret_iam_member.api_access,
    google_project_iam_member.db_login,
    google_sql_user.workload,
  ]

  lifecycle {
    # The deploy workflow ships new revisions by digest and moves traffic itself
    # (a candidate tag first, then all of it), so the live image and traffic
    # drift from what is written here. Without this, every later `terraform
    # apply` would roll the service back to the variable's image.
    ignore_changes = [template[0].containers[0].image, traffic, client, client_version]
  }
}

/**
 * Public access to the API.
 *
 * The mobile apps are unauthenticated clients from Cloud Run's perspective —
 * authorisation happens inside the app via JWT, and every route that matters calls
 * requireActiveUser. This makes the *network* public, not the data.
 */
resource "google_cloud_run_v2_service_iam_member" "api_public" {
  count = var.api_image != "" ? 1 : 0

  location = google_cloud_run_v2_service.api[0].location
  name     = google_cloud_run_v2_service.api[0].name
  role     = "roles/run.invoker"
  member   = "allUsers"
}

/**
 * The merchant and admin portal.
 *
 * Same shape as the API, with its own runtime account, its own three secrets and
 * the poster reader's settings. It has no health route of its own; its probes
 * ask for the sign-in page, which renders without a session or the database.
 */
resource "google_cloud_run_v2_service" "portal" {
  count = var.portal_image != "" ? 1 : 0

  name     = "community-ride-portal"
  location = var.region
  ingress  = "INGRESS_TRAFFIC_ALL"

  template {
    service_account = google_service_account.portal.email

    scaling {
      min_instance_count = 0
      max_instance_count = var.portal_max_instances
    }

    vpc_access {
      network_interfaces {
        network    = google_compute_network.private.id
        subnetwork = google_compute_subnetwork.run.id
      }
      egress = "PRIVATE_RANGES_ONLY"
    }

    containers {
      image = var.portal_image

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
        cpu_idle = true
      }

      ports {
        container_port = 8080
      }

      dynamic "env" {
        for_each = local.portal_env
        content {
          name  = env.key
          value = env.value
        }
      }

      dynamic "env" {
        for_each = local.portal_secret_env
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.runtime[env.value].secret_id
              version = "latest"
            }
          }
        }
      }

      startup_probe {
        http_get {
          path = "/login"
          port = 8080
        }
        initial_delay_seconds = 5
        timeout_seconds       = 3
        period_seconds        = 5
        failure_threshold     = 10
      }

      liveness_probe {
        http_get {
          path = "/login"
          port = 8080
        }
        initial_delay_seconds = 20
        timeout_seconds       = 3
        period_seconds        = 30
        failure_threshold     = 3
      }
    }

    # A poster read is bounded at 30 seconds (packages/poster-reader), so 60
    # leaves room for the upload around it.
    timeout = "60s"

    max_instance_request_concurrency = 40
  }

  traffic {
    type    = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST"
    percent = 100
  }

  depends_on = [
    google_billing_budget.monthly,
    google_secret_manager_secret_iam_member.portal_access,
    google_project_iam_member.db_login,
    google_sql_user.workload,
  ]

  lifecycle {
    ignore_changes = [template[0].containers[0].image, traffic, client, client_version]
  }
}

# Merchants and admins reach the portal from a browser; it signs them in itself
# (packages/db/src/session.ts), so the network is public and the pages are not.
resource "google_cloud_run_v2_service_iam_member" "portal_public" {
  count = var.portal_image != "" ? 1 : 0

  location = google_cloud_run_v2_service.portal[0].location
  name     = google_cloud_run_v2_service.portal[0].name
  role     = "roles/run.invoker"
  member   = "allUsers"
}

/**
 * The migration job: `prisma migrate deploy` against the private database.
 *
 * A job rather than a step on the GitHub runner, because the database has no
 * public address and the runner is on the internet. The deploy workflow points
 * it at the new image's digest and runs it before any service gets the new
 * code; a failed migration stops the deploy. It runs as its own account and
 * reads its own connection string (database-migrate-url), the schema owner's.
 * After migrating it makes each service's IAM database user a member of its
 * group role (packages/db/scripts/migrate-job.ts, ADR 0012), and it reaches the
 * database through a local tunnel that verifies the server's certificate,
 * because Prisma's own engine cannot verify Cloud SQL's.
 */
resource "google_cloud_run_v2_job" "migrate" {
  count = var.migrate_image != "" && var.cloud_sql_enabled ? 1 : 0

  name     = "community-ride-migrate"
  location = var.region

  template {
    task_count  = 1
    parallelism = 1

    template {
      service_account = google_service_account.migrator.email
      # Never retried: a half-applied migration run twice is worse than one
      # that stopped and said why.
      max_retries = 0
      timeout     = "600s"

      vpc_access {
        network_interfaces {
          network    = google_compute_network.private.id
          subnetwork = google_compute_subnetwork.run.id
        }
        egress = "PRIVATE_RANGES_ONLY"
      }

      containers {
        image = var.migrate_image

        resources {
          limits = {
            cpu    = "1"
            memory = "512Mi"
          }
        }

        env {
          name = "DATABASE_URL"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.runtime["database-migrate-url"].secret_id
              version = "latest"
            }
          }
        }

        # The server must chain to this instance's CA (database.tf).
        env {
          name  = "DATABASE_SERVER_CA"
          value = local.db_server_ca
        }

        # Which IAM user gets which group role after the migrations run.
        env {
          name  = "DATABASE_ROLE_MEMBERS"
          value = "ride_api=${local.db_iam_users.api},ride_portal=${local.db_iam_users.portal},ride_prune=${local.db_iam_users.prune}"
        }
      }
    }
  }

  depends_on = [
    google_billing_budget.monthly,
    google_secret_manager_secret_iam_member.migrator_access,
    google_sql_database.ride,
    google_sql_user.workload,
  ]

  lifecycle {
    ignore_changes = [template[0].template[0].containers[0].image, client, client_version]
  }
}
