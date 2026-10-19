"""The browser and API are the only application build/deployment units."""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tempfile
import tomllib
import unittest
from pathlib import Path

_ROOT = Path(__file__).resolve().parents[1]
_DOCKER = shutil.which("docker")


def _compose_config(*files: str) -> dict:
    # Use Compose's YAML parser. This command does not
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
    def test_browser_oidc_rejects_insecure_endpoints_before_startup(self) -> None:
        for name in ("OIDC_ISSUER", "OIDC_REDIRECT_URI"):
            for value in ("", "http://issuer.invalid", "//issuer.invalid"):
                with self.subTest(setting=name, value=value):
                    environment = {
                        "OIDC_ENABLE": "true",
                        "OIDC_ISSUER": "https://issuer.invalid",
                        "OIDC_REDIRECT_URI": "https://app.invalid",
                        name: value,
                    }
                    result = subprocess.run(
                        ["bash", str(_ROOT / "client/entrypoint.sh")],
                        env=environment,
                        capture_output=True,
                        text=True,
                        check=False,
                    )
                    self.assertEqual(result.returncode, 1)
                    self.assertIn(f"{name} must use HTTPS", result.stderr)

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
        application = {
            name: service for name, service in services.items() if "build" in service
        }
        self.assertEqual(set(application), {"client", "server"})
        for name, service in application.items():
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
                ["compose.yaml"],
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
                mounts = {
                    entry["target"]: entry for entry in services["server"]["volumes"]
                }
                config = mounts["/app/config.json"]
                self.assertTrue(config["read_only"])
                self.assertFalse(config["bind"]["create_host_path"])
                for service in services.values():
                    for port in service.get("ports", []):
                        self.assertEqual(port["host_ip"], "127.0.0.1")

    @unittest.skipUnless(_DOCKER, "Docker Compose is required to verify local defaults")
    def test_default_stack_keeps_reload_and_existing_database_volume(self) -> None:
        config = _compose_config("compose.yaml")
        services = config["services"]
        self.assertFalse((_ROOT / "compose.override.yaml").exists())
        self.assertEqual(services["client"]["build"]["target"], "prod")
        self.assertNotIn("volumes", services["client"])
        self.assertEqual(services["server"]["build"]["target"], "dev")
        mounts = {entry["target"]: entry for entry in services["server"]["volumes"]}
        self.assertEqual(Path(mounts["/app"]["source"]), _ROOT / "server")
        self.assertEqual(mounts["/app/.venv"]["type"], "volume")
        self.assertIn("imx-os-data", config["volumes"])
        opensearch = services["opensearch"]["environment"]
        self.assertEqual(opensearch["DISABLE_INSTALL_DEMO_CONFIG"], "true")
        self.assertEqual(opensearch["DISABLE_SECURITY_PLUGIN"], "true")
        self.assertNotIn("OPENSEARCH_INITIAL_ADMIN_PASSWORD", opensearch)

    @unittest.skipUnless(
        _DOCKER, "Docker Compose is required to resolve local configuration"
    )
    def test_compose_defaults_and_private_overrides_without_personal_files(
        self,
    ) -> None:
        for filename, overrides in (
            ("compose.yaml", False),
            ("compose.yaml", True),
            ("docker-compose.elasticsearch.yml", True),
        ):
            with (
                self.subTest(file=filename, overrides=overrides),
                tempfile.TemporaryDirectory() as directory,
            ):
                root = Path(directory).resolve()
                for source in (filename, ".env", "config.json.example"):
                    shutil.copyfile(_ROOT / source, root / source)
                env_files = [".env"]
                if overrides:
                    (root / ".env.local").write_text(
                        "AUTH_MODE=oidc\nOIDC_CLIENT_SECRET=test-only\n"
                        "DB_PASS=test-only\nDB_URL=http://wrong-host:9200\n"
                        "CONFIG_PATH=/wrong/config.json\nIMX_CONFIG_FILE=./config.json\n"
                    )
                    (root / "config.json").write_text("{}\n")
                    env_files.append(".env.local")
                command = [_DOCKER, "compose"]
                for file in env_files:
                    command.extend(["--env-file", file])
                command.extend(["-f", filename, "config", "--format", "json"])
                env = {
                    key: value
                    for key, value in os.environ.items()
                    if key not in {"DB_PASS", "IMX_CONFIG_FILE"}
                }
                result = subprocess.run(
                    command,
                    cwd=root,
                    env=env,
                    capture_output=True,
                    text=True,
                    check=True,
                )
                config = json.loads(result.stdout)
                services = config["services"]
                server = services["server"]
                database = (
                    "elasticsearch" if "elasticsearch" in services else "opensearch"
                )
                self.assertEqual(
                    server["environment"]["DB_URL"].rstrip("/"),
                    f"http://{database}:9200",
                )
                self.assertEqual(
                    server["environment"]["CONFIG_PATH"], "/app/config.json"
                )
                self.assertEqual(
                    server["environment"]["AUTH_MODE"], "oidc" if overrides else "none"
                )
                mounts = {entry["target"]: entry for entry in server["volumes"]}
                selected = "config.json" if overrides else "config.json.example"
                self.assertEqual(
                    Path(mounts["/app/config.json"]["source"]), root / selected
                )
                self.assertFalse(
                    mounts["/app/config.json"]["bind"].get("create_host_path", False)
                )
                if overrides:
                    self.assertEqual(
                        services["client"]["environment"]["OIDC_CLIENT_SECRET"],
                        "test-only",
                    )
                    self.assertEqual(server["environment"]["DB_PASS"], "test-only")
                else:
                    self.assertFalse((root / ".env.local").exists())
                    self.assertFalse((root / "config.json").exists())
                if database == "elasticsearch":
                    self.assertIn("imx-data", config["volumes"])
                    self.assertEqual(
                        services[database]["environment"]["ELASTIC_PASSWORD"],
                        "test-only",
                    )


if __name__ == "__main__":
    unittest.main()
