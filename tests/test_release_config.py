"""IMX uses shared public release behavior without private runtime settings."""

from __future__ import annotations

import ast
import json
import os
import subprocess
import sys
import tempfile
import tomllib
import unittest
from pathlib import Path

_ROOT = Path(__file__).resolve().parents[1]


class ReleasePrivacyTests(unittest.TestCase):
    def test_release_uses_shared_preset_with_native_link_free_notes(self) -> None:
        self.assertEqual(
            json.loads((_ROOT / ".releaserc.json").read_text()),
            {
                "extends": "/etc/semantic-release/base.json",
                "linkCompare": False,
                "linkReferences": False,
            },
        )
        ci = (_ROOT / ".gitlab/ci/generated.yml").read_text()
        self.assertNotIn("/etc/semantic-release/public.json", ci)
        config = tomllib.loads((_ROOT / ".monorepo/config.toml").read_text())
        self.assertIn(
            f"{config['ci_component_project']}/semantic-release@{config['ci_component_version']}",
            ci,
        )

    def test_publication_scan_remains_shared_and_separate_from_credentials(
        self,
    ) -> None:
        ci = (_ROOT / ".gitlab-ci.yml").read_text()
        config = tomllib.loads((_ROOT / ".monorepo/config.toml").read_text())
        version = config["ci_component_version"]
        self.assertEqual(ci.count(f"/security-public-content@{version}"), 1)
        generated = (_ROOT / ".gitlab/ci/generated.yml").read_text()
        self.assertIn(f"/security-secrets-betterleaks@{version}", generated)
        self.assertIn(f"/security-secrets-history@{version}", generated)
        self.assertFalse((_ROOT / ".template-tools/public-policy.py").exists())
        policy = tomllib.loads((_ROOT / ".betterleaks.toml").read_text())
        self.assertTrue(policy["extend"]["useDefault"])
        self.assertNotIn("allowlists", policy)
        self.assertEqual(len(policy["rules"]), 1)
        self.assertEqual(policy["rules"][0]["id"], "generic-api-key")
        self.assertEqual(policy["rules"][0]["allowlists"][0]["condition"], "AND")

    def test_application_does_not_replace_shared_release_job(self) -> None:
        ci = (_ROOT / ".gitlab-ci.yml").read_text()
        self.assertNotIn("\nsemantic-release:\n", ci)
        self.assertNotIn("example.invalid", ci)
        self.assertNotIn("GIT_AUTHOR_EMAIL:", ci)
        self.assertNotIn("GIT_COMMITTER_EMAIL:", ci)

    def test_template_update_requires_and_preserves_configured_identity(self) -> None:
        text = (_ROOT / ".gitlab/ci/template-update.yml").read_text()
        self.assertNotIn("example.invalid", text)
        self.assertNotRegex(text, r"(?m)^\s+GIT_AUTHOR_EMAIL:")
        self.assertNotRegex(text, r"(?m)^\s+GIT_COMMITTER_EMAIL:")
        guards = [
            ast.literal_eval(line.strip()[2:])
            for line in text.splitlines()
            if line.strip().startswith("- '") and "Configure a verified bot" in line
        ]
        self.assertEqual(len(guards), 2)
        command = (
            "\n".join(guards)
            + '\nprintf "%s\\n" "$GIT_AUTHOR_EMAIL" "$GIT_COMMITTER_EMAIL"'
        )
        identity = {
            "GIT_AUTHOR_EMAIL": "author@example.com",
            "GIT_COMMITTER_EMAIL": "committer@example.com",
        }
        result = subprocess.run(
            ["/bin/sh", "-eu", "-c", command],
            env=identity,
            capture_output=True,
            text=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.splitlines(), list(identity.values()))
        for missing in identity:
            environment = {
                key: value for key, value in identity.items() if key != missing
            }
            result = subprocess.run(
                ["/bin/sh", "-eu", "-c", command],
                env=environment,
                capture_output=True,
                text=True,
            )
            self.assertNotEqual(result.returncode, 0)

    def test_release_info_reads_the_tagged_changelog_without_modifying_git(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)

            def git(*args: str) -> str:
                return subprocess.check_output(
                    ["git", *args], cwd=root, text=True
                ).strip()

            git("init", "-q", "-b", "main")
            git("config", "user.name", "Release Test")
            git("config", "user.email", "release-test@example.com")
            notes = "# 1.2.3\n\nPublic release notes.\n\n# 1.2.2\n\nOlder release.\n"
            (root / "CHANGELOG.md").write_text(notes)
            git("add", "CHANGELOG.md")
            git(
                "-c",
                "core.hooksPath=/dev/null",
                "commit",
                "-qm",
                "chore: release fixture",
            )
            git("tag", "v1.2.3")
            commit = git("rev-parse", "HEAD")
            (root / "CHANGELOG.md").write_text("Uncommitted later notes.\n")
            before = git("status", "--porcelain")
            environment = {
                key: value
                for key, value in os.environ.items()
                if not key.startswith(("CI_", "GITLAB_", "TEMPLATE_"))
            }
            result = subprocess.run(
                [
                    sys.executable,
                    str(_ROOT / "scripts/release_info.py"),
                    "v1.2.3",
                ],
                cwd=root,
                env=environment,
                capture_output=True,
                text=True,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            info = json.loads(result.stdout)
            self.assertEqual(
                info,
                {
                    "schema_version": 1,
                    "tag": "v1.2.3",
                    "commit": commit,
                    "version": "1.2.3",
                    "notes": "# 1.2.3\n\nPublic release notes.\n",
                },
            )
            self.assertEqual(git("status", "--porcelain"), before)
            self.assertEqual(git("tag", "--list"), "v1.2.3")


if __name__ == "__main__":
    unittest.main()
