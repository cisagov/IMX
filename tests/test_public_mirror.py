"""Public mirror checks inspect actual Git bytes and never echo matched content."""

from __future__ import annotations

import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

_SCRIPT = Path(__file__).resolve().parents[1] / ".template-tools" / "public-policy.py"
_SPEC = importlib.util.spec_from_file_location("public_mirror", _SCRIPT)
assert _SPEC is not None and _SPEC.loader is not None
_MODULE = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(_MODULE)
_POLICY_BYTES = (
    Path(__file__).resolve().parents[1] / ".public-policy.toml"
).read_bytes()
_POLICY = _MODULE.Policy(_POLICY_BYTES)


def _content_rules(data: bytes) -> set[str]:
    return _POLICY.rules(data, "")


def _path_rules(path: str, data: bytes) -> set[str]:
    return _POLICY.rules(data, path)


def _private_host() -> str:
    return "service." + "corp"


class ContentTests(unittest.TestCase):
    def test_public_documentation_and_local_development_are_allowed(self) -> None:
        for value in (
            "https://example.com/docs",
            "https://example.com/api/users/me",
            "/users/me",
            "http://localhost:8000/health",
            "http://127.0.0.1:8000/health",
            "http://[::1]:8000/health",
            "https://192.0.2.1/example",
            "https://198.51.100.2/example",
            "https://203.0.113.3/example",
            "https://[2001:db8::4]/example",
            "http://host.docker.internal:9200",
            "application/vnd.dtg.local",
            'import { Home } from "./home/home.component";',
        ):
            with self.subTest(value=value):
                self.assertEqual(_content_rules(value.encode()), set())

    def test_operational_values_are_detected_including_binary_metadata(self) -> None:
        values = {
            "private-host": _private_host(),
            "personal-home-path": "/" + "Users" + "/private-person/checkout",
            "linux-home-path": "/" + "home" + "/private-person/checkout",
            "windows-home-path": "C:" + "\\Users\\private-person\\checkout",
            "numeric-url-host": "https://" + "10.20.30.40" + "/api",
            "url-credentials": "https://"
            + "example-user:example-password@"
            + "example.com/api",
            "environment-api-endpoint": "sample."
            + "execute-api."
            + "us-east-1."
            + "amazonaws.com",
        }
        for rule, value in values.items():
            with self.subTest(rule=rule):
                self.assertTrue(
                    _content_rules(b"\x00\xffmetadata=" + value.encode() + b"\x00"),
                )

    def test_bare_private_suffix_and_email_are_detected(self) -> None:
        for value in (
            "th" + ".ten",
            "release-bot@" + _private_host(),
            "https://service." + "local",
        ):
            self.assertTrue(_content_rules(value.encode()))

    def test_config_defaults_and_comment_only_component_environment_are_allowed(
        self,
    ) -> None:
        for path, data in (
            ("chart/config/config.json", b'{"example": ""}'),
            ("chart/config/env.json", b'{"example": ""}'),
            ("chart/values.yaml", b"secret: ''\n"),
            ("chart/values.schema.json", b"{}"),
            ("env.json.example", b"{}"),
            (".env.example", b"DEVELOPMENT=true\n"),
            ("component/.env", b"# Documentation only\n\n"),
        ):
            self.assertEqual(_path_rules(path, data), set())

    def test_private_configuration_paths_are_rejected_even_without_detectable_secrets(
        self,
    ) -> None:
        for path in (
            ".env",
            ".env.local",
            "component/.env.development.local",
            "root.env",
            "env.json",
            "config.json",
            "server/config.json",
            "client/src/assets/env.json",
            "chart/values.production.yaml",
            "chart/values.production.yml",
            "chart/values.production.json",
            "certificates/ca.crt",
            "certificates/server.key",
        ):
            with self.subTest(path=path):
                self.assertTrue(_path_rules(path, b""))
        self.assertTrue(_path_rules("component/.env", b"VALUE=present\n"))


class GitTests(unittest.TestCase):
    def setUp(self) -> None:
        self._temporary = tempfile.TemporaryDirectory(prefix="public-mirror-test-")
        self.addCleanup(self._temporary.cleanup)
        self._root = Path(self._temporary.name)
        # CI identities must not leak into fixture commits or identity checks.
        self._environment = {
            **os.environ,
            "GIT_CONFIG_NOSYSTEM": "1",
            "GIT_AUTHOR_NAME": "Public Mirror Test",
            "GIT_AUTHOR_EMAIL": "test@example.com",
            "GIT_COMMITTER_NAME": "Public Mirror Test",
            "GIT_COMMITTER_EMAIL": "test@example.com",
        }
        self._git("init", "-q", "-b", "main")
        self._git("config", "user.name", "Public Mirror Test")
        self._git("config", "user.email", "test@example.com")
        self._write("README.md", "Public project.\n")
        self._write(".public-policy.toml", _POLICY_BYTES)
        self._git("add", ".public-policy.toml")
        self._git("add", "README.md")
        self._git("commit", "-qm", "Initial public content")

    def _git(self, *args: str, environment: dict[str, str] | None = None) -> str:
        result = subprocess.run(
            ["git", "-C", str(self._root), *args],
            capture_output=True,
            env={**self._environment, **(environment or {})},
            check=True,
        )
        return result.stdout.decode()

    def _write(self, path: str, value: str | bytes) -> None:
        target = self._root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(value.encode() if isinstance(value, str) else value)

    def _scan(
        self, *args: str, environment: dict[str, str] | None = None
    ) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [sys.executable, str(_SCRIPT), *args],
            cwd=self._root,
            capture_output=True,
            text=True,
            check=False,
            env={**self._environment, **(environment or {})},
        )

    def _assert_private_failure(
        self, result: subprocess.CompletedProcess[str]
    ) -> list[dict[str, str]]:
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertNotIn(_private_host(), result.stdout + result.stderr)
        findings = json.loads(result.stdout)["findings"]
        self.assertTrue(findings)
        self.assertTrue(
            all(set(item) <= {"path", "object", "rule"} for item in findings)
        )
        return findings

    def test_nonignored_new_file_is_scanned_but_ignored_local_configuration_is_not(
        self,
    ) -> None:
        self._write(".gitignore", ".env.local\n")
        self._write(".env.local", _private_host())
        self.assertEqual(self._scan().returncode, 0)
        self._write("new.txt", _private_host())
        self._assert_private_failure(self._scan())

    def test_staged_bytes_cannot_be_hidden_by_clean_working_tree(self) -> None:
        self._write("README.md", _private_host())
        self._git("add", "README.md")
        self._write("README.md", "Public content again.\n")
        self.assertEqual(self._scan().returncode, 0)
        self._assert_private_failure(self._scan("--staged"))

    def test_changed_index_is_fast_and_full_index_checks_existing_files(
        self,
    ) -> None:
        self._write("README.md", _private_host())
        self._git("add", "README.md")
        self._git("commit", "-qm", "Existing content")
        self.assertEqual(self._scan("--staged").returncode, 0)
        self._assert_private_failure(self._scan("--index"))
        self._write("README.md", "Public content.\n")
        self._write(".gitignore", ".env.local\n")
        self._write(".env.local", "")
        self._git("add", "README.md", ".gitignore")
        self._git("add", "-f", ".env.local")
        findings = self._assert_private_failure(self._scan("--staged"))
        self.assertIn(
            "runtime-environment-file", {finding["rule"] for finding in findings}
        )

    def test_deleted_working_tree_file_and_staged_deletion_are_not_read(self) -> None:
        self._git("rm", "-q", "README.md")
        self.assertEqual(self._scan().returncode, 0)
        self.assertEqual(self._scan("--staged").returncode, 0)

    def test_binary_bytes_and_symlink_targets_are_scanned(self) -> None:
        self._write("image.bin", b"\x00metadata:" + _private_host().encode())
        self._assert_private_failure(self._scan())
        (self._root / "image.bin").unlink()
        (self._root / "link").symlink_to("/" + "Users" + "/private-person/file")
        findings = self._assert_private_failure(self._scan())
        self.assertIn("configured-content", {finding["rule"] for finding in findings})

    def test_history_finds_removed_content_on_another_branch(self) -> None:
        self._git("checkout", "-qb", "old-content")
        self._write("removed.txt", _private_host())
        self._git("add", "removed.txt")
        self._git("commit", "-qm", "Old content")
        self._git("rm", "-q", "removed.txt")
        self._git("commit", "-qm", "Remove old content")
        self._git("checkout", "-q", "main")
        self.assertEqual(self._scan().returncode, 0)
        findings = self._assert_private_failure(self._scan("--history"))
        self.assertTrue(any(item.get("path") == "removed.txt" for item in findings))

    def test_history_rejects_shallow_clone_instead_of_certifying_partial_history(
        self,
    ) -> None:
        clone = tempfile.TemporaryDirectory(prefix="public-mirror-shallow-")
        self.addCleanup(clone.cleanup)
        self._git("clone", "--quiet", "--depth", "1", self._root.as_uri(), clone.name)
        self._root = Path(clone.name)
        result = self._scan("--history")
        self.assertEqual(result.returncode, 2)
        self.assertIn("shallow", result.stderr)
        self.assertNotIn("passed", result.stdout)
        self.assertEqual(self._scan().returncode, 0)

    def test_history_checks_commit_message_author_and_committer(self) -> None:
        identity = "bot@" + _private_host()
        self._git(
            "commit",
            "--allow-empty",
            "-qm",
            "Internal link: " + _private_host(),
            environment={"GIT_AUTHOR_EMAIL": identity, "GIT_COMMITTER_EMAIL": identity},
        )
        commit = self._git("rev-parse", "HEAD").strip()
        findings = self._assert_private_failure(self._scan("--history"))
        self.assertTrue(
            any(
                item.get("object") == commit and "path" not in item for item in findings
            )
        )

    def test_history_checks_annotated_tag_message_and_tagger(self) -> None:
        self._git(
            "tag",
            "-a",
            "reviewed-release",
            "-m",
            "Endpoint: " + _private_host(),
            environment={"GIT_COMMITTER_EMAIL": "bot@" + _private_host()},
        )
        tag = self._git("rev-parse", "refs/tags/reviewed-release").strip()
        findings = self._assert_private_failure(self._scan("--history"))
        self.assertTrue(
            any(item.get("object") == tag and "path" not in item for item in findings)
        )

    def test_history_checks_all_paths_for_identical_blob_contents(self) -> None:
        self._write("public.json", "{}")
        self._git("add", "public.json")
        self._git("commit", "-qm", "Public configuration")
        self._write("env.json", "{}")
        self._git("add", "env.json")
        self._git("commit", "-qm", "Private configuration path")
        self._git("rm", "-q", "env.json")
        self._git("commit", "-qm", "Remove private configuration")
        findings = self._assert_private_failure(self._scan("--history"))
        self.assertTrue(any(item.get("path") == "env.json" for item in findings))

    def test_commit_message_mode_rejects_private_links_without_printing_message(
        self,
    ) -> None:
        self._write(
            "message.txt", "Update endpoint https://" + _private_host() + "/api"
        )
        findings = self._assert_private_failure(self._scan("--message", "message.txt"))
        self.assertEqual({item["path"] for item in findings}, {"commit-message"})
        self._write("message.txt", "Update public documentation")
        self.assertEqual(self._scan("--message", "message.txt").returncode, 0)

    def test_commit_message_mode_checks_effective_author_and_committer_identities(
        self,
    ) -> None:
        self._write("message.txt", "Update public documentation")
        for variable, label in (
            ("GIT_AUTHOR_EMAIL", "commit-author"),
            ("GIT_COMMITTER_EMAIL", "commit-committer"),
        ):
            with self.subTest(variable=variable):
                identity = "release-bot@" + _private_host()
                result = self._scan(
                    "--message", "message.txt", environment={variable: identity}
                )
                findings = self._assert_private_failure(result)
                self.assertNotIn(identity, result.stdout + result.stderr)
                self.assertEqual({item["path"] for item in findings}, {label})


if __name__ == "__main__":
    unittest.main()
