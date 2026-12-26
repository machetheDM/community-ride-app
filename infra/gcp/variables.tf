variable "project_id" {
  description = "GCP project ID, e.g. community-ride-prod"
  type        = string
}

variable "project_number" {
  description = "GCP project number (numeric). Required by the budget filter, which takes a number rather than an ID."
  type        = string
}

variable "billing_account_id" {
  description = "Billing account ID, e.g. 01ABCD-234567-89EFGH"
  type        = string
}

variable "region" {
  description = "Primary region. africa-south1 (Johannesburg) keeps latency low for Gauteng users and keeps trip data in-country."
  type        = string
  default     = "africa-south1"
}

variable "monthly_budget_usd" {
  description = <<-EOT
    Monthly spending alert threshold in USD.

    Deliberately low. Expected spend at current volume is $0 — Maps SDK rendering
    is free at unlimited volume, billed Maps calls have daily limits, FCM is free, and
    BigQuery sits far inside the free tier. This is sized to catch a leaked key or
    a retry loop, not to accommodate growth. Raise it when real revenue justifies
    real spend.
  EOT
  type        = number
  default     = 25

  validation {
    condition     = var.monthly_budget_usd > 0 && var.monthly_budget_usd <= 500
    error_message = "Budget must be between 1 and 500 USD. A higher ceiling should be a deliberate, reviewed decision rather than a typo."
  }
}

variable "budget_notification_channels" {
  description = "Optional Cloud Monitoring notification channel IDs for budget alerts. Billing account admins are notified regardless."
  type        = list(string)
  default     = null
}

variable "bigquery_dataset_id" {
  description = "BigQuery dataset for trip and order analytics"
  type        = string
  default     = "ride_analytics"
}

variable "bigquery_location" {
  description = "BigQuery dataset location. Cannot be changed after creation without recreating the dataset."
  type        = string
  default     = "africa-south1"
}

variable "analytics_table_expiration_days" {
  description = <<-EOT
    Partition expiry for analytics tables.

    A retention limit rather than unlimited storage: these rows describe real
    people's movements, so keeping them forever is a liability that grows on its
    own. Long enough for year-on-year comparison, bounded enough to be defensible.
  EOT
  type        = number
  default     = 400
}

variable "github_repository" {
  description = "owner/repo allowed to deploy via Workload Identity Federation, e.g. machetheDM/community-ride-app"
  type        = string
}

# Numeric ids, because names can be reused: if the repository is renamed or
# deleted, someone else can register the old name and mint GitHub tokens that
# carry it. The ids never move. Find them with:
#   gh api repos/OWNER/REPO --jq '.id, .owner.id'
variable "github_repository_id" {
  description = "GitHub's numeric id for the repository allowed to deploy"
  type        = string

  validation {
    condition     = can(regex("^[0-9]+$", var.github_repository_id))
    error_message = "github_repository_id is the numeric id, not the owner/repo name."
  }
}

variable "github_repository_owner_id" {
  description = "GitHub's numeric id for the repository's owner"
  type        = string

  validation {
    condition     = can(regex("^[0-9]+$", var.github_repository_owner_id))
    error_message = "github_repository_owner_id is the numeric id, not the owner's login."
  }
}

variable "cloud_run_min_instances" {
  description = <<-EOT
    Minimum Cloud Run instances.

    0 during the growth phase: the service scales to zero and costs nothing when
    idle. The trade-off is a cold start on the first request after a quiet period,
    which on the driver-matching path is user-visible. Raise to 1 once traffic is
    consistent enough that cold starts outweigh the idle cost — see
    docs/cloud-run-deployment.md.
  EOT
  type        = number
  default     = 0
}

variable "cloud_run_max_instances" {
  description = "Maximum Cloud Run instances. A ceiling on both load and spend."
  type        = number
  default     = 4
}

variable "api_image" {
  description = "Fully-qualified container image for the API. Set after the first push to Artifact Registry."
  type        = string
  default     = ""
}

variable "cloud_sql_enabled" {
  description = "Create the Cloud SQL instance (ADR 0009). Off by default: it bills by the hour from creation, so it is switched on deliberately after the budget exists."
  type        = bool
  default     = false
}

variable "cloud_sql_tier" {
  description = "Cloud SQL machine tier. db-f1-micro is shared-core with no SLA; move to a dedicated tier before the pilot carries real trips."
  type        = string
  default     = "db-f1-micro"
}

variable "run_subnet_cidr" {
  description = "Subnet for Cloud Run Direct VPC egress. Must not overlap the Private Service Access range."
  type        = string
  default     = "10.10.0.0/24"
}

variable "portal_image" {
  description = "Fully-qualified container image for the merchant portal, by digest. Set after the deploy workflow's first push."
  type        = string
  default     = ""
}

variable "migrate_image" {
  description = "Fully-qualified container image for the migration job, by digest. The job is created only when this is set and cloud_sql_enabled is true."
  type        = string
  default     = ""
}

variable "portal_max_instances" {
  description = "Maximum portal instances. A handful of merchants and admins; two is plenty."
  type        = number
  default     = 2
}

variable "public_events_url" {
  description = "Public base URL of the event pages (the API service's URL or its custom domain). Empty leaves the setting out."
  type        = string
  default     = ""
}

variable "privacy_contact" {
  description = "Who the public privacy policy (/privacy) names as responsible party under POPIA s18 (ADR 0019). All of it is printed on a public page. Any value left empty keeps the page marked as a draft."
  type = object({
    responsible_party   = optional(string, "")
    address             = optional(string, "")
    information_officer = optional(string, "")
    email               = optional(string, "")
  })
  default = {}
}

variable "cors_allowed_origins" {
  description = "Comma-separated browser origins the API answers (the portal's URL). Empty leaves the setting out."
  type        = string
  default     = ""
}

variable "cloud_trace_enabled" {
  description = "Send OpenTelemetry spans from the API and portal to Cloud Trace."
  type        = bool
  default     = true
}

variable "cloud_trace_sample_ratio" {
  description = "Share of requests traced. 2.5 million spans a month are free per billing account (docs/deploy.md)."
  type        = number
  default     = 0.2

  validation {
    condition     = var.cloud_trace_sample_ratio >= 0 && var.cloud_trace_sample_ratio <= 1
    error_message = "cloud_trace_sample_ratio is a fraction between 0 and 1."
  }
}

# The poster reader's region is an open decision (ADR 0008, ADR 0009, docs/deploy.md
# step 9). No default: a guessed region would decide where posters are processed
# (POPIA s72) without anyone choosing it.
variable "poster_reader_location" {
  description = "Vertex AI location for the poster reader, e.g. a European region or \"global\". Empty keeps the reader off."
  type        = string
  default     = ""
}

variable "poster_reader_model" {
  description = "Gemini model id for the poster reader. Empty keeps the reader off."
  type        = string
  default     = ""
}

variable "post_draft_enabled" {
  description = "Draft the Facebook post for an event with Gemini on the portal (ADR 0008, POST_DRAFT_ENABLED). Off by default; a person still approves and posts every one. Uses the poster reader's region and model, so both must be set."
  type        = bool
  default     = false

  validation {
    condition     = !var.post_draft_enabled || (var.poster_reader_location != "" && var.poster_reader_model != "")
    error_message = "post_draft_enabled needs poster_reader_location and poster_reader_model: drafting uses the poster reader's region and model, and neither has a default (ADR 0008)."
  }
}

variable "alert_email" {
  description = "Email address the uptime alert goes to. Empty creates no uptime check or alert. Not a secret, but kept in terraform.tfvars, which is gitignored."
  type        = string
  default     = ""
}

variable "sms_daily_ceiling" {
  description = "Sign-in codes the whole platform may send in a South African day (threat model AU-9, ADR 0016). Past it, the API's sign-in answers 503 until midnight. About three times the expected daily sign-ins; 0 stops every send."
  type        = number
  default     = 500

  validation {
    condition     = var.sms_daily_ceiling >= 0 && var.sms_daily_ceiling == floor(var.sms_daily_ceiling)
    error_message = "sms_daily_ceiling must be a whole number, 0 or more."
  }
}

variable "review_sign_in_enabled" {
  description = "Let Google's app reviewers sign in with the two numbers and the fixed code in the secret review-sign-in (ADR 0022). Turn on only after that secret has a value (docs/store-release.md, step 9a), or the API's next revision will not start."
  type        = bool
  default     = false
}

variable "maps_account_daily_limits" {
  description = "Google Maps calls one account may cause in a day (threat model RD-13). Keep each at a quarter of the project's own daily limit or less, and raise them together (docs/maps-platform-cost-estimate.md)."
  type = object({
    calls          = optional(number, 40)
    suggestions    = optional(number, 75)
    places         = optional(number, 30)
    arrival_checks = optional(number, 30)
  })
  default = {}

  validation {
    condition     = alltrue([for n in values(var.maps_account_daily_limits) : n >= 0 && n == floor(n)])
    error_message = "Every maps_account_daily_limits value must be a whole number, 0 or more."
  }
}

variable "fcm_enabled" {
  description = "Send FCM pushes directly, as the API's runtime account (threat model PU-2). Turn on only after Firebase is added to this project (docs/deploy.md step 6); off, Expo carries every push."
  type        = bool
  default     = false
}

# Cloud Scheduler is not offered in every Cloud Run region. Empty uses `region`;
# if the apply says the location is not supported, name the nearest one that is.
variable "scheduler_region" {
  description = "Cloud Scheduler location for the nightly pruning trigger. Empty means the same as region."
  type        = string
  default     = ""
}
