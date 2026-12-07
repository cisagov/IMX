"""Verify chart boundaries, workload security, and deployment contracts."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import tarfile
import tempfile
import unittest
from pathlib import Path

_ROOT = Path(__file__).resolve().parents[1]
_CHART = _ROOT / "chart"
_HELM = shutil.which("helm")


@unittest.skipUnless(_HELM, "Helm is required to verify chart rendering and packaging")
class PublicChartTests(unittest.TestCase):
    def _render(
        self,
        create: bool | str | None = None,
        database: str | None = None,
        namespace: str = "imx-test",
        extra_values: dict[str, dict[str, bool | str]] | None = None,
    ) -> str:
        with tempfile.TemporaryDirectory() as directory:
            command = [
                _HELM or "helm",
                "template",
                "imx",
                str(_CHART),
                "--namespace",
                namespace,
            ]
            overrides: dict[str, dict[str, bool | str]] = {
                section: dict(entries)
                for section, entries in (extra_values or {}).items()
            }
            if create is not None:
                overrides.setdefault("secrets", {})["create"] = create
            if database is not None:
                overrides.setdefault("server", {})["database"] = database
            if overrides:
                values = Path(directory) / "values.json"
                values.write_text(json.dumps(overrides))
                command.extend(["--values", str(values)])
            return subprocess.run(
                command, check=True, capture_output=True, text=True
            ).stdout

    @staticmethod
    def _in_cluster_database_values(database: str) -> dict[str, dict[str, bool | str]]:
        if database == "elasticsearch":
            return {"elastic": {"enabled": True}, "kibana": {"enabled": True}}
        return {"opensearch": {"enabled": True}, "dashboard": {"enabled": True}}

    def _assert_external_configuration(self, rendered: str) -> None:
        self.assertNotRegex(rendered, r"(?m)^kind: (Secret|ConfigMap)$")
        self.assertIn("name: imx-secrets", rendered)
        self.assertIn("secretName: imx-config", rendered)
        self.assertIn("name: regcred", rendered)

    def test_defaults_reference_operations_owned_resources(self) -> None:
        self._assert_external_configuration(self._render())

    def test_false_does_not_create_configuration(self) -> None:
        self._assert_external_configuration(self._render(False))

    def test_opt_in_creates_configuration_with_every_referenced_secret_key(
        self,
    ) -> None:
        for create, database in (
            (True, "elasticsearch"),
            (True, "opensearch"),
            ("true", "elasticsearch"),
            ("true", "opensearch"),
        ):
            with self.subTest(create=create, database=database):
                rendered = self._render(
                    create,
                    database,
                    extra_values=self._in_cluster_database_values(database),
                )
                resources = rendered.split("\n---\n")
                secrets = [
                    item
                    for item in resources
                    if "\nkind: Secret\n" in item and "name: imx-secrets" in item
                ]
                self.assertEqual(len(secrets), 1)
                self.assertIn("name: imx-secrets", secrets[0])
                keys = set(re.findall(r"(?m)^  ([A-Z_]+):", secrets[0]))
                references = set(
                    re.findall(
                        r"secretKeyRef:\s+name: imx-secrets\s+key: ([A-Z_]+)",
                        rendered,
                    )
                )
                self.assertTrue(references)
                self.assertFalse(references - keys)
                self.assertTrue(
                    {"BASIC_PASS", "OIDC_CLIENT_SECRET", "OIDC_SESSION_SECRET"} <= keys
                )
                configs = [
                    item
                    for item in resources
                    if "\nkind: Secret\n" in item and "name: imx-config" in item
                ]
                self.assertEqual(len(configs), 1)
                self.assertIn("name: imx-config", configs[0])
                self.assertIn("  config.json:", configs[0])

    def test_config_is_mounted_only_in_the_api_and_probes_use_health_routes(
        self,
    ) -> None:
        rendered = self._render()
        deployments = [
            item for item in rendered.split("\n---\n") if "\nkind: Deployment\n" in item
        ]
        server = next(item for item in deployments if "name: server\n" in item)
        client = next(item for item in deployments if "name: client\n" in item)
        self.assertIn("mountPath: /app/config.json", server)
        self.assertIn("readOnly: true", server)
        self.assertIn("name: AUTH_MODE", server)
        self.assertIn("/health/live", server)
        self.assertIn("/health/ready", server)
        self.assertNotIn("config.json", client)
        self.assertNotIn("env.json", client)
        self.assertIn("name: OIDC_SESSION_SECRET", client)
        self.assertIn("mountPath: /etc/nginx/conf.d", client)
        self.assertRegex(
            client, r"livenessProbe:\s+httpGet:\s+path: /healthz\s+port: 8000"
        )
        self.assertRegex(
            client, r"readinessProbe:\s+httpGet:\s+path: /healthz\s+port: 8000"
        )

    def test_application_services_and_images_use_consolidated_names(self) -> None:
        rendered = self._render()
        for kind in ("Service", "Deployment"):
            resources = [
                item
                for item in rendered.split("\n---\n")
                if f"\nkind: {kind}\n" in item
            ]
            names = {
                re.search(r"(?m)^  name: (.+)$", item).group(1) for item in resources
            }
            self.assertEqual(names, {"client", "server", "opensearch", "dashboards"})
        self.assertIn('image: "client:v4.24.0"', rendered)
        self.assertIn('image: "server:v4.24.0"', rendered)

    def test_both_database_variants_harden_every_workload_without_pinning_uids(
        self,
    ) -> None:
        for database in ("opensearch", "elasticsearch"):
            with self.subTest(database=database):
                rendered = self._render(
                    database=database,
                    namespace="security-test",
                    extra_values=self._in_cluster_database_values(database),
                )
                resources = [
                    item for item in rendered.split("\n---\n") if "\nkind:" in item
                ]
                for resource in resources:
                    self.assertIn("  namespace: security-test\n", resource)
                deployments = [
                    item for item in resources if "\nkind: Deployment\n" in item
                ]
                self.assertEqual(len(deployments), 4)
                for deployment in deployments:
                    self.assertIn("automountServiceAccountToken: false", deployment)
                    self.assertIn("runAsNonRoot: true", deployment)
                    self.assertIn("type: RuntimeDefault", deployment)
                    self.assertIn("allowPrivilegeEscalation: false", deployment)
                    self.assertRegex(deployment, r"drop:\s+- ALL")
                    self.assertNotRegex(deployment, r"runAs(User|Group):|fsGroup:")
                    self.assertRegex(deployment, r"requests:\s+cpu: [^\n]+\s+memory:")
                    self.assertRegex(deployment, r"limits:\s+cpu:")
                readonly_workloads = ["client", "server"]
                if database == "elasticsearch":
                    readonly_workloads.append("kibana")
                for name in readonly_workloads:
                    deployment = next(
                        item for item in deployments if f"  name: {name}\n" in item
                    )
                    self.assertIn("readOnlyRootFilesystem: true", deployment)
                    self.assertIn("mountPath: /tmp", deployment)
                    self.assertIn("sizeLimit:", deployment)

    def test_database_storage_mount_matches_the_image_data_directory(self) -> None:
        for database in ("opensearch", "elasticsearch"):
            with self.subTest(database=database):
                rendered = self._render(
                    database=database,
                    extra_values=self._in_cluster_database_values(database),
                )
                self.assertIn(f"mountPath: /usr/share/{database}/data", rendered)
                self.assertNotIn("opensearchsearch", rendered)
                self.assertIn("kind: PersistentVolumeClaim", rendered)
                self.assertIn("mountPath: /opt/snapshots", rendered)

    def test_external_database_conditionals_omit_disabled_workloads(self) -> None:
        cases = (
            (
                "opensearch",
                {"opensearch": {"enabled": False}, "dashboard": {"enabled": False}},
                {"client", "server"},
            ),
            (
                "opensearch",
                {"opensearch": {"enabled": False}, "dashboard": {"enabled": True}},
                {"client", "server", "dashboards"},
            ),
            (
                "elasticsearch",
                None,
                {"client", "server"},
            ),
            (
                "elasticsearch",
                {"elastic": {"enabled": True}, "kibana": {"enabled": False}},
                {"client", "server", "elasticsearch"},
            ),
        )
        for database, extra_values, expected_names in cases:
            with self.subTest(database=database, extra_values=extra_values):
                rendered = self._render(database=database, extra_values=extra_values)
                for kind in ("Service", "Deployment"):
                    resources = [
                        item
                        for item in rendered.split("\n---\n")
                        if f"\nkind: {kind}\n" in item
                    ]
                    names = {
                        re.search(r"(?m)^  name: (.+)$", item).group(1)
                        for item in resources
                    }
                    self.assertEqual(names, expected_names)
                if "opensearch" in expected_names or "elasticsearch" in expected_names:
                    self.assertIn("kind: PersistentVolumeClaim", rendered)
                else:
                    self.assertNotIn("kind: PersistentVolumeClaim", rendered)

    def test_chart_package_excludes_local_values_and_credentials(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            temporary = Path(directory)
            chart = temporary / "chart"
            shutil.copytree(_CHART, chart)
            private_files = (
                "values.dev.yaml",
                "values.prod.yml",
                "values.testing.local.yaml",
                "values.local.json",
                ".env",
                ".env.local",
                "config/env.local.json",
                "config/env.private.json",
                "client.pem",
                "client.key",
                "certificate.p12",
                "certificate.pfx",
            )
            for name in private_files:
                (chart / name).write_text("unit-test-private-placeholder\n")
            subprocess.run(
                [
                    _HELM or "helm",
                    "package",
                    str(chart),
                    "--destination",
                    str(temporary),
                ],
                check=True,
                capture_output=True,
                text=True,
            )
            archives = list(temporary.glob("*.tgz"))
            self.assertEqual(len(archives), 1)
            with tarfile.open(archives[0]) as archive:
                members = set(archive.getnames())
                for name in private_files:
                    self.assertNotIn(f"imx/{name}", members)
                self.assertIn("imx/values.yaml", members)
                self.assertIn("imx/config/config.json", members)
                self.assertIn("imx/templates/server.yaml", members)


if __name__ == "__main__":
    unittest.main()
