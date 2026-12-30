"""Fail closed on non-release refs, unexpected infrastructure changes and failed probes."""
import json
import os
import re
import subprocess
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, build_opener

SERVICE = "web"


def require(ok, reason):
    if not ok:
        raise SystemExit(reason)


def command(*args):
    return subprocess.check_output(args, text=True).strip()


def gate(ref, commit, main, repo, pulls):
    require(re.fullmatch(r"refs/tags/release/v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)", ref),
            "Expected a release/vX.Y.Z tag")
    require(main == commit, "The tag must point at the current main commit")
    require(any(p["merged_at"] and p["merge_commit_sha"] == commit
                and p["base"]["ref"] == "main" and p["head"]["ref"] == "develop"
                and (p["head"]["repo"] or {}).get("full_name") == repo for p in pulls),
            "No matching merged develop to main PR in this repository")


def verify_tag():
    repo = os.environ["GITHUB_REPOSITORY"]
    commit = command("git", "rev-parse", "HEAD")
    api = "repos/" + repo
    main = command("gh", "api", api + "/commits/main", "--jq", ".sha")
    pulls = json.loads(command("gh", "api", api + "/commits/" + commit + "/pulls"))
    gate(os.environ["GITHUB_REF"], commit, main, repo, pulls)


def check_plan(plan, project, image):
    changes = plan["resource_changes"]
    require(len(changes) == 1 and changes[0]["address"] == "google_cloud_run_v2_service.app",
            "Unexpected Terraform scope")
    change = changes[0]["change"]
    require(change["actions"] in (["update"], ["no-op"]), "Provision or replace services outside CD")
    app = change["after"]
    template = app["template"][0]
    require(app["project"] == project and app["name"] == "kitchen-" + SERVICE and
            app["ingress"] == "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER" and
            app["deletion_protection"] and
            template["service_account"] == f"kitchen-{SERVICE}@{project}.iam.gserviceaccount.com" and
            len(template["containers"]) == 1 and template["containers"][0]["image"] == image and
            template.get("timeout") == "300s" and template.get("max_instance_request_concurrency") == 40 and
            template["scaling"][0]["max_instance_count"] == 3 and
            len(app["traffic"]) == 1 and app["traffic"][0]["percent"] == 100 and
            app["traffic"][0]["type"] == "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST",
            "Unexpected service configuration")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def probe(url, expected, menu=False):
    try:
        with build_opener(NoRedirect).open(url, timeout=15) as response:
            if response.status != expected:
                return False
            if menu:
                data = json.loads(response.read(2_000_000))
                return isinstance(data, dict) and isinstance(data.get("items"), list) and bool(data.get("asOf"))
            return True
    except HTTPError as error:
        return error.code == expected
    except (URLError, TimeoutError, ValueError):
        return False


def smoke(domain, image):
    require(re.fullmatch(r"[a-z0-9.-]+", domain), "Invalid hostname")
    for attempt in range(12):
        fields = command(
            "gcloud", "run", "services", "describe", "kitchen-" + SERVICE,
            "--project", os.environ["TF_VAR_project_id"], "--region", os.environ["TF_VAR_region"],
            "--format=value(status.latestCreatedRevisionName,status.latestReadyRevisionName,"
            "status.traffic[0].revisionName,status.traffic[0].percent,spec.template.spec.containers[0].image)"
        ).split("\t")
        if (len(fields) == 5 and fields[0] == fields[1] == fields[2]
                and fields[3] == "100" and fields[4] == image
                and probe(f"https://api.{domain}/health/ready", 403)
                and (SERVICE == "api" or (probe(f"https://{domain}/", 200)
                                          and probe(f"https://{domain}/api/menu", 200, menu=True)))):
            print("Latest revision ready, full traffic and HTTPS probes verified.")
            return
        if attempt < 11:
            time.sleep(5)
    raise SystemExit("Post-deployment checks failed. Review revision metrics and rollback procedure.")


if __name__ == "__main__":
    mode = sys.argv[1]
    if mode == "gate":
        verify_tag()
    elif mode == "plan":
        check_plan(json.load(sys.stdin), os.environ["TF_VAR_project_id"], os.environ["TF_VAR_image"])
    elif mode == "smoke":
        smoke(os.environ["TF_VAR_domain"], os.environ["TF_VAR_image"])
    else:
        raise SystemExit("Expected gate, plan or smoke")
