terraform {
  required_version = ">= 1.10, < 2.0"
  backend "gcs" {}
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 7.0"
    }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

variable "project_id" {
  type = string
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.project_id))
    error_message = "Provide a Google Cloud project ID."
  }
}

variable "region" {
  type    = string
  default = "us-central1"
}

variable "domain" {
  description = "Apex domain without scheme, port or trailing dot."
  type        = string
  validation {
    condition     = can(regex("^([a-z0-9]([a-z0-9-]*[a-z0-9])?[.])+[a-z]{2,}$", var.domain))
    error_message = "Use the lowercase apex hostname."
  }
}

variable "image" {
  description = "Container image pinned to a digest. The public sample is only for one-time, unprivileged setup."
  type        = string
  validation {
    condition = anytrue([
      can(regex("^us-docker[.]pkg[.]dev/cloudrun/container/hello@sha256:[a-f0-9]{64}$", var.image)),
      startswith(var.image, "${var.region}-docker.pkg.dev/${var.project_id}/kitchen-web/web@sha256:") && can(regex("@sha256:[a-f0-9]{64}$", var.image)),
    ])
    error_message = "Use the matching Artifact Registry digest, never a tag."
  }
}

locals {
  standby  = startswith(var.image, "us-docker.pkg.dev/cloudrun/container/hello@")
  identity = local.standby ? "kitchen-standby" : "kitchen-web"

  env = {
    API_BASE_URL       = "https://api.${var.domain}"
    CLOUD_RUN_AUDIENCE = "urn:kitchen:${var.project_id}:api"
    OWNER_ORIGIN       = "https://${var.domain}"
    LOG_LEVEL          = "info"
    MENU_PHOTO_BUCKET  = "${var.project_id}-menu-photos"
  }
}

resource "google_cloud_run_v2_service" "app" {
  project             = var.project_id
  name                = "kitchen-web"
  location            = var.region
  deletion_protection = true
  ingress             = "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER"

  template {
    service_account                  = "${local.identity}@${var.project_id}.iam.gserviceaccount.com"
    execution_environment            = "EXECUTION_ENVIRONMENT_GEN2"
    timeout                          = "300s"
    max_instance_request_concurrency = 40
    scaling {
      min_instance_count = 0
      max_instance_count = 3
    }
    containers {
      image = var.image
      ports {
        container_port = 3000
      }
      resources {
        limits            = { cpu = "1", memory = "1Gi" }
        cpu_idle          = true
        startup_cpu_boost = true
      }
      dynamic "env" {
        for_each = local.standby ? {} : local.env
        content {
          name  = env.key
          value = env.value
        }
      }
      dynamic "startup_probe" {
        for_each = local.standby ? [] : [1]
        content {
          http_get {
            path = "/api/menu"
            port = 3000
          }
          timeout_seconds   = 8
          period_seconds    = 10
          failure_threshold = 18
        }
      }
    }
  }
  traffic {
    type    = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST"
    percent = 100
  }
  lifecycle {
    prevent_destroy = true
  }
}
