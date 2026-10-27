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


class TemplateSourcesTest(unittest.TestCase):
    def test_native_git_alias_resolves_without_repository_configuration(self):
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            source = base / "group/template.git"
            source.parent.mkdir()
            environment = {
                **os.environ,
                "GIT_CONFIG_GLOBAL": str(base / "user.gitconfig"),
                "GIT_CONFIG_NOSYSTEM": "1",
            }
            subprocess.run(
                ["git", "init", "--bare", "--quiet", str(source)],
                check=True,
                env=environment,
            )
            config_before = (source / "config").read_bytes()
            subprocess.run(
                [
                    "git",
                    "config",
                    "--global",
                    f"url.{base.as_uri()}/.insteadOf",
                    "template-factory:",
                ],
                check=True,
                env=environment,
            )
            working_directory = base / "checkout"
            working_directory.mkdir()
            result = subprocess.run(
                ["git", "ls-remote", "template-factory:group/template.git"],
                cwd=working_directory,
                capture_output=True,
                check=True,
                env=environment,
            )
            self.assertEqual(result.stdout, b"")
            self.assertEqual((source / "config").read_bytes(), config_before)
            self.assertIn(
                'git config --global "url.${CI_SERVER_URL}/.insteadOf" "template-factory:"',
                (_ROOT / ".gitlab/ci/template-update.yml").read_text(),
            )

    def test_sonar_host_is_not_generated_and_requires_runtime_configuration(self):
        self.assertNotIn(
            "sonar.host.url", (_ROOT / "sonar-project.properties").read_text()
        )
        with (
            patch.dict(os.environ, {}, clear=True),
            self.assertRaisesRegex(_controller.TemplateError, "SONAR_HOST_URL"),
        ):
            _controller.run_sonar()

    def test_sonar_uses_native_python_versions_from_components(self):
        config = _controller.load_config()
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            components = []
            for name, version in (
                ("api", '"3.14.8"'),
                ("worker", '{ version = "3.13" }'),
                ("cli", '"3.14"'),
            ):
                directory = root / name
                directory.mkdir()
                (directory / "mise.toml").write_text(f"[tools]\npython = {version}\n")
                components.append(
                    _controller.Component(name, name, "python", "none", "source")
                )
            manifest = _controller.Manifest("example", "source", components)
            with patch.object(_controller, "ROOT", root):
                _controller.write_sonar(manifest, config)
                self.assertIn(
                    "sonar.python.version=3.14,3.13\n",
                    (root / "sonar-project.properties").read_text(),
                )
                manifest.components = []
                _controller.write_sonar(manifest, config)
                self.assertNotIn(
                    "sonar.python.version",
                    (root / "sonar-project.properties").read_text(),
                )


if __name__ == "__main__":
    unittest.main()
