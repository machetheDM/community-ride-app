/**
 * The private network between Cloud Run and Cloud SQL (ADR 0009).
 *
 * The database has no public address. Cloud Run reaches it through Direct VPC
 * egress (a network interface on this subnet, no Serverless VPC Access connector
 * to pay for), and Cloud SQL sits on a private range peered into this network
 * through Private Service Access. Nothing on the internet can open a connection
 * to Postgres, whatever its password.
 *
 * The network, subnet and reserved range cost nothing on their own. Traffic
 * inside one region is not billed as egress.
 */

resource "google_compute_network" "private" {
  name                    = "community-ride"
  description             = "Private network for Cloud Run to Cloud SQL. No public database endpoint."
  auto_create_subnetworks = false
  routing_mode            = "REGIONAL"

  depends_on = [google_project_service.required]
}

resource "google_compute_subnetwork" "run" {
  name          = "community-ride-run"
  region        = var.region
  network       = google_compute_network.private.id
  ip_cidr_range = var.run_subnet_cidr
  description   = "Direct VPC egress interfaces for the Cloud Run services and the migration job"

  # Lets the instances reach Google APIs (Secret Manager, BigQuery, Vertex AI,
  # Cloud Trace) on internal routes when egress is ever switched to ALL_TRAFFIC.
  private_ip_google_access = true

  # Flow logs on a sample, so a connection to the database from somewhere
  # unexpected leaves a record. Half the default sample and a 10-minute
  # aggregation keep the Logging volume small at this traffic.
  log_config {
    aggregation_interval = "INTERVAL_10_MIN"
    flow_sampling        = 0.25
    metadata             = "INCLUDE_ALL_METADATA"
  }
}

# The range Google's service producer network (where Cloud SQL lives) takes its
# addresses from. /24 is ample for one instance and its replicas.
resource "google_compute_global_address" "sql_range" {
  name          = "community-ride-sql-range"
  purpose       = "VPC_PEERING"
  address_type  = "INTERNAL"
  prefix_length = 24
  network       = google_compute_network.private.id
}

resource "google_service_networking_connection" "sql" {
  network                 = google_compute_network.private.id
  service                 = "servicenetworking.googleapis.com"
  reserved_peering_ranges = [google_compute_global_address.sql_range.name]
}

/**
 * Nothing may connect in. Cloud Run's interfaces on this network only open
 * connections outward (to the database), and Cloud SQL lives in Google's peered
 * network, not this one, so no workload here needs to accept a connection.
 * Written out rather than left to the implied rule so the decision is visible
 * and denied attempts are logged (CKV2_GCP_18).
 */
resource "google_compute_firewall" "deny_all_ingress" {
  name        = "community-ride-deny-all-ingress"
  network     = google_compute_network.private.name
  description = "Deny every inbound connection; nothing on this network serves one"
  direction   = "INGRESS"
  priority    = 65534

  deny {
    protocol = "all"
  }

  source_ranges = ["0.0.0.0/0"]

  log_config {
    metadata = "INCLUDE_ALL_METADATA"
  }
}
