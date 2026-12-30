terraform {
  required_version = ">= 1.10, < 2.0"
  backend "gcs" {}
  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.0"
    }
  }
}

# Manual root for the DNS administrator only. Uses CLOUDFLARE_API_TOKEN
# from the operator's process. No credentials or account-wide keys in HCL.
provider "cloudflare" {}

variable "zone_id" {
  type = string
  validation {
    condition     = can(regex("^[a-f0-9]{32}$", var.zone_id))
    error_message = "Use the zone ID, not an API token."
  }
}
variable "domain" {
  type = string
  validation {
    condition     = can(regex("^([a-z0-9-]+[.])+[a-z]{2,}$", var.domain))
    error_message = "Supply the apex hostname."
  }
}
variable "ipv4" {
  type = string
  validation {
    condition     = can(cidrnetmask("${var.ipv4}/32")) && var.ipv4 != "192.0.2.10"
    error_message = "Use the static IPv4 from the edge output."
  }
}

resource "cloudflare_dns_record" "origin" {
  for_each = toset([var.domain, "api.${var.domain}"])
  zone_id  = var.zone_id
  name     = each.value
  type     = "A"
  content  = var.ipv4
  ttl      = 300
  proxied  = false
  lifecycle {
    prevent_destroy = true
  }
}
