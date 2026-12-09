/**
 * The nightly pruning job: deletes sign-in codes and refresh tokens that can no
 * longer be used, once their retention period has passed (packages/db/src/prune.ts,
 * ADR 0010). POPIA s14: personal information is kept no longer than its purpose
 * needs. The audit log is not touched; each run adds one summary row to it.
 *
 * Same image as the migration job (packages/db/Dockerfile), another command. One
 * image to build, sign and scan, and the workflow points this job at each new
 * digest only after the migrations in it have run, so the pruner never queries a
 * schema older than its own code (deploy.yml).
 *
 * Written, never applied. Created only with the migration job's conditions.
 */

locals {
  prune_on = var.migrate_image != "" && var.cloud_sql_enabled
}

resource "google_cloud_run_v2_job" "prune" {
  count = local.prune_on ? 1 : 0

  name     = "community-ride-prune"
  location = var.region

  template {
    task_count  = 1
    parallelism = 1

    template {
      service_account = google_service_account.pruner.email
      # Safe to retry: every delete is idempotent and bounded, and a second run
      # finds nothing the first one already removed.
      max_retries = 2
      timeout     = "600s"

      vpc_access {
        network_interfaces {
          network    = google_compute_network.private.id
          subnetwork = google_compute_subnetwork.run.id
        }
        egress = "PRIVATE_RANGES_ONLY"
      }

      containers {
        image   = var.migrate_image
        command = ["/repo/node_modules/.bin/tsx", "scripts/prune.ts"]

        resources {
          limits = {
            cpu    = "1"
            memory = "512Mi"
          }
        }

        env {
          name  = "NODE_ENV"
          value = "production"
        }

        # No password: the job signs in as its own service account, a member
        # of ride_prune, and verifies the server's certificate (ADR 0012).
        dynamic "env" {
          for_each = local.prune_db_env
          content {
            name  = env.key
            value = env.value
          }
        }
      }
    }
  }

  depends_on = [
    google_billing_budget.monthly,
    google_project_iam_member.db_login,
    google_sql_user.workload,
    google_sql_database.ride,
  ]

  lifecycle {
    # The deploy workflow moves the image along with the migration job's.
    ignore_changes = [template[0].template[0].containers[0].image, client, client_version]
  }
}

# ─── The trigger ──────────────────────────────────────────────

/**
 * Cloud Scheduler starts the job as its own account, which may run this one job
 * and nothing else. `run.invoker` on the job, not the project, carries
 * `run.jobs.run`; the scheduler cannot touch the services or the migration job.
 */
resource "google_service_account" "prune_scheduler" {
  account_id   = "community-ride-prune-trigger"
  display_name = "Community Ride pruning trigger (Cloud Scheduler)"
  description  = "Starts the pruning job each night. May run that one job and nothing else. No key is ever issued for this account."
}

resource "google_cloud_run_v2_job_iam_member" "prune_trigger" {
  count = local.prune_on ? 1 : 0

  location = google_cloud_run_v2_job.prune[0].location
  name     = google_cloud_run_v2_job.prune[0].name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.prune_scheduler.email}"
}

/**
 * 03:15 South African time, when the fewest people are signing in. Nightly is
 * enough: the shortest retention period is two days. One run a day is 30 job
 * executions a month, inside Cloud Run's and Cloud Scheduler's free tiers
 * (three scheduler jobs free per billing account).
 */
resource "google_cloud_scheduler_job" "prune" {
  count = local.prune_on ? 1 : 0

  name        = "community-ride-prune-nightly"
  description = "Runs community-ride-prune (expired sign-in codes and refresh tokens)."
  region      = coalesce(var.scheduler_region, var.region)
  schedule    = "15 3 * * *"
  time_zone   = "Africa/Johannesburg"

  # A missed night is caught up the next: no point retrying for long.
  retry_config {
    retry_count = 1
  }

  http_target {
    http_method = "POST"
    uri         = "https://run.googleapis.com/v2/projects/${var.project_id}/locations/${var.region}/jobs/${google_cloud_run_v2_job.prune[0].name}:run"

    oauth_token {
      service_account_email = google_service_account.prune_scheduler.email
      scope                 = "https://www.googleapis.com/auth/cloud-platform"
    }
  }

  depends_on = [
    google_project_service.required,
    google_cloud_run_v2_job_iam_member.prune_trigger,
  ]
}
