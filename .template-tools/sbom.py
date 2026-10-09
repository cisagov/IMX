# /// script
# requires-python = ">=3.11"
# dependencies = ["jsonschema==4.26.0"]
# [tool.uv]
# exclude-newer = "7 days"
# ///
"""Generate private CycloneDX 1.7 inventories and validate with vendored schemas."""

from __future__ import annotations

import argparse
import copy
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import uuid
from pathlib import Path

from jsonschema import Draft7Validator, FormatChecker
from jsonschema.protocols import Validator
from referencing import Registry, Resource
from referencing.exceptions import NoSuchResource

SCHEMA_DIR = Path(__file__).resolve().with_name("sbom-schemas")
SCHEMA_URL = "http://cyclonedx.org/schema/bom-1.7.schema.json"
IMAGE_PATTERN = re.compile(
    r"(?P<registry>[a-zA-Z0-9][a-zA-Z0-9.:-]*)/"
    r"[a-zA-Z0-9][a-zA-Z0-9._/-]*@sha256:[0-9a-f]{64}"
)
SKIP_DIRS = (
    ".git",
    ".venv",
    ".mise",
    "node_modules",
    "dist",
    "build",
    "target",
    "coverage",
    ".cache",
    ".pytest_cache",
    ".ruff_cache",
    ".mypy_cache",
    "__pycache__",
    ".gradle",
    ".next",
    ".angular",
    ".nx",
    ".trivycache",
)
GROUP_PROPERTY = "template-factory:inventory-group"


def run(command: list[str], cwd: Path) -> str:
    """Keep subprocess diagnostics private: tools can include credentials or paths."""
    result = subprocess.run(
        command, cwd=cwd, capture_output=True, text=True, check=False
    )
    if result.returncode:
        raise ValueError(
            f"{command[0]} {command[1]} failed (exit {result.returncode})."
        )
    return result.stdout


def load_json(path: Path) -> dict:
    try:
        value = json.loads(path.read_text())
    except (OSError, UnicodeError, json.JSONDecodeError) as error:
        raise ValueError(f"Cannot read valid JSON from {path.name}.") from error
    if not isinstance(value, dict):
        raise ValueError(f"{path.name} must contain a JSON object.")
    return value


def reject_remote(uri: str) -> Resource:
    raise NoSuchResource(ref=uri)


def validator() -> Validator:
    """Resolve only vendored references, never HTTP or a caller-provided schema."""
    origin = load_json(SCHEMA_DIR / "origins.json")
    registry = Registry(retrieve=reject_remote)
    schemas = {}
    for item in origin["files"]:
        name = item["file"]
        if not name.endswith(".json"):
            continue
        path = SCHEMA_DIR / name
        if hashlib.sha256(path.read_bytes()).hexdigest() != item["sha256"]:
            raise ValueError(f"Vendored schema integrity check failed: {name}.")
        schema = load_json(path)
        schemas[name] = schema
        resource = Resource.from_contents(schema)
        for uri in (schema["$id"], schema["$id"].replace("http://", "https://")):
            registry = registry.with_resource(uri, resource)
    return Draft7Validator(
        schemas["bom-1.7.schema.json"],
        registry=registry,
        format_checker=FormatChecker(),
    )


def validate(bom: dict) -> None:
    if bom.get("bomFormat") != "CycloneDX" or bom.get("specVersion") != "1.7":
        raise ValueError("SBOM must declare CycloneDX specVersion 1.7.")
    errors = list(validator().iter_errors(bom))
    if errors:
        # Do not echo instance values: a malformed document can contain secrets.
        error = errors[0]
        location = "/".join(map(str, error.absolute_path)) or "document"
        raise ValueError(
            f"CycloneDX 1.7 validation failed at {location} ({error.validator})."
        )
    references: set[str] = set()

    def collect(value):
        if isinstance(value, dict):
            if reference := value.get("bom-ref"):
                if reference in references:
                    raise ValueError(
                        "CycloneDX document contains duplicate bom-ref identifiers."
                    )
                references.add(reference)
            for child in value.values():
                collect(child)
        elif isinstance(value, list):
            for child in value:
                collect(child)

    collect(bom)
    for dependency in bom.get("dependencies", []):
        for reference in [
            dependency["ref"],
            *dependency.get("dependsOn", []),
            *dependency.get("provides", []),
        ]:
            if reference not in references:
                raise ValueError(
                    "CycloneDX dependency points to a missing bom-ref identifier."
                )


def write_bom(path: Path, bom: dict) -> None:
    validate(bom)
    path.write_text(json.dumps(bom, indent=2) + "\n")


def immutable_image(image: str) -> str:
    match = IMAGE_PATTERN.fullmatch(image)
    if not match or not (
        match["registry"] == "localhost"
        or any(char in match["registry"] for char in ".:")
    ):
        raise ValueError("Image must include a registry and immutable @sha256: digest.")
    return match["registry"].lower()


def trivy(
    target: str,
    output: Path,
    cwd: Path,
    *,
    image: bool = False,
    development: bool = False,
) -> dict:
    command = [
        "trivy",
        "image" if image else "fs",
        "--disable-telemetry",
        "--skip-version-check",
        "--offline-scan",
        "--server",
        "",
        "--format",
        "cyclonedx",
        "--output",
        str(output),
    ]
    if not image:
        for directory in SKIP_DIRS:
            command.extend(["--skip-dirs", directory, "--skip-dirs", f"**/{directory}"])
        command.append(f"--include-dev-deps={'true' if development else 'false'}")
    command.append(target)
    run(command, cwd)
    bom = load_json(output)
    validate(bom)
    return bom


def repository_root(cwd: Path, explicit: str | None) -> Path:
    if explicit:
        root = Path(explicit).resolve()
    else:
        root = next(
            (path for path in (cwd, *cwd.parents) if (path / ".git").exists()), cwd
        )
    if not root.is_dir() or not cwd.is_relative_to(root):
        raise ValueError("Working directory must be inside --repository-root.")
    return root


def json_command(command: list[str], cwd: Path):
    try:
        return json.loads(run(command, cwd))
    except json.JSONDecodeError as error:
        raise ValueError(
            f"{command[0]} did not return valid inventory JSON."
        ) from error


def project_path(value: str, cwd: Path, root: Path) -> str | None:
    path = Path(value)
    if not path.is_absolute():
        path = cwd / path
    path = path.resolve()
    return path.relative_to(root).as_posix() if path.is_relative_to(root) else None


def tool_component(name: str, version: str, source: str) -> dict:
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._+-]*", version):
        raise ValueError("A mise tool did not report a resolved, portable version.")
    identity = hashlib.sha256(f"{name}@{version}".encode()).hexdigest()[:24]
    return {
        "type": "application",
        "bom-ref": f"mise-tool:{identity}",
        "name": name,
        "version": version,
        "properties": [
            {"name": GROUP_PROPERTY, "value": "build-tool"},
            {"name": "template-factory:tool-source", "value": source},
            {
                "name": "template-factory:tool-coverage",
                "value": "top-level resolved tool; transitive contents not inventoried",
            },
        ],
    }


def mise_tools(cwd: Path, root: Path) -> list[dict]:
    configs = json_command(["mise", "config", "ls", "--json"], cwd)
    inventory = json_command(["mise", "ls", "--current", "--json"], cwd)
    if not isinstance(configs, list) or not isinstance(inventory, dict):
        raise ValueError("Unsupported mise inventory format.")
    declared = set()
    for config in configs:
        if not isinstance(config, dict) or not isinstance(config.get("path"), str):
            raise ValueError("Unsupported mise configuration records.")
        tools = config.get("tools", [])
        if not isinstance(tools, list) or any(
            not isinstance(tool, str) for tool in tools
        ):
            raise ValueError("Unsupported mise tool declarations.")
        if project_path(config["path"], cwd, root) is not None:
            declared.update(tools)
    if not declared:
        raise ValueError("No project-scoped mise tool declarations were found.")
    components = []
    found = set()
    for name, records in sorted(inventory.items()):
        if not isinstance(name, str) or not isinstance(records, list):
            raise ValueError("Unsupported mise version records.")
        for record in records:
            if not isinstance(record, dict):
                raise ValueError("Unsupported mise version records.")
            source = record.get("source", {})
            config_path = source.get("path") if isinstance(source, dict) else None
            relative = (
                project_path(config_path, cwd, root)
                if isinstance(config_path, str) and config_path
                else None
            )
            if relative is None or not record.get("active"):
                continue
            if name not in declared:
                continue
            if record.get("installed") is not True:
                raise ValueError(f"Declared mise tool is not installed: {name}.")
            version = record.get("version")
            if not isinstance(version, str) or not version:
                raise ValueError(f"Declared mise tool has no resolved version: {name}.")
            components.append(tool_component(name, version, relative))
            found.add(name)
    if missing := declared - found:
        raise ValueError(
            "Declared mise tools missing from active project inventory: "
            + ", ".join(sorted(missing))
        )
    match = re.match(
        r"(?:mise\s+)?([0-9]+\.[0-9]+\.[0-9]+(?:[-+][\w.-]+)?)",
        run(["mise", "--version"], cwd),
    )
    if not match:
        raise ValueError("Cannot determine the running mise version.")
    components.append(tool_component("mise", match[1], "running tool manager"))
    return list({item["bom-ref"]: item for item in components}.values())


def property_value(document: dict, name: str, value: str) -> None:
    properties = document.setdefault("properties", [])
    properties[:] = [item for item in properties if item.get("name") != name]
    properties.append({"name": name, "value": value})


def source_metadata(bom: dict, label: str) -> None:
    bom["$schema"] = SCHEMA_URL
    metadata = bom.setdefault("metadata", {})
    metadata["lifecycles"] = [{"phase": "pre-build"}]
    property_value(metadata, "template-factory:inventory-kind", label)
    property_value(
        metadata,
        "template-factory:coverage",
        "Recognized source dependency files; not a scan of a final distributable.",
    )
    bom.setdefault("compositions", []).append({"aggregate": "incomplete"})


def namespace(bom: dict, prefix: str) -> dict:
    references = {}

    def collect(value):
        if isinstance(value, dict):
            if isinstance(value.get("bom-ref"), str):
                references[value["bom-ref"]] = prefix + value["bom-ref"]
            for child in value.values():
                collect(child)
        elif isinstance(value, list):
            for child in value:
                collect(child)

    def replace(value, key=""):
        if isinstance(value, str) and key in {
            "bom-ref",
            "ref",
            "dependsOn",
            "provides",
            "assemblies",
            "dependencies",
        }:
            return references.get(value, value)
        if isinstance(value, dict):
            return {
                child_key: replace(child, child_key)
                for child_key, child in value.items()
            }
        if isinstance(value, list):
            return [replace(child, key) for child in value]
        return value

    collect(bom)
    return replace(bom)


def build_inventory(
    bom: dict, tools: list[dict], runner: dict | None, runner_ref: str
) -> dict:
    bom = copy.deepcopy(bom)
    source_metadata(bom, "source-development-and-build-tools")
    metadata = bom["metadata"]
    metadata["lifecycles"] = [{"phase": "pre-build"}, {"phase": "build"}]
    root_component = metadata.get("component")
    components = bom.setdefault("components", [])
    source_refs = []
    if root_component:
        root_component.setdefault("bom-ref", "build-source")
        property_value(
            root_component, GROUP_PROPERTY, "source-with-development-dependencies"
        )
        components.append(root_component)
        source_refs.append(root_component["bom-ref"])
    for component in components:
        property_value(
            component, GROUP_PROPERTY, "source-with-development-dependencies"
        )
    components.extend(tools)
    inventory_ref = "build-inventory:" + str(uuid.uuid4())
    metadata["component"] = {
        "type": "platform",
        "name": "Build inventory",
        "bom-ref": inventory_ref,
    }
    roots = source_refs + [tool["bom-ref"] for tool in tools]
    if runner:
        runner = namespace(runner, "runner-image:")
        image_root = runner.get("metadata", {}).get("component")
        if not image_root or "bom-ref" not in image_root:
            raise ValueError("Runner image SBOM has no identifiable root component.")
        image_components = [image_root] + runner.get("components", [])
        for component in image_components:
            property_value(component, GROUP_PROPERTY, "build-image")
        components.extend(image_components)
        roots.append(image_root["bom-ref"])
        for key in ("dependencies", "compositions", "services"):
            bom.setdefault(key, []).extend(runner.get(key, []))
        property_value(metadata, "template-factory:build-image", runner_ref)
    bom.setdefault("dependencies", []).append(
        {"ref": inventory_ref, "dependsOn": roots}
    )
    property_value(
        metadata,
        "template-factory:coverage",
        (
            "Source including development dependencies and resolved top-level project mise tools. "
            + (
                "Build image scanned by digest. "
                if runner
                else "Build image and host OS not inventoried. "
            )
            + "Tool transitive contents and mutable job additions are not fully inventoried."
        ),
    )
    # A build image cannot account for every tool installed or modified during a job.
    bom["compositions"].append(
        {"aggregate": "incomplete", "assemblies": [inventory_ref]}
    )
    bom["serialNumber"] = "urn:uuid:" + str(uuid.uuid4())
    return bom


def generate_source(args: argparse.Namespace) -> list[Path]:
    cwd = Path.cwd().resolve()
    output = Path(args.output_dir).resolve()
    names = ("sbom.cdx.json", "sbom.build.cdx.json")
    for name in names:
        (output / name).unlink(missing_ok=True)
    source = Path(args.source).resolve()
    if not source.is_dir():
        raise ValueError("Source must be an existing directory.")
    root = repository_root(cwd, args.repository_root)
    if args.build_image:
        registry = immutable_image(args.build_image)
        if (
            not args.build_image_registry
            or registry != args.build_image_registry.lower()
        ):
            raise ValueError(
                "Build image registry must match the explicitly approved --build-image-registry."
            )
    tools = mise_tools(cwd, root)
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".sbom-", dir=output) as temporary:
        directory = Path(temporary)
        production = trivy(".", directory / "production.raw.json", source)
        development = trivy(
            ".", directory / "development.raw.json", source, development=True
        )
        runner = (
            trivy(args.build_image, directory / "runner.raw.json", cwd, image=True)
            if args.build_image
            else None
        )
        source_metadata(production, "source-runtime-dependencies")
        build = build_inventory(development, tools, runner, args.build_image)
        for name, bom in zip(names, (production, build), strict=True):
            write_bom(directory / name, bom)
        for name in names:
            os.replace(directory / name, output / name)
    return [output / name for name in names]


def generate_image(args: argparse.Namespace) -> list[Path]:
    output = Path(args.output_dir).resolve()
    (output / "sbom.image.cdx.json").unlink(missing_ok=True)
    immutable_image(args.image)
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".sbom-", dir=output) as temporary:
        path = Path(temporary) / "sbom.image.cdx.json"
        bom = trivy(args.image, path, Path.cwd(), image=True)
        metadata = bom.setdefault("metadata", {})
        metadata["lifecycles"] = [{"phase": "post-build"}]
        property_value(metadata, "template-factory:inventory-kind", "artifact-image")
        property_value(metadata, "template-factory:artifact", args.image)
        bom.setdefault("compositions", []).append({"aggregate": "incomplete"})
        write_bom(path, bom)
        os.replace(path, output / path.name)
    return [output / "sbom.image.cdx.json"]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    source = commands.add_parser(
        "source", help="Source runtime and development/build inventories"
    )
    source.add_argument("--source", default=".")
    source.add_argument("--output-dir", default="dist")
    source.add_argument("--repository-root")
    source.add_argument("--build-image", default=os.environ.get("SBOM_BUILD_IMAGE", ""))
    source.add_argument(
        "--build-image-registry",
        default=os.environ.get("SBOM_BUILD_IMAGE_REGISTRY", ""),
    )
    image = commands.add_parser("image", help="Scan an immutable artifact image")
    image.add_argument("--image", required=True)
    image.add_argument("--output-dir", default="dist")
    check = commands.add_parser(
        "validate", help="Validate existing SBOMs without network access"
    )
    check.add_argument("files", nargs="+")
    args = parser.parse_args(argv)
    try:
        if args.command == "validate":
            for name in args.files:
                validate(load_json(Path(name)))
        else:
            paths = (
                generate_source(args)
                if args.command == "source"
                else generate_image(args)
            )
            for path in paths:
                print(f"Validated CycloneDX 1.7: {path.name}")
    except (OSError, ValueError) as error:
        print(f"SBOM generation failed: {error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
