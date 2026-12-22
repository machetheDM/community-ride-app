# Terraform's state, in the project's own private, versioned bucket (docs/deploy.md
# step 3; made on 22 December 2026). State holds resource metadata, never a secret
# value. CI's `terraform init -backend=false` ignores this file.
terraform {
  backend "gcs" {
    bucket = "community-ride-tfstate"
    prefix = "infra/gcp"
  }
}
