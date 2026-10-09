#!/usr/bin/env python3
"""Monorepo component and integration control."""

from __future__ import annotations

import argparse
import json
import os
import re
import runpy
import shutil
import subprocess
import sys
import tomllib
from dataclasses import dataclass, replace
from pathlib import Path, PurePosixPath
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = ROOT / ".monorepo/config.toml"
MANIFEST_PATH = ROOT / ".monorepo/manifest.toml"
ANSWERS_FILE = ".copier-answers.yml"
DELIVERIES = ("source", "container", "cluster")
SLUG_RE = re.compile(r"^[a-z](?:[a-z0-9-]{0,51}[a-z0-9])?$")

CI_IMAGE_INPUTS = {
    "registry",
    "registry_org",
    "registry_user",
    "registry_password",
    "destination",
    "build_args",
    "image",
    "service_account",
}

# Recommended VS Code extensions and shared editor settings, written into the
# multi-root workspace and .vscode/extensions.json.
WORKSPACE_EXTENSIONS = (
    "ms-vscode-remote.remote-containers",
    "hverlin.mise-vscode",
    "editorconfig.editorconfig",
    "ms-python.python",
    "charliermarsh.ruff",
    "astral-sh.ty",
    "oxc.oxc-vscode",
    "tamasfe.even-better-toml",
    "redhat.vscode-yaml",
    "exiasr.hadolint",
    "ms-azuretools.vscode-containers",
    "SonarSource.sonarlint-vscode",
)
WORKSPACE_SETTINGS = {
    "editor.formatOnSave": True,
    "editor.defaultFormatter": "oxc.oxc-vscode",
    "editor.codeActionsOnSave": {"source.fixAll.oxc": "explicit"},
    "[python]": {
        "editor.defaultFormatter": "charliermarsh.ruff",
        "editor.codeActionsOnSave": {
            "source.fixAll.ruff": "explicit",
            "source.organizeImports.ruff": "explicit",
        },
    },
    "evenBetterToml.formatter.enable": False,
    "mise.configureExtensionsAutomatically": True,
}


class TemplateError(RuntimeError):
    """Monorepo configuration or operation failure."""


@dataclass
class Component:
    """One independently updateable monorepo component."""

    id: str
    path: str
    language: str
    framework: str
    delivery: str
    project_kind: str = "package"

    @classmethod
    def from_dict(cls, value: dict[str, Any]) -> "Component":
        """Parse a manifest component."""
        required = ("id", "path", "language", "framework", "delivery")
        missing = [key for key in required if key not in value]
        if missing:
            raise TemplateError(f"component is missing fields: {', '.join(missing)}")
        extra = sorted(set(value) - set(required) - {"project_kind"})
        if extra:
            raise TemplateError(
                f"component contains unknown fields: {', '.join(extra)}"
            )
        return cls(
            *(str(value[key]) for key in required),
            project_kind=str(value.get("project_kind", "package")),
        )


@dataclass
class Manifest:
    """Dynamic monorepo state."""

    project_slug: str
    repository_delivery: str
    components: list[Component]
    schema_version: int = 1


def load_toml(path: Path) -> dict[str, Any]:
    """Read a TOML document with a useful lifecycle error."""
    try:
        with path.open("rb") as stream:
            return tomllib.load(stream)
    except (OSError, tomllib.TOMLDecodeError) as error:
        raise TemplateError(f"cannot load {path.relative_to(ROOT)}: {error}") from error


def load_config() -> dict[str, Any]:
    """Load and validate Copier-owned static configuration."""
    data = load_toml(CONFIG_PATH)
    if int(data.get("schema_version", 0)) != 1:
        raise TemplateError(".monorepo/config.toml schema_version must equal 1")
    for key in (
        "ci_component_project",
        "ci_component_version",
    ):
        if key not in data:
            raise TemplateError(f".monorepo/config.toml is missing {key}")
    registry = data.get("component_registry", {})
    if not isinstance(registry, dict):
        raise TemplateError("component_registry must be a table")
    public_mirror(data)
    image_inputs(data)
    return data


def public_mirror(config: dict[str, Any]) -> bool:
    """Use the saved root profile for generated files and child templates."""
    value = config.get("public_mirror", False)
    if not isinstance(value, bool):
        raise TemplateError("public_mirror must be a boolean")
    return value


def template_environment(
    env: dict[str, str] | None = None,
    *,
    sources: list[str] | None = None,
) -> dict[str, str] | None:
    """Resolve private template aliases only for explicit maintainer operations."""
    if not public_mirror(load_config()):
        return env
    helper = source_helper()
    try:
        resolved = helper["source_environment"](env, sources=sources)
    except ValueError as error:
        raise TemplateError(str(error)) from error
    # Preserve controller update tokens alongside process-local Git settings.
    return resolved


def source_helper() -> dict[str, Any]:
    """Load the common metadata/source helper shipped with every template."""
    path = ROOT / ".template-tools/template_sources.py"
    if not path.is_file():
        raise TemplateError("template source helper is missing")
    return runpy.run_path(str(path))


def copier_metadata(directory: Path) -> dict[str, str]:
    """Validate source/ref syntax offline, without inspecting application files."""
    try:
        return source_helper()["read_metadata"](directory / ANSWERS_FILE)
    except (OSError, ValueError) as error:
        raise TemplateError(
            f"invalid Copier metadata in {directory}: {error}"
        ) from error


def run_copier(
    command: list[str], cwd: Path | None = None, *, env: dict[str, str] | None = None
) -> None:
    """Run a lifecycle command with the source mapping required by this profile."""
    directory = cwd or ROOT
    sources = None
    if public_mirror(load_config()):
        sources = [
            command[-2]
            if command[1] == "copy"
            else copier_metadata(directory)["_src_path"]
        ]
    run(command, directory, env=template_environment(env, sources=sources))


def image_inputs(config: dict[str, Any]) -> dict[str, str]:
    """Validate repository inputs passed to the shared image builder."""
    values = config.get("ci_image_inputs", {})
    if not isinstance(values, dict):
        raise TemplateError("ci_image_inputs must be a table")
    for key, value in values.items():
        if key not in CI_IMAGE_INPUTS:
            raise TemplateError(f"unknown ci_image_inputs field: {key}")
        if not isinstance(value, str) or any(ord(char) < 32 for char in value):
            raise TemplateError(
                f"ci_image_inputs.{key} must be a string without control characters"
            )
    return values


def load_manifest(config: dict[str, Any] | None = None) -> Manifest:
    """Load and semantically validate dynamic monorepo state."""
    config = config or load_config()
    data = load_toml(MANIFEST_PATH)
    allowed = {"schema_version", "project_slug", "repository_delivery", "components"}
    extra = sorted(set(data) - allowed)
    if extra:
        raise TemplateError(f"manifest contains unknown fields: {', '.join(extra)}")
    manifest = Manifest(
        project_slug=str(data.get("project_slug", "")),
        repository_delivery=str(data.get("repository_delivery", "")),
        components=[Component.from_dict(item) for item in data.get("components", [])],
        schema_version=int(data.get("schema_version", 0)),
    )
    validate_manifest(manifest, config)
    return manifest


def delivery_allows(repository: str, component: str) -> bool:
    """Return whether a repository delivery can contain a component."""
    return DELIVERIES.index(component) <= DELIVERIES.index(repository)


def validate_component_path(value: str) -> Path:
    """Validate and resolve a normalized, contained, non-symlink component path."""
    pure = PurePosixPath(value)
    if pure.is_absolute() or not pure.parts or value in ("", "."):
        raise TemplateError(f"invalid component path: {value}")
    if ".." in pure.parts or "." in pure.parts or str(pure) != value:
        raise TemplateError(f"component path must be normalized: {value}")
    destination = ROOT.joinpath(*pure.parts)
    if not destination.resolve(strict=False).is_relative_to(ROOT.resolve()):
        raise TemplateError(f"component path escapes the repository: {value}")
    current = ROOT
    for part in pure.parts:
        current /= part
        if current.is_symlink():
            raise TemplateError(f"component path contains a symbolic link: {value}")
    return destination


def validate_manifest(manifest: Manifest, config: dict[str, Any] | None = None) -> None:
    """Enforce the complete manifest and filesystem-independent contract."""
    config = config or load_config()
    if manifest.schema_version != 1:
        raise TemplateError(".monorepo/manifest.toml schema_version must equal 1")
    if not SLUG_RE.fullmatch(manifest.project_slug):
        raise TemplateError("project_slug must be lowercase kebab-case")
    if manifest.repository_delivery not in DELIVERIES:
        raise TemplateError("invalid repository delivery")
    registry = config.get("component_registry", {})
    identifiers: set[str] = set()
    paths: set[str] = set()
    for component in manifest.components:
        if not SLUG_RE.fullmatch(component.id):
            raise TemplateError(f"invalid component id: {component.id}")
        validate_component_path(component.path)
        if component.id in identifiers:
            raise TemplateError(f"duplicate component id: {component.id}")
        if component.path in paths:
            raise TemplateError(f"duplicate component path: {component.path}")
        entry = registry.get(component.language)
        if not isinstance(entry, dict):
            raise TemplateError(f"unsupported component language: {component.language}")
        if component.framework not in entry.get("frameworks", []):
            raise TemplateError(
                f"unsupported framework for {component.language}: {component.framework}"
            )
        if component.delivery not in DELIVERIES:
            raise TemplateError(f"invalid component delivery: {component.delivery}")
        capabilities = component_config(component, config)
        if component.delivery not in capabilities["deliveries"]:
            raise TemplateError(
                f"{component.language}/{component.framework} does not support "
                f"{component.delivery} delivery; cluster requires a long-running server"
            )
        if not delivery_allows(manifest.repository_delivery, component.delivery):
            raise TemplateError(
                f"component {component.id} delivery {component.delivery} "
                f"exceeds repository delivery {manifest.repository_delivery}"
            )
        identifiers.add(component.id)
        paths.add(component.path)


def toml_string(value: str) -> str:
    """Encode a TOML basic string."""
    return json.dumps(value, ensure_ascii=False)


def pkl_string(value: str) -> str:
    """Encode a Pkl string, preserving literal paths and escaping interpolation."""
    escaped = "".join(
        f"\\u{{{ord(char):x}}}"
        if ord(char) < 32
        else "\\" + char
        if char in ('"', "\\")
        else char
        for char in value
    )
    return f'"{escaped}"'


def save_manifest(manifest: Manifest, config: dict[str, Any] | None = None) -> None:
    """Write deterministic monorepo state."""
    validate_manifest(manifest, config)
    lines = [
        "schema_version = 1",
        f"project_slug = {toml_string(manifest.project_slug)}",
        f"repository_delivery = {toml_string(manifest.repository_delivery)}",
        "",
    ]
    for component in sorted(manifest.components, key=lambda item: item.path):
        lines.extend(
            [
                "[[components]]",
                f"id = {toml_string(component.id)}",
                f"path = {toml_string(component.path)}",
                f"language = {toml_string(component.language)}",
                f"framework = {toml_string(component.framework)}",
                f"delivery = {toml_string(component.delivery)}",
                f"project_kind = {toml_string(component.project_kind)}",
                "",
            ]
        )
    MANIFEST_PATH.write_text("\n".join(lines))


def run(
    command: list[str], cwd: Path | None = None, *, env: dict[str, str] | None = None
) -> subprocess.CompletedProcess[str]:
    """Run a required lifecycle subprocess."""
    return subprocess.run(command, cwd=cwd or ROOT, env=env, check=True, text=True)


def clean_worktree() -> None:
    """Require a clean repository before multi-file lifecycle mutations."""
    if not (ROOT / ".git").exists():
        return
    result = subprocess.run(
        ["git", "status", "--porcelain"],
        cwd=ROOT,
        check=True,
        capture_output=True,
        text=True,
    )
    if result.stdout.strip():
        raise TemplateError("operation requires a clean Git worktree")


def replace_generated_block(
    path: Path, name: str, body: str, *, comment: str = "#"
) -> None:
    """Replace one monorepoctl-owned delimited text block."""
    start = f"{comment} monorepoctl:begin {name}"
    end = f"{comment} monorepoctl:end {name}"
    text = path.read_text()
    if start not in text or end not in text:
        raise TemplateError(f"{path.relative_to(ROOT)} is missing the {name} block")
    before, remainder = text.split(start, 1)
    _, after = remainder.split(end, 1)
    path.write_text(f"{before}{start}\n{body.rstrip()}\n{end}{after}")


def component_groups(
    manifest: Manifest, config: dict[str, Any]
) -> dict[str, list[Component]]:
    """Group components for root CI and infrastructure generation."""
    all_components = sorted(manifest.components, key=lambda item: item.path)
    images = [item for item in all_components if item.delivery != "source"]
    return {
        "all": all_components,
        "applications": [
            item for item in all_components if component_config(item, config)["server"]
        ],
        "images": images,
        "deployments": [item for item in all_components if item.delivery == "cluster"],
    }


def component_config(component: Component, config: dict[str, Any]) -> dict[str, Any]:
    """Return the registered settings for a component."""
    entry = config.get("component_registry", {}).get(component.language)
    if not isinstance(entry, dict):
        raise TemplateError(f"unsupported component language: {component.language}")
    profiles = entry.get("profiles", {})
    if component.framework not in profiles:
        raise TemplateError(
            f"missing capability profile: {component.language}/{component.framework}"
        )
    settings = {**entry, **profiles[component.framework]}
    if component.project_kind not in settings["project_kinds"]:
        raise TemplateError(
            f"unsupported project_kind for {component.language}/{component.framework}: "
            f"{component.project_kind}"
        )
    return {**settings, **entry.get("layouts", {}).get(component.project_kind, {})}


def component_port(component: Component, config: dict[str, Any], setting: str) -> int:
    """Return a registered service or framework port."""
    value = component_config(component, config).get(setting)
    if not isinstance(value, int):
        raise TemplateError(
            f"{component.language} registry is missing {setting} for "
            f"{component.framework}"
        )
    return value


def run_component_task(task: str) -> None:
    """Run aggregate tasks only for components that declare the capability."""
    config = load_config()
    manifest = load_manifest(config)
    targets = []
    for component in sorted(manifest.components, key=lambda item: item.path):
        capabilities = component_config(component, config)
        if task == "build" and not capabilities["build"]:
            continue
        if task == "dev" and not capabilities["server"]:
            continue
        if (
            task in ("test:integration", "test:smoke")
            and not capabilities["test_tiers"]
        ):
            continue
        if task == "test:e2e" and not (
            capabilities["test_tiers"] or capabilities.get("browser_e2e", False)
        ):
            continue
        if (
            task in ("build:image", "security:container")
            and component.delivery == "source"
        ):
            continue
        targets.append(f"//{component.path}:{task}")
    if targets:
        arguments = [part for target in targets for part in (":::", target)]
        run(["mise", "run", "--continue-on-error", *arguments[1:]])
    else:
        print(f"no components support {task}; nothing to run")


def write_mise_roots(manifest: Manifest) -> None:
    """Synchronize explicit mise monorepo roots."""
    roots = [
        ".",
        *(item.path for item in sorted(manifest.components, key=lambda x: x.path)),
    ]
    body = (
        "config_roots = [\n"
        # Keep the generated block multiline even when a formatter could fit
        # every root on one line, so formatting and sync preserve the same bytes.
        + '  ".", # repository root\n'
        + "".join(f"  {toml_string(path)},\n" for path in roots[1:])
        + "]"
    )
    replace_generated_block(ROOT / "mise.toml", "config_roots", body)


def write_hk_subprojects(manifest: Manifest) -> None:
    """Compose registered components' hooks in the root hk configuration."""
    # Reactor tooling has no application source inside its component. Its root
    # bridge owns Java checks; composing both would run concurrent Maven cleans
    # and formatters against the same reactor during a full repository check.
    paths = sorted(
        item.path
        for item in manifest.components
        if not (item.language == "java" and item.project_kind == "reactor")
    )
    entries = ",\n".join(f"  {pkl_string(path)}" for path in paths)
    body = f"subprojects = List(\n{entries}\n)" if paths else "subprojects = List()"
    replace_generated_block(ROOT / "hk.pkl", "subprojects", body, comment="//")


def write_hk_reactors(manifest: Manifest) -> None:
    """Bridge external reactor files without changing the legacy subprojects block."""
    body = ""
    reactors = sorted(
        (
            item
            for item in manifest.components
            if item.language == "java" and item.project_kind == "reactor"
        ),
        key=lambda item: item.path,
    )
    # A reactor may own Maven modules outside its tooling component. Broad
    # triggers also cover newly added modules without deriving managed state
    # from application POMs. Ordinary Java packages retain their scoped hooks.
    exclusions = [
        f"{item.path}/**"
        for item in manifest.components
        if item.language == "java" and item.project_kind != "reactor"
    ]
    maps = {"reactorFormatters": [], "reactorTypecheckers": [], "reactorFixOrder": []}
    for component in reactors:
        prefix = f"java-reactor-{component.id}"
        globs = [
            "**/*.java",
            "**/pom.xml",
            "pom.xml",
            "**/.mvn/**",
            f"{component.path}/.template-tools/java*",
        ]
        common = [
            "    glob = List(" + ", ".join(map(pkl_string, globs)) + ")",
            "    exclude = List(" + ", ".join(map(pkl_string, exclusions)) + ")",
        ]
        for name, task, mapping in (
            (f"{prefix}-format", "java:format:check", "reactorFormatters"),
            (f"{prefix}-compiler", "java:check", "reactorTypecheckers"),
        ):
            command = ["mise", "run", f"//{component.path}:{task}"]
            lines = [f"  [{pkl_string(name)}] {{", *common]
            lines.append(
                "    check = new Command { argv = List("
                + ", ".join(map(pkl_string, command))
                + ") }"
            )
            if mapping == "reactorFormatters":
                command[-1] = f"//{component.path}:java:format"
                lines.append(
                    "    fix = new Command { argv = List("
                    + ", ".join(map(pkl_string, command))
                    + ") }"
                )
            lines.append("  }")
            maps[mapping].extend(lines)
        maps["reactorFixOrder"].append(
            f"  [{pkl_string(f'{prefix}-compiler')}] = (reactorTypecheckers[{pkl_string(f'{prefix}-compiler')}]) "
            + "{ depends = "
            + pkl_string(f"{prefix}-format")
            + " }"
        )
    for name, lines in maps.items():
        body += (
            f"\nlocal {name} = new Mapping<String, Step> {{\n"
            + "\n".join(lines)
            + "\n}"
        )
    replace_generated_block(
        ROOT / "hk.pkl", "reactors", body.lstrip("\n"), comment="//"
    )


def write_ci(manifest: Manifest, config: dict[str, Any]) -> None:
    """Generate root-owned GitLab component aggregation."""
    prefix = f"$CI_SERVER_FQDN/{config['ci_component_project']}"
    version = config["ci_component_version"]
    shared_image_inputs = image_inputs(config)
    groups = component_groups(manifest, config)
    security_scans = config.get("security_scans", False)
    tiered = [
        item
        for item in groups["all"]
        if component_config(item, config).get("test_tiers") is True
    ]
    lines = ["# Generated from .monorepo/manifest.toml.", "include:"]
    checks = [
        "template-check",
        "commit-check",
        "check",
        "security-secrets-betterleaks",
        "security-secrets-history",
    ]
    if security_scans:
        checks.extend(
            [
                "security-sca",
                "security-secrets-trivy",
                "security-iac",
                "security-license",
                "security-sast-sonar",
                "security-sast-opengrep",
            ]
        )
    for name in checks:
        lines.extend(
            [
                f"  - component: {prefix}/{name}@{version}",
                "    inputs:",
                "      image: $MISE_CI_IMAGE",
            ]
        )
        if name == "security-sca":
            paths = [f"{item.path}/reports/trivy.json" for item in groups["all"]]
            lines.append(f"      artifact_paths: {json.dumps(paths)}")
    if tiered:
        # Coverage already runs unit and in-process integration tests once.
        for name in ("test-e2e", "test-smoke"):
            lines.append(f"  - component: {prefix}/{name}@{version}")
            tier = name.removeprefix("test-")
            lines.extend(
                [
                    "    inputs:",
                    "      image: $MISE_CI_IMAGE",
                    f'      junit_report_path: "$SERVICE/reports/junit-{tier}.xml"',
                ]
            )
    if manifest.repository_delivery == "cluster":
        lines.extend(
            [
                f"  - component: {prefix}/check@{version}",
                "    inputs:",
                "      image: $MISE_CI_IMAGE",
                "      job_name: chart-lint",
                "      mise_task: deploy:lint",
                '      junit_report_path: ""',
                "      junit_report_paths: []",
                '      timing_report_path: ""',
                "      artifact_paths: []",
            ]
        )
    for component in groups["all"]:
        entry = component_config(component, config)
        coverage = entry.get("coverage_report_path")
        if not isinstance(coverage, str):
            raise TemplateError(
                f"{component.language} registry is missing coverage_report_path"
            )
        jobs = [
            (
                "test-coverage",
                "coverage",
                f"coverage_report_path: {component.path}/{coverage}",
            ),
        ]
        if security_scans:
            jobs.append(
                (
                    "security-sbom",
                    "sbom",
                    f"sbom_path: {component.path}/dist/sbom.cdx.json",
                )
            )
        if entry["build"]:
            jobs.append(("build", "build", f"artifact_path: {component.path}/dist/"))
        for template, suffix, extra in jobs:
            lines.extend(
                [
                    f"  - component: {prefix}/{template}@{version}",
                    "    inputs:",
                    "      image: $MISE_CI_IMAGE",
                    f"      job_name: {suffix}-{component.id}",
                    f"      service: {component.path}",
                    f"      {extra}",
                ]
            )
            if template == "security-sbom":
                lines.extend(
                    [
                        "      rules:",
                        "        - if: '$CI_PIPELINE_SOURCE == \"merge_request_event\"'",
                        "        - if: '$CI_PIPELINE_SOURCE == \"push\" && $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH'",
                        "        - if: '$CI_PIPELINE_SOURCE == \"web\" && $CI_COMMIT_BRANCH'",
                        "        - if: '$CI_COMMIT_TAG'",
                    ]
                )
            if template == "test-coverage":
                lines.append(
                    f"      coverage_regex: {json.dumps(entry['coverage_regex'])}"
                )
                lines.append(
                    f"      junit_report_path: {component.path}/reports/junit-coverage.xml"
                )
                paths = [f"{component.path}/{entry['sonar_coverage_path']}"]
                lines.append(f"      artifact_paths: {json.dumps(paths)}")
        if entry.get("browser_e2e", False):
            lines.extend(
                [
                    f"  - component: {prefix}/test-e2e@{version}",
                    "    inputs:",
                    f"      job_name: test-e2e-{component.id}",
                    f"      service: {component.path}",
                    "      image: $PLAYWRIGHT_MISE_IMAGE",
                    f"      junit_report_path: {component.path}/reports/junit-e2e.xml",
                    f"      artifact_paths: {json.dumps([f'{component.path}/playwright-report/', f'{component.path}/test-results/'])}",
                ]
            )
    for component in groups["images"]:
        lines.extend(
            [
                f"  - component: {prefix}/build-image@{version}",
                "    inputs:",
                f"      job_name: build-image-{component.id}",
                f"      context: {component.path}",
                "      containerfile: Dockerfile",
                f"      image_name: {component.id}",
                *(
                    f"      {key}: {json.dumps(value)}"
                    for key, value in sorted(shared_image_inputs.items())
                ),
            ]
        )
        if security_scans:
            lines.extend(
                [
                    f"  - component: {prefix}/security-container@{version}",
                    "    inputs:",
                    "      image: $MISE_CI_IMAGE",
                    f"      job_name: security-container-{component.id}",
                    f"      build_image_job: build-image-{component.id}",
                    f"  - component: {prefix}/security-sbom@{version}",
                    "    inputs:",
                    "      image: $MISE_CI_IMAGE",
                    f"      job_name: security-sbom-image-{component.id}",
                    "      stage: verify",
                    f"      service: {component.path}",
                    "      mise_task: security:sbom:image",
                    f"      sbom_path: {component.path}/dist/sbom.image.cdx.json",
                    "      verified_image: true",
                    "      artifact_paths:",
                    f"        - {component.path}/dist/sbom.image.cdx.json",
                    "        - reports/image-verification/$CI_JOB_NAME.txt",
                    "      rules:",
                    "        - if: '$CI_COMMIT_TAG =~ /^v?(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)$/'",
                    f"  - component: {prefix}/image-publish@{version}",
                    "    inputs:",
                    f"      job_name: image-publish-{component.id}",
                    f"      build_image_job: build-image-{component.id}",
                    f"      security_container_job: security-container-{component.id}",
                    f"      source_sbom_job: sbom-{component.id}",
                    f"      image_sbom_job: security-sbom-image-{component.id}",
                    *(
                        f"      {key}: {json.dumps(value)}"
                        for key, value in sorted(shared_image_inputs.items())
                        if key in {"registry", "registry_user", "registry_password"}
                    ),
                ]
            )
    lines.append(f"  - component: {prefix}/semantic-release@{version}")
    if public_mirror(config):
        lines.extend(
            ["    inputs:", "      base_config: /etc/semantic-release/public.json"]
        )
    lines.append("")
    if security_scans:
        for component in groups["all"]:
            # Keep both dependency views without requiring unpublished component
            # inputs. The task validates both reports before it returns success.
            lines.extend(
                [
                    f"sbom-{component.id}:",
                    "  artifacts:",
                    "    when: always",
                    "    paths:",
                    f"      - {component.path}/dist/sbom.cdx.json",
                    f"      - {component.path}/dist/sbom.build.cdx.json",
                    "",
                ]
            )
        for component in groups["images"]:
            lines.extend(
                [
                    f"security-sbom-image-{component.id}:",
                    "  needs:",
                    f"    - job: build-image-{component.id}",
                    "      artifacts: true",
                    "",
                ]
            )
    for job, group in (
        ("test-e2e", tiered),
        ("test-smoke", tiered),
    ):
        if group:
            values = ", ".join(json.dumps(item.path) for item in group)
            lines.extend(
                [
                    f"{job}:",
                    "  parallel:",
                    "    matrix:",
                    f"      - SERVICE: [{values}]",
                    "",
                ]
            )
    destination = ROOT / ".gitlab/ci/generated.yml"
    destination.parent.mkdir(parents=True, exist_ok=True)
    if public_mirror(config):
        lines = [line.replace("$MISE_CI_IMAGE", "$MISE_IMAGE") for line in lines]
    destination.write_text("\n".join(lines).rstrip() + "\n")


def seed_file(path: Path, content: str) -> None:
    """Create an application-owned starter without replacing an existing file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        with path.open("x") as stream:
            stream.write(content)
    except FileExistsError:
        return


def scaffold_compose(manifest: Manifest, config: dict[str, Any]) -> None:
    """Seed readable Compose configuration during the initial copy only."""
    if manifest.repository_delivery == "source":
        return
    lines = [
        "# Application-owned. Edit services, ports, volumes, and dependencies here."
    ]
    images = component_groups(manifest, config)["images"]
    lines.append("services:" if images else "services: {}")
    host_port = 8000
    for component in images:
        entry = component_config(component, config)
        volume = entry.get("dev_volume")
        if not isinstance(volume, str):
            raise TemplateError(f"{component.language} registry is missing dev_volume")
        lines.extend(
            [
                f"  {component.id}:",
                "    build:",
                f"      context: {json.dumps(component.path)}",
                "      target: dev",
                "    volumes:",
                f"      - {json.dumps('./' + component.path + ':/app')}",
                f"      - {json.dumps('/app/' + volume)}",
            ]
        )
        if entry["server"]:
            port = component_port(component, config, "dev_port")
            lines.extend(["    ports:", f'      - "{host_port}:{port}"'])
            host_port += 1
    seed_file(ROOT / "compose.yaml", "\n".join(lines) + "\n")


def scaffold_chart(manifest: Manifest, config: dict[str, Any]) -> None:
    """Seed chart values and optional Tilt configuration; the application owns both."""
    if manifest.repository_delivery != "cluster":
        return
    deployments = component_groups(manifest, config)["deployments"]
    lines = ["# Application-owned. Add workloads and tune deployment settings here."]
    lines.append("components:" if deployments else "components: {}")
    for component in deployments:
        route = str(component_config(component, config)["expose_route"]).lower()
        port = component_port(component, config, "service_port")
        lines.extend(
            [
                f"  {component.id}:",
                "    image:",
                f"      repository: {manifest.project_slug}-{component.id}",
                '      tag: ""',
                '      digest: ""',
                "      pullPolicy: IfNotPresent",
                "    replicaCount: 1",
                "    route:",
                f"      enabled: {route}",
                '      host: ""',
                "    resources:",
                "      requests:",
                "        cpu: 100m",
                "        memory: 128Mi",
                "      limits:",
                "        cpu: 500m",
                "        memory: 256Mi",
                "    service:",
                f"      port: {port}",
            ]
        )
    seed_file(ROOT / "chart/values.yaml", "\n".join(lines) + "\n")
    if not config.get("use_tilt", False):
        return
    tilt = [
        "# Application-owned cluster development configuration.",
        "registry = os.getenv('TILT_DEFAULT_REGISTRY')",
        "if registry:",
        "    default_registry(registry)",
        "",
    ]
    for component in deployments:
        tilt.extend(
            [
                "docker_build(",
                f"    {json.dumps(manifest.project_slug + '-' + component.id)},",
                f"    context={json.dumps(component.path)},",
                f"    dockerfile={json.dumps(component.path + '/Dockerfile')},",
                "    target='dev',",
                ")",
                "",
            ]
        )
    overrides = [
        f"components.{component.id}.service.port={component_port(component, config, 'dev_port')}"
        for component in deployments
    ]
    tilt.append(
        f"k8s_yaml(helm('chart', name={json.dumps(manifest.project_slug)}, "
        f"set={json.dumps(overrides)}))"
    )
    seed_file(ROOT / "Tiltfile", "\n".join(tilt) + "\n")


def write_sonar(manifest: Manifest, config: dict[str, Any]) -> None:
    """Generate root Sonar source aggregation."""
    sources: list[str] = []
    tests: list[str] = []
    test_patterns: list[str] = []
    coverage: dict[str, list[str]] = {}
    for component in manifest.components:
        entry = component_config(component, config)
        source_path = str(entry.get("source_path", "src"))
        test_path = str(entry.get("test_path", "tests"))
        # Java modules and classpaths are application-owned and resolved at
        # scanner runtime. Adding a module must never create template drift.
        if component.language != "java":
            sources.append(f"{component.path}/{source_path}")
            tests.append(f"{component.path}/{test_path}")
            test_patterns.extend(
                f"{component.path}/{test_path}/{pattern}"
                for pattern in entry.get("test_patterns", [])
            )
        prop = entry.get("sonar_coverage_property")
        path = entry.get("sonar_coverage_path")
        if isinstance(prop, str) and isinstance(path, str):
            coverage.setdefault(prop, []).append(f"{component.path}/{path}")
    exclusions = [
        "**/.venv/**",
        "**/node_modules/**",
        "**/dist/**",
        "**/.cache/**",
        *test_patterns,
    ]
    lines = [
        "# Generated from .monorepo/manifest.toml.",
        f"sonar.projectKey={manifest.project_slug}",
        *(
            [f"sonar.host.url={config['sonar_host']}"]
            if not public_mirror(config)
            else []
        ),
        f"sonar.sources={','.join(sources)}",
        f"sonar.tests={','.join(tests)}",
        f"sonar.exclusions={','.join(exclusions)}",
        f"sonar.test.inclusions={','.join(test_patterns)}",
    ]
    lines.extend(f"{key}={','.join(paths)}" for key, paths in coverage.items())
    (ROOT / "sonar-project.properties").write_text("\n".join(lines) + "\n")


def java_sonar_metadata(component: Component) -> dict[str, list[str]]:
    """Read application-owned Maven analysis inputs without generating files."""
    result = subprocess.run(
        ["mise", "exec", "--", "python", ".template-tools/java.py", "sonar-metadata"],
        cwd=validate_component_path(component.path),
        check=False,
        capture_output=True,
        text=True,
    )
    if result.returncode:
        detail = (
            result.stderr.strip()
            or result.stdout.strip()
            or f"exit {result.returncode}"
        )
        raise TemplateError(
            f"Java Sonar preparation failed for {component.id}: {detail}"
        )
    try:
        raw = json.loads(result.stdout)
    except json.JSONDecodeError as error:
        raise TemplateError(
            f"invalid Java Sonar metadata for {component.id}: {error}"
        ) from error
    metadata: dict[str, list[str]] = {}
    for name in (
        "sources",
        "tests",
        "binaries",
        "test_binaries",
        "libraries",
        "test_libraries",
    ):
        values = raw.get(name) if isinstance(raw, dict) else None
        if not isinstance(values, list) or not all(
            isinstance(item, str) and item for item in values
        ):
            raise TemplateError(
                f"Java Sonar metadata {component.id}.{name} must be a list of paths"
            )
        metadata[name] = values
    return metadata


def sonar_arguments(
    config: dict[str, Any] | None = None, manifest: Manifest | None = None
) -> list[str]:
    """Merge runtime Java paths with the generated cross-language properties."""
    properties: dict[str, str] = {}
    for line in (ROOT / "sonar-project.properties").read_text().splitlines():
        if line.strip() and not line.lstrip().startswith("#"):
            key, separator, value = line.partition("=")
            if not separator:
                raise TemplateError("invalid sonar-project.properties entry")
            properties[key.strip()] = value.strip()
    config = config or load_config()
    manifest = manifest or load_manifest(config)
    mappings = {
        "sources": "sonar.sources",
        "tests": "sonar.tests",
        "binaries": "sonar.java.binaries",
        "test_binaries": "sonar.java.test.binaries",
        "libraries": "sonar.java.libraries",
        "test_libraries": "sonar.java.test.libraries",
    }
    for component in sorted(manifest.components, key=lambda item: item.path):
        if component.language != "java":
            continue
        metadata = java_sonar_metadata(component)
        for name, prop in mappings.items():
            current = [entry for entry in properties.get(prop, "").split(",") if entry]
            properties[prop] = ",".join(dict.fromkeys([*current, *metadata[name]]))
        patterns = [
            entry
            for entry in properties.get("sonar.test.inclusions", "").split(",")
            if entry
        ]
        patterns.extend(f"{path}/**/*.java" for path in metadata["tests"])
        properties["sonar.test.inclusions"] = ",".join(dict.fromkeys(patterns))
    properties["sonar.qualitygate.wait"] = "true"
    return [
        f"-D{key}={value}"
        for key, value in properties.items()
        if value or not key.startswith("sonar.java.")
    ]


def run_sonar(*, print_arguments: bool = False) -> None:
    """Prepare Java bytecode and run one combined repository analysis."""
    if not print_arguments:
        if public_mirror(load_config()) and not os.environ.get("SONAR_HOST_URL"):
            raise TemplateError("set SONAR_HOST_URL to run SonarQube analysis")
        manifest = load_manifest()
        for component in sorted(manifest.components, key=lambda item: item.path):
            if component.language == "java":
                run(["mise", "run", f"//{component.path}:sonar:prepare"])
    arguments = sonar_arguments()
    if print_arguments:
        print(json.dumps(arguments, indent=2))
    else:
        run(["sonar-scanner", *arguments])


def workspace_path(manifest: Manifest) -> Path:
    """Return the multi-root VS Code workspace file for the repository."""
    return ROOT / f"{manifest.project_slug}.code-workspace"


def scaffold_workspace(manifest: Manifest) -> None:
    """Seed editor configuration without replacing developer preferences."""
    folders = [{"name": "root", "path": "."}]
    folders.extend(
        {"name": component.id, "path": component.path}
        for component in sorted(manifest.components, key=lambda item: item.path)
    )
    recommendations = {"recommendations": list(WORKSPACE_EXTENSIONS)}
    workspace = {
        "folders": folders,
        "settings": WORKSPACE_SETTINGS,
        "extensions": recommendations,
    }
    seed_file(workspace_path(manifest), json.dumps(workspace, indent=2) + "\n")
    vscode = ROOT / ".vscode"
    vscode.mkdir(exist_ok=True)
    seed_file(vscode / "extensions.json", json.dumps(recommendations, indent=2) + "\n")


def scaffold() -> None:
    """Initial Copier copy hook; runtime and editor files are application-owned."""
    config = load_config()
    manifest = load_manifest(config)
    scaffold_compose(manifest, config)
    scaffold_chart(manifest, config)
    scaffold_workspace(manifest)


def sync() -> None:
    """Regenerate all monorepo-root-owned state."""
    config = load_config()
    manifest = load_manifest(config)
    write_mise_roots(manifest)
    write_hk_subprojects(manifest)
    write_hk_reactors(manifest)
    write_ci(manifest, config)
    if config.get("security_scans", False):
        write_sonar(manifest, config)
    print(f"synced {len(manifest.components)} component(s)")


def component_source(language: str, config: dict[str, Any]) -> str:
    """Derive a language template URL, allowing local integration-test overrides."""
    override = os.getenv(f"TEMPLATE_SOURCE_{language.upper()}")
    if override:
        return override
    entry = config.get("component_registry", {}).get(language)
    if not isinstance(entry, dict) or "source" not in entry:
        raise TemplateError(f"unsupported component language: {language}")
    return str(entry["source"])


def runtime_copy_options(component: Component, args: argparse.Namespace) -> list[str]:
    """Validate a component's explicit runtime line before registry mutation."""
    options = []
    for language, name, choices in (
        ("python", "python_version", ("3.13", "3.14")),
        ("typescript", "node_version", (22, 24)),
        ("golang", "go_version", ("1.25", "1.26", "1.27")),
    ):
        version = getattr(args, name, None)
        if version is None:
            continue
        flag = "--" + name.replace("_", "-")
        if component.language != language:
            raise TemplateError(f"{flag} requires --language {language}")
        if version not in choices:
            raise TemplateError(
                f"{flag} must be one of {', '.join(str(item) for item in choices)}"
            )
        options.extend(["--data", f"{name}={version}"])
    return options


def java_copy_options(component: Component, args: argparse.Namespace) -> list[str]:
    """Validate Java-only adoption settings before any registry mutation."""
    directory = getattr(args, "maven_project_dir", None)
    version = getattr(args, "java_version", None)
    if component.language != "java":
        if directory is not None or version is not None:
            raise TemplateError(
                "--maven-project-dir and --java-version require --language java"
            )
        return []
    if version is not None and version not in (17, 21):
        raise TemplateError("--java-version must be 17 or 21")
    directory = (
        directory
        if directory is not None
        else (".." if component.project_kind == "reactor" else ".")
    )
    if (
        not directory
        or PurePosixPath(directory).is_absolute()
        or "\\" in directory
        or any(ord(char) < 32 for char in directory)
    ):
        raise TemplateError("--maven-project-dir must be a relative POSIX directory")
    if component.project_kind != "reactor" and directory != ".":
        raise TemplateError("Java package projects must use their component directory")
    project = (validate_component_path(component.path) / directory).resolve()
    if not project.is_relative_to(ROOT.resolve()):
        raise TemplateError("Maven project directory escapes the repository")
    if component.project_kind == "reactor" and not (project / "pom.xml").is_file():
        raise TemplateError(
            "reactor adoption requires an existing pom.xml in --maven-project-dir"
        )
    options = ["--data", f"maven_project_dir={directory}"]
    if version is not None:
        options.extend(["--data", f"java_version={version}"])
    return options


def add_component(args: argparse.Namespace) -> None:
    """Create and register one component through its canonical Copier mode."""
    clean_worktree()
    config = load_config()
    manifest = load_manifest(config)
    component = Component(
        args.id,
        args.path,
        args.language,
        args.framework,
        args.delivery,
        args.project_kind,
    )
    candidate = replace(manifest, components=[*manifest.components, component])
    validate_manifest(candidate, config)
    destination = validate_component_path(component.path)
    if destination.exists() and any(destination.iterdir()):
        raise TemplateError(f"component path is not empty: {component.path}")
    selected_source = getattr(args, "source", None) or component_source(
        component.language, config
    )
    try:
        source = source_helper()["relative_source"](selected_source, ROOT, destination)
    except ValueError as error:
        raise TemplateError(str(error)) from error
    copy_options = runtime_copy_options(component, args) + java_copy_options(
        component, args
    )
    template_environment(sources=[source])
    save_manifest(candidate, config)
    sync()
    try:
        command = ["copier", "copy", "--trust", "--defaults"]
        if args.skip_tasks:
            command.append("--skip-tasks")
        if getattr(args, "vcs_ref", None):
            command.extend(["--vcs-ref", args.vcs_ref])
        command.extend(
            [
                "--data",
                "template_mode=monorepo",
                "--data",
                f"public_mirror={str(public_mirror(config)).lower()}",
                "--data",
                f"security_scans={str(config.get('security_scans', False)).lower()}",
                "--data",
                "use_tilt=false",
                "--data",
                f"component_id={component.id}",
                "--data",
                f"component_name={component.id.replace('-', ' ').title()}",
                "--data",
                f"repository_slug={manifest.project_slug}",
                "--data",
                f"framework={component.framework}",
                "--data",
                f"delivery={component.delivery}",
                "--data",
                f"project_kind={component.project_kind}",
                *copy_options,
                source,
                str(destination),
            ]
        )
        destination.mkdir(parents=True, exist_ok=True)
        run_copier(command, destination)
    # Keep tuple syntax for security scanners that do not parse PEP 758 yet.
    except (OSError, subprocess.CalledProcessError):  # fmt: skip
        save_manifest(manifest, config)
        sync()
        if destination.exists() and not any(destination.iterdir()):
            destination.rmdir()
        raise

    print(
        f"registered {component.id}; edit application-owned Compose, chart, and editor "
        "configuration to include it where needed"
    )


def remove_component(args: argparse.Namespace) -> None:
    """Unregister a component, preserving its source unless deletion is explicit."""
    clean_worktree()
    config = load_config()
    manifest = load_manifest(config)
    selected = next((item for item in manifest.components if item.id == args.id), None)
    if selected is None:
        raise TemplateError(f"unknown component: {args.id}")
    destination = validate_component_path(selected.path)
    if args.delete:
        if args.confirm_id != selected.id:
            raise TemplateError("--confirm-id must match the component id")
        descendants = sorted(
            item.id
            for item in manifest.components
            if item.id != selected.id
            and PurePosixPath(item.path).is_relative_to(PurePosixPath(selected.path))
        )
        if descendants:
            raise TemplateError(
                f"cannot delete {selected.id}: registered nested components would be "
                f"deleted: {', '.join(descendants)}; remove those components first"
            )
        if destination.exists():
            shutil.rmtree(destination)
    else:
        for source, target in (
            (
                destination / ANSWERS_FILE,
                destination / f".template-retired-answers.{selected.id}.yml",
            ),
            (destination / "mise.toml", destination / ".template-retired-mise.toml"),
            (destination / "hk.pkl", destination / ".template-retired-hk.pkl"),
        ):
            if source.exists():
                source.rename(target)
    manifest.components = [
        item for item in manifest.components if item.id != selected.id
    ]
    save_manifest(manifest, config)
    sync()


def check_update(path: Path) -> dict[str, Any]:
    """Read Copier update metadata for one application."""
    result = subprocess.run(
        [
            "copier",
            "check-update",
            "--output-format",
            "json",
            "--answers-file",
            ANSWERS_FILE,
        ],
        cwd=path,
        env=template_environment(sources=[copier_metadata(path)["_src_path"]]),
        check=False,
        capture_output=True,
        text=True,
    )
    for line in reversed(result.stdout.strip().splitlines()):
        try:
            value = json.loads(line)
            if isinstance(value, dict):
                return value
        except json.JSONDecodeError:
            pass
    return {"error": result.stderr.strip() or "Copier update check failed"}


def status() -> None:
    """Report root and component template freshness."""
    config = load_config()
    checks: list[tuple[str, Path]] = [("root", ROOT)]
    checks.extend(
        (item.id, ROOT / item.path) for item in load_manifest(config).components
    )
    for label, path in checks:
        result = check_update(path)
        if "error" in result:
            print(f"FAIL  {label}: {result['error']}")
            continue
        current = str(result.get("current_version") or result.get("current"))
        latest = str(result.get("latest_version") or result.get("latest"))
        if current == latest:
            print(f"PASS  {label}: {current}; current")
        else:
            print(f"WARN  {label}: {current} -> {latest}; update available")


def require_resolved_update(label: str) -> None:
    """Copier can return success with conflicts still present in the Git index."""
    result = subprocess.run(
        ["git", "diff", "--name-only", "--diff-filter=U", "-z"],
        cwd=ROOT,
        check=True,
        capture_output=True,
        text=True,
    )
    unresolved = sorted(set(filter(None, result.stdout.split("\0"))))
    if unresolved:
        raise TemplateError(
            f"{label} left unresolved Git conflicts: "
            + ", ".join(repr(path) for path in unresolved)
            + ". Resolve and stage these files, refresh affected native lockfiles, "
            "then commit the update and rerun mise run template:update "
            "to continue any remaining templates."
        )


def update_all() -> None:
    """Update root and component templates sequentially using their native hooks."""
    clean_worktree()
    config = load_config()
    components = list(load_manifest(config).components)
    if public_mirror(config):
        template_environment(
            sources=[
                copier_metadata(directory)["_src_path"]
                for directory in [ROOT, *(ROOT / item.path for item in components)]
            ]
        )
    run_copier(["copier", "update", "--trust", "--defaults"])
    require_resolved_update("root template update")
    for component in components:
        current_config = load_config()
        options = []
        for key in ("public_mirror", "security_scans"):
            if key in current_config:
                options.extend(["--data", f"{key}={str(current_config[key]).lower()}"])
        if "use_tilt" in current_config:
            options.extend(["--data", "use_tilt=false"])
        run_copier(
            ["copier", "update", "--trust", "--defaults", *options],
            ROOT / component.path,
        )
        require_resolved_update(f"component {component.id!r} ({component.path}) update")
    sync()
    validate_repository()


def managed_paths() -> list[Path]:
    """Return monorepo files derived from the dynamic manifest."""
    return [
        ROOT / "mise.toml",
        ROOT / "hk.pkl",
        ROOT / ".gitlab/ci/generated.yml",
        *(
            [ROOT / "sonar-project.properties"]
            if load_config().get("security_scans", False)
            else []
        ),
    ]


def check_generated_state() -> None:
    """Verify synchronization is deterministic without retaining changes."""
    before = {
        path: path.read_bytes() if path.exists() else None for path in managed_paths()
    }
    try:
        sync()
        changed = [
            path.relative_to(ROOT)
            for path, content in before.items()
            if (path.read_bytes() if path.exists() else None) != content
        ]
    finally:
        for path, content in before.items():
            if content is None:
                path.unlink(missing_ok=True)
            else:
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(content)
    if changed:
        raise TemplateError(
            "generated files are stale: " + ", ".join(map(str, changed))
        )


def check_repository() -> None:
    """Validate config, Copier provenance, tasks, and generated state."""
    validate_repository()


def validate_repository() -> None:
    """Validate shared tooling, component registration, and derived integration."""
    config = load_config()
    if not (ROOT / ANSWERS_FILE).exists():
        raise TemplateError(f"missing root {ANSWERS_FILE}")
    copier_metadata(ROOT)
    if not (ROOT / "hk.pkl").is_file():
        raise TemplateError("missing root hk.pkl")
    manifest = load_manifest(config)
    for component in manifest.components:
        root = validate_component_path(component.path)
        if not root.is_dir():
            raise TemplateError(f"registered component is missing: {component.path}")
        for relative in (ANSWERS_FILE, "mise.toml", "hk.pkl"):
            if not (root / relative).is_file():
                raise TemplateError(f"missing {component.path}/{relative}")
        copier_metadata(root)
        lockfile = component_config(component, config).get("lockfile")
        if not isinstance(lockfile, str) or not (root / lockfile).is_file():
            raise TemplateError(f"missing {component.path}/{lockfile or 'lockfile'}")
    check_generated_state()
    run(["mise", "tasks", "ls", "--all"])
    if shutil.which("hk"):
        run(["hk", "validate"])
    print("repository configuration valid")


def switch_template_source(args: argparse.Namespace) -> None:
    """Review a root/component source transition without updating its revision."""
    clean_worktree()
    config = load_config()
    directory = ROOT
    if args.component:
        selected = next(
            (
                item
                for item in load_manifest(config).components
                if item.id == args.component
            ),
            None,
        )
        if selected is None:
            raise TemplateError(f"unknown component: {args.component}")
        directory = validate_component_path(selected.path)
    helper = source_helper()
    try:
        source = helper["relative_source"](args.source, ROOT, directory)
        previous = copier_metadata(directory)["_src_path"]
        helper["switch_source"](
            directory,
            source,
            env=template_environment(sources=[previous, source]),
        )
    except ValueError as error:
        raise TemplateError(str(error)) from error
    print(
        "template source changed; recorded revision preserved; review and commit before updating"
    )


def parser(config: dict[str, Any]) -> argparse.ArgumentParser:
    """Construct command help."""
    value = argparse.ArgumentParser(prog="monorepoctl")
    commands = value.add_subparsers(dest="command", required=True)
    commands.add_parser("status", help="report template freshness")
    commands.add_parser("update", help="update Copier applications")
    commands.add_parser("check", help="validate template-managed state")
    source = commands.add_parser(
        "source-switch", help="verify and change a Copier source"
    )
    source.add_argument(
        "--source", required=True, help="URL or path relative to repository root"
    )
    source.add_argument("--component", help="component id; omit for the root template")

    add = commands.add_parser("component-add", help="create a component")
    add.add_argument("--id", required=True)
    add.add_argument("--path", required=True)
    add.add_argument("--language", required=True)
    add.add_argument("--framework", required=True)
    add.add_argument("--delivery", choices=DELIVERIES, required=True)
    add.add_argument(
        "--source", help="template URL or path relative to repository root"
    )
    add.add_argument(
        "--vcs-ref", help="explicit template Git revision (tag, branch or commit)"
    )
    add.add_argument(
        "--project-kind", choices=("package", "scripts", "reactor"), default="package"
    )
    add.add_argument(
        "--maven-project-dir",
        help="existing Maven project directory, relative to the Java component",
    )
    add.add_argument(
        "--java-version",
        type=int,
        choices=(17, 21),
        help="Java component JDK major version",
    )
    add.add_argument(
        "--python-version",
        choices=("3.13", "3.14"),
        help="Python component release line",
    )
    add.add_argument(
        "--node-version",
        type=int,
        choices=(22, 24),
        help="Node.js component release line",
    )
    add.add_argument(
        "--go-version",
        choices=("1.25", "1.26", "1.27"),
        help="Go component release line",
    )
    add.add_argument("--skip-tasks", action="store_true", help=argparse.SUPPRESS)
    remove = commands.add_parser("component-remove", help="unregister a component")
    remove.add_argument("id")
    remove.add_argument("--delete", action="store_true")
    remove.add_argument("--confirm-id")
    commands.add_parser("sync", help="regenerate shared tooling integration")
    commands.add_parser("scaffold", help=argparse.SUPPRESS)
    aggregate = commands.add_parser(
        "run-task", help="run a capability-filtered component task"
    )
    aggregate.add_argument("task")
    sonar = commands.add_parser(
        "sonar", help="analyze all components with runtime Java metadata"
    )
    sonar.add_argument(
        "--print-arguments",
        action="store_true",
        help="print scanner arguments from already prepared Java inputs without contacting SonarQube",
    )

    return value


def main() -> int:
    """Dispatch one monorepo command."""
    try:
        config = load_config()
        args = parser(config).parse_args()
        handlers = {
            "run-task": lambda: run_component_task(args.task),
            "sonar": lambda: run_sonar(print_arguments=args.print_arguments),
            "status": status,
            "update": update_all,
            "check": check_repository,
            "source-switch": lambda: switch_template_source(args),
            "component-add": lambda: add_component(args),
            "component-remove": lambda: remove_component(args),
            "sync": sync,
            "scaffold": scaffold,
        }
        handlers[args.command]()
    except (TemplateError, OSError, subprocess.CalledProcessError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
