import unittest
from pathlib import Path
from unittest.mock import patch

from release import SERVICE, check_plan, gate, probe, smoke


class ReleaseTests(unittest.TestCase):
    def test_all_infrastructure_checks_use_mock_plans(self):
        infra = Path(__file__).resolve().parent
        workflow = (infra.parent / ".github/workflows/ci.yml").read_text(encoding="utf-8")
        job = workflow.split("\n  infrastructure:\n")[1].split("\n  promotion:\n")[0]
        roots = "service dns"
        loop = job.split(f"for root in {roots}; do")[1].split("done")[0]
        self.assertIn('terraform -chdir="infra/$root" init -backend=false -input=false -lockfile=readonly', loop)
        self.assertIn('terraform -chdir="infra/$root" validate', loop)
        self.assertIn('terraform -chdir="infra/$root" test', loop)
        self.assertNotIn("id-token: write", job)
        for name in roots.split():
            with self.subTest(root=name):
                suite = (infra / name / f"{name}.tftest.hcl").read_text(encoding="utf-8")
                provider = "cloudflare" if name == "dns" else "google"
                lock = (infra / name / ".terraform.lock.hcl").read_text(encoding="utf-8")
                namespace = "cloudflare" if name == "dns" else "hashicorp"
                self.assertIn(f'provider "registry.terraform.io/{namespace}/{provider}"', lock)
                self.assertIn('"h1:', lock)
                self.assertIn('"zh:', lock)
                self.assertTrue(suite.startswith(f'mock_provider "{provider}"'))
                runs = suite.split('\nrun "')[1:]
                self.assertTrue(runs)
                for run in runs:
                    self.assertIn("command = plan", run)
                    self.assertNotIn("command = apply", run)

    def test_course_ci_or_reviewed_release_workflow(self):
        infra = Path(__file__).resolve().parent
        workflow = (infra.parent / ".github/workflows/ci.yml").read_text(encoding="utf-8")
        template = (infra / "ci.release.yml.example").read_text(encoding="utf-8")
        ci_only = template.split("\n  promotion:\n")[0].replace('    tags: ["release/v*"]\n', '').rstrip() + "\n"
        for forbidden in ("id-token:", "google-github-actions/", "terraform -chdir=infra/service apply",
                          "environment: production", "docker push", "tags:", "pull_request_target:"):
            self.assertNotIn(forbidden, ci_only)
        self.assertIn("contents: read", ci_only)
        self.assertIn(workflow, (ci_only, template))

    def test_release_order(self):
        workflow = (Path(__file__).resolve().parent / "ci.release.yml.example").read_text(encoding="utf-8")
        ci, deploy = workflow.split("\n  deploy:\n")
        self.assertIn("pnpm test:e2e", ci.split("\n  image:\n")[0])
        self.assertNotIn("pnpm test:e2e", deploy)
        self.assertIn('tags: ["release/v*"]', ci)
        self.assertIn("github.event.created && !github.event.deleted", deploy)
        self.assertIn("environment: production", deploy)
        self.assertIn("terraform -chdir=infra/service init -input=false -lockfile=readonly", deploy)
        self.assertIn("needs: [quality, image, infrastructure, promotion]", deploy)
        self.assertNotIn("id-token: write", ci)
        self.assertNotIn("terraform -chdir=infra/service apply", ci)
        steps = ["docker build", "google-github-actions/auth", "docker push", "release.py plan",
                 "release.py gate", "terraform -chdir=infra/service apply", "release.py smoke"]
        positions = [deploy.index(step) for step in steps]
        self.assertEqual(positions, sorted(positions))

    @patch.dict("os.environ", {"TF_VAR_project_id": "sample-kitchen", "TF_VAR_region": "us-central1"})
    @patch("release.time.sleep")
    @patch("release.probe", return_value=True)
    @patch("release.command", return_value="new\tnew\tnew\t100\tpinned")
    def test_smoke_requires_matching_revision(self, command, probe, _sleep):
        with patch("builtins.print"):
            smoke("kitchen.example", "pinned")
        probe.assert_any_call("https://api.kitchen.example/health/ready", 403)
        if SERVICE == "web":
            probe.assert_any_call("https://kitchen.example/api/menu", 200, menu=True)
        command.return_value = "new\told\told\t100\tpinned"
        self.assertRaises(SystemExit, smoke, "kitchen.example", "pinned")

    def test_only_main_promotion(self):
        ref = "refs/tags/release/v1.2.3"
        repo = "org/repo"
        pr = dict(merged_at="now", merge_commit_sha="a", base=dict(ref="main"),
                  head=dict(ref="develop", repo=dict(full_name=repo)))
        gate(ref, "a", "a", repo, [pr])
        for bad in ("refs/heads/main", ref + "-rc", "refs/tags/v1.2.3", ref + "/x", ref.replace("v1", "v01")):
            self.assertRaises(SystemExit, gate, bad, "a", "a", repo, [pr])
        self.assertRaises(SystemExit, gate, ref, "a", "b", repo, [pr])
        self.assertRaises(SystemExit, gate, ref, "a", "a", repo, [])
        self.assertRaises(SystemExit, gate, ref, "a", "a", "other/repo", [pr])
        pr["head"]["ref"] = "feature"
        self.assertRaises(SystemExit, gate, ref, "a", "a", repo, [pr])

    def test_deny_replacement_and_wrong_images(self):
        app = dict(project="project", name="kitchen-" + SERVICE, deletion_protection=True,
                   ingress="INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER",
                   template=[dict(service_account=f"kitchen-{SERVICE}@project.iam.gserviceaccount.com",
                                  timeout="300s", max_instance_request_concurrency=40,
                                  containers=[dict(image="pinned")], scaling=[dict(max_instance_count=3)])],
                   traffic=[dict(percent=100, type="TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST")])
        change = dict(actions=["update"], after=app)
        plan = dict(resource_changes=[dict(address="google_cloud_run_v2_service.app", change=change)])
        check_plan(plan, "project", "pinned")
        self.assertRaises(SystemExit, check_plan, plan, "project", "other")
        template = app["template"][0]
        for key, value in (("timeout", "60s"), ("max_instance_request_concurrency", 1)):
            with self.subTest(setting=key), patch.dict(template, {key: value}):
                self.assertRaises(SystemExit, check_plan, plan, "project", "pinned")
        change["actions"] = ["delete", "create"]
        self.assertRaises(SystemExit, check_plan, plan, "project", "pinned")
        change["actions"] = ["no-op"]
        app["ingress"] = "INGRESS_TRAFFIC_ALL"
        self.assertRaises(SystemExit, check_plan, plan, "project", "pinned")

    @patch("release.build_opener")
    def test_no_healthy_fallback_page(self, opener):
        res = opener.return_value.open.return_value.__enter__.return_value
        res.status = 200
        res.read.return_value = b"<html>standby</html>"
        self.assertFalse(probe("https://example.test", 200, True))
        self.assertFalse(probe("https://example.test", 403))
        res.read.return_value = b'{"items":[],"asOf":"2026-01-01T00:00:00Z"}'
        self.assertTrue(probe("https://example.test", 200, True))


if __name__ == "__main__":
    unittest.main()
