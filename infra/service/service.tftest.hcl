mock_provider "google" {}

variables {
  project_id = "sample-kitchen"
  domain     = "kitchen.example"
  image      = "us-central1-docker.pkg.dev/sample-kitchen/kitchen-web/web@sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
}

run "application" {
  command = plan

  assert {
    condition = (
      google_cloud_run_v2_service.app.ingress == "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER" &&
      google_cloud_run_v2_service.app.template[0].timeout == "300s" &&
      google_cloud_run_v2_service.app.template[0].scaling[0].max_instance_count == 3 &&
      google_cloud_run_v2_service.app.template[0].containers[0].ports[0].container_port == 3000 &&
      google_cloud_run_v2_service.app.template[0].service_account == "kitchen-web@sample-kitchen.iam.gserviceaccount.com"
    )
    error_message = "Unexpected ingress, port, identity or scaling."
  }
  assert {
    condition     = one([for e in google_cloud_run_v2_service.app.template[0].containers[0].env : e.value if e.name == "CLOUD_RUN_AUDIENCE"]) == "urn:kitchen:sample-kitchen:api"
    error_message = "Unexpected runtime bindings."
  }
}

run "sse_capacity" {
  command = plan

  assert {
    condition = (
      google_cloud_run_v2_service.app.template[0].timeout == "300s" &&
      google_cloud_run_v2_service.app.template[0].max_instance_request_concurrency == 40 &&
      google_cloud_run_v2_service.app.template[0].scaling[0].min_instance_count == 0 &&
      google_cloud_run_v2_service.app.template[0].scaling[0].max_instance_count == 3 &&
      google_cloud_run_v2_service.app.template[0].containers[0].resources[0].cpu_idle
    )
    error_message = "Review SSE lifetime, concurrent requests and billed instance time before changing these limits."
  }
}

run "standby" {
  command = plan
  variables {
    image = "us-docker.pkg.dev/cloudrun/container/hello@sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
  }
  assert {
    condition = (
      google_cloud_run_v2_service.app.template[0].service_account == "kitchen-standby@sample-kitchen.iam.gserviceaccount.com" &&
      length(google_cloud_run_v2_service.app.template[0].containers[0].env) == 0 &&
      length(google_cloud_run_v2_service.app.template[0].volumes) == 0
    )
    error_message = "Standby must not have runtime access."
  }
}

run "reject_mutable_tag" {
  command = plan
  variables {
    image = "us-central1-docker.pkg.dev/sample-kitchen/kitchen-web/web:latest"
  }
  expect_failures = [var.image]
}
