mock_provider "cloudflare" {}

variables {
  zone_id = "00000000000000000000000000000000"
  domain  = "kitchen.example"
  ipv4    = "198.51.100.20"
}

run "dns_only" {
  command = plan

  assert {
    condition = (
      toset(keys(cloudflare_dns_record.origin)) == toset(["kitchen.example", "api.kitchen.example"]) &&
      alltrue([for name, record in cloudflare_dns_record.origin : record.name == name && record.type == "A" && record.content == var.ipv4 && !record.proxied && record.ttl == 300])
    )
    error_message = "Expected only the apex and API hostnames pointed at the same load balancer without proxying."
  }
}

run "reject_documentation_placeholder" {
  command = plan
  variables {
    ipv4 = "192.0.2.10"
  }
  expect_failures = [var.ipv4]
}
