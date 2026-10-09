"""Template lifecycle metadata must not require a committed private hostname."""

import importlib.util
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

_ROOT = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location(
    "monorepoctl", _ROOT / ".monorepo/monorepoctl.py"
)
assert _spec is not None and _spec.loader is not None
_controller = importlib.util.module_from_spec(_spec)
sys.modules[_spec.name] = _controller
_spec.loader.exec_module(_controller)
_source_spec = importlib.util.spec_from_file_location(
    "template_sources", _ROOT / ".template-tools/template_sources.py"
)
assert _source_spec is not None and _source_spec.loader is not None
_sources = importlib.util.module_from_spec(_source_spec)
_source_spec.loader.exec_module(_sources)


class TemplateSourcesTest(unittest.TestCase):
    def test_explicit_base_preserves_existing_git_settings(self):
        with patch.dict(
            os.environ,
            {
                "TEMPLATE_GIT_BASE_URL": "https://gitlab.example",
                "CI_SERVER_URL": "https://other.example",
                "GIT_CONFIG_COUNT": "1",
                "GIT_CONFIG_KEY_0": "safe.directory",
                "GIT_CONFIG_VALUE_0": "*",
            },
            clear=True,
        ):
            environment = _sources.source_environment()
            self.assertEqual(environment["GIT_CONFIG_COUNT"], "2")
            self.assertEqual(environment["GIT_CONFIG_VALUE_0"], "*")
            self.assertEqual(
                environment["GIT_CONFIG_KEY_1"], "url.https://gitlab.example/.insteadOf"
            )
            self.assertEqual(environment["GIT_CONFIG_VALUE_1"], "template-factory:")

    def test_ci_server_is_runtime_fallback(self):
        with patch.dict(
            os.environ, {"CI_SERVER_URL": "https://gitlab.example/"}, clear=True
        ):
            environment = _sources.source_environment()
            self.assertEqual(
                environment["GIT_CONFIG_KEY_0"], "url.https://gitlab.example/.insteadOf"
            )

    def test_no_host_or_invalid_base_fails_without_exposing_value(self):
        for value in (
            None,
            "",
            "not-a-url",
            "https://gitlab.example/?key=private",
            "https://gitlab.example/#private",
            "https://" + "private@gitlab.example",
            "https://" + "user:private@gitlab.example",
            "https://gitlab.example/\nprivate",
        ):
            with self.subTest(value=value), patch.dict(os.environ, {}, clear=True):
                if value is not None:
                    os.environ["TEMPLATE_GIT_BASE_URL"] = value
                with self.assertRaises(ValueError) as error:
                    _sources.source_environment()
                self.assertNotIn("private", str(error.exception))

    def test_git_resolves_alias_without_writing_configuration(self):
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            source = base / "group/template.git"
            source.parent.mkdir()
            subprocess.run(
                ["git", "init", "--bare", "--quiet", str(source)], check=True
            )
            config_before = (source / "config").read_bytes()
            with patch.dict(os.environ, {"TEMPLATE_GIT_BASE_URL": base.as_uri()}):
                environment = _sources.source_environment()
                result = subprocess.run(
                    ["git", "ls-remote", "template-factory:group/template.git"],
                    capture_output=True,
                    check=True,
                    env=environment,
                )
            self.assertEqual(result.stdout, b"")
            self.assertEqual((source / "config").read_bytes(), config_before)

    def test_sonar_host_is_not_generated_and_requires_runtime_configuration(self):
        self.assertNotIn(
            "sonar.host.url", (_ROOT / "sonar-project.properties").read_text()
        )
        with (
            patch.dict(os.environ, {}, clear=True),
            self.assertRaisesRegex(_controller.TemplateError, "SONAR_HOST_URL"),
        ):
            _controller.run_sonar()


if __name__ == "__main__":
    unittest.main()
