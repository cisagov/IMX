"""Scheduled template updates must stay on their selected branch."""

import contextlib
import importlib.util
import io
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit, urlunsplit


_ROOT = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location(
    "scheduled_template_update", _ROOT / ".template-tools/template-update.py"
)
assert _spec is not None and _spec.loader is not None
_helper = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_helper)


class TemplateUpdateAutomationTest(unittest.TestCase):
    def setUp(self):
        self.server = urlunsplit(("https", "gitlab.example", "", "", ""))
        self.environment = patch.dict(
            os.environ,
            {
                "CI_SERVER_URL": self.server,
                "CI_API_V4_URL": self.server + "/api/v4",
                "CI_PROJECT_ID": "17",
                "CI_PROJECT_PATH": "group/project",
                "CI_DEFAULT_BRANCH": "main",
                "CI_COMMIT_BRANCH": "beta-clean",
                "CI_PIPELINE_ID": "100",
                "TEMPLATE_UPDATE_TOKEN": "fixture-token",
            },
            clear=True,
        )
        self.environment.start()
        self.addCleanup(self.environment.stop)

    def merge_request(self, target, iid):
        return {
            "iid": iid,
            "source_project_id": 17,
            "source_branch": "automation/template-update-99",
            "target_branch": target,
            "web_url": self.server + f"/group/project/-/merge_requests/{iid}",
        }

    def test_preflight_uses_selected_branch_and_prints_relative_reference(self):
        requests = []

        def respond(request):
            requests.append(request)
            return [self.merge_request("main", 1), self.merge_request("beta-clean", 2)]

        output = io.StringIO()
        with (
            patch.object(_helper, "request_json", side_effect=respond),
            patch.object(sys, "argv", ["template-update.py", "preflight"]),
            contextlib.redirect_stdout(output),
        ):
            self.assertEqual(_helper.main(), _helper.ALREADY_OPEN)
        query = parse_qs(urlsplit(requests[0].full_url).query)
        self.assertEqual(query["target_branch"], ["beta-clean"])
        self.assertIn("group/project!2", output.getvalue())
        self.assertNotIn(self.server, output.getvalue())
        self.assertNotIn("fixture-token", output.getvalue())

    def test_creation_uses_same_selected_target_and_does_not_print_api_response(self):
        requests = []

        def respond(request):
            requests.append(request)
            return self.merge_request("beta-clean", 3)

        output = io.StringIO()
        with (
            patch.object(_helper, "request_json", side_effect=respond),
            patch.object(sys, "argv", ["template-update.py", "create-mr"]),
            contextlib.redirect_stdout(output),
        ):
            self.assertEqual(_helper.main(), 0)
        self.assertEqual(requests[0].get_method(), "POST")
        payload = parse_qs(requests[0].data.decode())
        self.assertEqual(payload["target_branch"], ["beta-clean"])
        self.assertEqual(payload["source_branch"], [_helper.update_branch()])
        self.assertEqual(output.getvalue(), "Template update proposed: group/project!3\n")

    def test_invalid_branch_never_contacts_gitlab(self):
        for branch in ("", "-bad", "bad\nbranch", "refs/heads/../main"):
            with (
                self.subTest(branch=branch),
                patch.dict(os.environ, {"CI_COMMIT_BRANCH": branch}),
                patch.object(_helper, "request_json") as request,
            ):
                with self.assertRaises(_helper.UpdateError):
                    _helper.open_update()
                request.assert_not_called()

    def test_proposal_branches_distinguish_targets_with_equal_slugs(self):
        with patch.dict(os.environ, {"CI_COMMIT_BRANCH": "release/a"}):
            first = _helper.update_branch()
        with patch.dict(os.environ, {"CI_COMMIT_BRANCH": "release-a"}):
            second = _helper.update_branch()
        self.assertNotEqual(first, second)

    def test_scheduled_pipeline_inherits_its_runtime_image(self):
        pipeline = (_ROOT / ".gitlab/ci/template-update.yml").read_text()
        self.assertIn("image: $MISE_CI_IMAGE", pipeline)
        self.assertNotIn("MISE_CI_IMAGE:", pipeline)


if __name__ == "__main__":
    unittest.main()
