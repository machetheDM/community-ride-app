/**
 * An uptime check on the API with an alert by email (docs/PLAN.md 5.5).
 *
 * Created only when the API exists and `alert_email` is set. The check calls
 * /api/health/ready (readiness, database included) from three regions every
 * five minutes; the alert fires when two or more regions fail for five minutes. Uptime checks are free up to a million
 * executions a project a month, and this makes about 26,000 (docs/deploy.md).
 *
 * Email first, because it needs no other account. A phone push (the Cloud
 * console app, or SMS once a provider exists) is the owner's to add as a second
 * channel; 5.5's check is an alert seen arriving, which no file can prove.
 */

locals {
  uptime_on = var.api_image != "" && var.alert_email != ""
}

resource "google_monitoring_notification_channel" "owner_email" {
  count = local.uptime_on ? 1 : 0

  display_name = "Owner email"
  type         = "email"
  labels = {
    email_address = var.alert_email
  }

  depends_on = [google_project_service.required]
}

resource "google_monitoring_uptime_check_config" "api_health" {
  count = local.uptime_on ? 1 : 0

  display_name = "API /api/health/ready"
  timeout      = "10s"
  period       = "300s"

  # Three regions, the minimum the API allows.
  selected_regions = ["EUROPE", "USA", "SOUTH_AMERICA"]

  http_check {
    path         = "/api/health/ready"
    port         = 443
    use_ssl      = true
    validate_ssl = true
    accepted_response_status_codes {
      status_class = "STATUS_CLASS_2XX"
    }
  }

  monitored_resource {
    type = "uptime_url"
    labels = {
      project_id = var.project_id
      host       = trimprefix(google_cloud_run_v2_service.api[0].uri, "https://")
    }
  }

  depends_on = [google_billing_budget.monthly]
}

resource "google_monitoring_alert_policy" "api_down" {
  count = local.uptime_on ? 1 : 0

  display_name = "API is down"
  combiner     = "OR"

  conditions {
    display_name = "Uptime check failing from two or more regions"
    condition_threshold {
      filter          = "metric.type=\"monitoring.googleapis.com/uptime_check/check_passed\" AND resource.type=\"uptime_url\" AND metric.label.check_id=\"${google_monitoring_uptime_check_config.api_health[0].uptime_check_id}\""
      comparison      = "COMPARISON_GT"
      threshold_value = 1
      duration        = "300s"
      aggregations {
        alignment_period     = "300s"
        per_series_aligner   = "ALIGN_NEXT_OLDER"
        cross_series_reducer = "REDUCE_COUNT_FALSE"
        group_by_fields      = ["resource.label.project_id"]
      }
      trigger {
        count = 1
      }
    }
  }

  notification_channels = [google_monitoring_notification_channel.owner_email[0].id]

  documentation {
    content   = "The API's /api/health/ready failed from two or more regions for five minutes. Rollback steps: docs/deploy.md, 'Roll back'."
    mime_type = "text/markdown"
  }
}

/**
 * Sign-in has stopped for a reason a person must fix (ADR 0016, threat model AU-9):
 * the platform's daily SMS ceiling is reached, or BulkSMS refused our token or has
 * no credits left. Matched on the text of the line the API or the portal logs
 * (`request-otp/route.ts`, packages/db/src/sms-bulksms.ts), which carries no code,
 * no full number and no token. At most one
 * email every half hour: during an attack the line repeats on every request.
 */
resource "google_monitoring_alert_policy" "sign_in_sms_stopped" {
  count = local.uptime_on ? 1 : 0

  display_name = "Sign-in codes are not being sent"
  combiner     = "OR"

  conditions {
    display_name = "SMS ceiling reached, or BulkSMS refused the token or has no credits"
    condition_matched_log {
      filter = join(" AND ", [
        "resource.type=\"cloud_run_revision\"",
        "(textPayload:\"daily SMS ceiling is reached\" OR textPayload:\"[sms:bulksms] needs a person\")",
      ])
    }
  }

  alert_strategy {
    notification_rate_limit {
      period = "1800s"
    }
    auto_close = "86400s"
  }

  notification_channels = [google_monitoring_notification_channel.owner_email[0].id]

  documentation {
    content   = "Sign-in codes stopped. If the log says the daily ceiling is reached, look for SMS pumping (threat model AU-9) before raising `sms_daily_ceiling`. If BulkSMS refused the token or has no credits, check the balance and the token at bulksms.com (docs/deploy.md step 6)."
    mime_type = "text/markdown"
  }
}
