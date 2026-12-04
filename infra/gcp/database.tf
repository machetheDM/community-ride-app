/**
 * Cloud SQL for PostgreSQL, the operational database (ADR 0009).
 *
 * Created only when `cloud_sql_enabled = true`. It is the first resource here
 * that bills by the hour whether or not anyone uses it (an estimated $10 to $16
 * a month for db-f1-micro with 10 GiB; docs/deploy.md has the sources), so it
 * is switched on deliberately, after the budget exists, rather than on a first
 * apply.
 *
 * Users and passwords are NOT created here. A password set through Terraform is
 * written to state in plaintext. The owner creates the database users with
 * gcloud and puts each connection string straight into Secret Manager
 * (docs/deploy.md step 6).
 */

resource "google_sql_database_instance" "main" {
  # checkov:skip=CKV_GCP_79:Postgres 16 is the version CI's integration tests run against (ci.yml, postgres:16-alpine). A production major version the tests never ran is the larger risk. Move both together.
  count = var.cloud_sql_enabled ? 1 : 0

  name             = "community-ride-pg"
  region           = var.region
  database_version = "POSTGRES_16"

  # Both layers: Terraform refuses to destroy it, and so does the Cloud SQL API
  # itself, so a `destroy` in the wrong terminal or a console click cannot drop
  # every trip and every fee owed.
  deletion_protection = true

  settings {
    edition                     = "ENTERPRISE"
    tier                        = var.cloud_sql_tier
    availability_type           = "ZONAL"
    disk_type                   = "PD_SSD"
    disk_size                   = 10
    disk_autoresize             = true
    disk_autoresize_limit       = 50
    deletion_protection_enabled = true

    user_labels = {
      component = "operational-database"
      contains  = "personal-information"
    }

    ip_configuration {
      # No public address at all (CKV_GCP_60). Reached only on the private
      # network, from Cloud Run's Direct VPC egress (network.tf).
      ipv4_enabled    = false
      private_network = google_compute_network.private.id
      # Refuses any unencrypted connection (CKV_GCP_6). The connection string
      # carries sslmode; see docs/deploy.md on verifying the server certificate.
      ssl_mode = "ENCRYPTED_ONLY"
    }

    backup_configuration {
      enabled                        = true
      start_time                     = "00:00" # UTC, 02:00 in South Africa
      point_in_time_recovery_enabled = true
      transaction_log_retention_days = 7
      backup_retention_settings {
        retained_backups = 14
        retention_unit   = "COUNT"
      }
    }

    maintenance_window {
      day          = 7 # Sunday
      hour         = 1 # UTC, 03:00 in South Africa
      update_track = "stable"
    }

    insights_config {
      query_insights_enabled  = true
      record_application_tags = false
      # Off: a client address is personal information and adds nothing here.
      record_client_address = false
    }

    # Logging flags the CIS benchmark asks for (Checkov CKV_GCP_51 to 58, 108 to
    # 111 and CKV2_GCP_13). pgAudit records DDL and role changes, not every read, so the
    # log volume stays small. Only DDL statements are logged as text: an ordinary
    # query's parameters can carry phone numbers.
    database_flags {
      name  = "log_checkpoints"
      value = "on"
    }
    database_flags {
      name  = "log_connections"
      value = "on"
    }
    database_flags {
      name  = "log_disconnections"
      value = "on"
    }
    database_flags {
      name  = "log_lock_waits"
      value = "on"
    }
    database_flags {
      name  = "log_min_messages"
      value = "error"
    }
    database_flags {
      name  = "log_min_error_statement"
      value = "error"
    }
    # One short "duration" line per statement, without its text (log_statement
    # is ddl), so slow queries show up without logging what they carried.
    database_flags {
      name  = "log_duration"
      value = "on"
    }
    database_flags {
      name  = "log_temp_files"
      value = "0"
    }
    database_flags {
      name  = "log_min_duration_statement"
      value = "-1"
    }
    database_flags {
      name  = "log_hostname"
      value = "on"
    }
    database_flags {
      name  = "log_statement"
      value = "ddl"
    }
    database_flags {
      name  = "cloudsql.enable_pgaudit"
      value = "on"
    }
    database_flags {
      name  = "pgaudit.log"
      value = "ddl,role"
    }
  }

  depends_on = [
    google_billing_budget.monthly,
    google_project_service.required,
    google_service_networking_connection.sql,
  ]
}

resource "google_sql_database" "ride" {
  count    = var.cloud_sql_enabled ? 1 : 0
  name     = "community_ride"
  instance = google_sql_database_instance.main[0].name
}
