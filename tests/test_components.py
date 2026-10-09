"""The browser and API are the only application build/deployment units."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import tomllib
import unittest
from pathlib import Path

_ROOT = Path(__file__).resolve().parents[1]
_DOCKER = shutil.which("docker")


def _compose_config(*files: str) -> dict:
    # Use Compose's YAML parser, including its merge tags. This command does not
    # contact the daemon, load local env files or interpolate runtime secrets.
    command = [_DOCKER or "docker", "compose", "--env-file", "/dev/null"]
    for file in files:
        command.extend(["-f", str(_ROOT / file)])
    command.extend(
        ["config", "--format", "json", "--no-env-resolution", "--no-interpolate"]
    )
    result = subprocess.run(
        command, cwd=_ROOT, capture_output=True, text=True, check=True
    )
    return json.loads(result.stdout)


class ComponentTopologyTests(unittest.TestCase):
    def test_manifest_registers_only_client_and_server(self) -> None:
        manifest = tomllib.loads((_ROOT / ".monorepo/manifest.toml").read_text())
        self.assertEqual(manifest["repository_delivery"], "container")
        components = manifest["components"]
        self.assertEqual(
            [(entry["id"], entry["path"]) for entry in components],
            [("client", "client"), ("server", "server")],
        )
        for component in components:
            self.assertEqual(component["delivery"], "container")
            self.assertTrue((_ROOT / component["path"] / "Dockerfile").is_file())

    @unittest.skipUnless(_DOCKER, "Docker Compose is required to parse Compose YAML")
    def test_compose_build_contexts_match_current_components(self) -> None:
        services = _compose_config("compose.yaml")["services"]
        self.assertEqual(set(services), {"client", "server"})
        for name, service in services.items():
            self.assertEqual(Path(service["build"]["context"]), _ROOT / name)

    def test_ci_build_contexts_and_image_names_match_current_components(self) -> None:
        ci = (_ROOT / ".gitlab/ci/generated.yml").read_text()
        self.assertEqual(
            set(re.findall(r"(?m)^      (?:context|service): (.+)$", ci)),
            {"client", "server"},
        )
        self.assertEqual(
            re.findall(r"(?m)^      image_name: (.+)$", ci), ["client", "server"]
        )

    @unittest.skipUnless(
        _DOCKER, "Docker Compose is required to verify deployment topology"
    )
    def test_compose_variants_use_current_services_and_api_mount(self) -> None:
        variants = (
            (
                ["compose.yaml", "compose.override.yaml"],
                {"client", "server", "opensearch", "dashboards"},
            ),
            (
                ["docker-compose.elasticsearch.yml"],
                {"client", "server", "elasticsearch"},
            ),
        )
        for files, expected in variants:
            with self.subTest(files=files):
                services = _compose_config(*files)["services"]
                self.assertEqual(set(services), expected)
                self.assertEqual(services["client"]["image"], "client:dev")
                self.assertEqual(services["server"]["image"], "server:dev")
                self.assertIn("server", services["client"]["depends_on"])
                self.assertEqual(
                    services["server"]["environment"]["CONFIG_PATH"], "/app/config.json"
                )
                mounts = {entry["target"] for entry in services["server"]["volumes"]}
                self.assertIn("/app/config.json", mounts)


if __name__ == "__main__":
    unittest.main()
