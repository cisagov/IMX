"""Offline Copier metadata checks and explicit template-source maintenance."""

from __future__ import annotations

import os
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlsplit


def local_source(source: str) -> bool:
    """Distinguish filesystem sources from URLs, Git aliases and SCP syntax."""
    return not re.match(r"^(?:[\w+.-]+://|[^/]+:)", source)


def relative_source(source: str, base: Path, destination: Path) -> str:
    """Interpret local selections at the root; store them relative to their app."""
    if not source or any(ord(char) < 32 for char in source):
        raise ValueError("Template source must be nonempty without control characters.")
    if not local_source(source):
        return source
    selected = (base / Path(source).expanduser()).resolve()
    if not selected.exists():
        raise ValueError("Selected local template source does not exist.")
    # External checkouts stay explicit; sources inside the repository relocate.
    return os.path.relpath(selected, destination)


def metadata_entries(text: str) -> list[tuple[str, str, int, int]]:
    """Read reserved scalar locations, folding Copier's indented continuations."""
    lines = text.splitlines()
    entries = []
    for start, line in enumerate(lines):
        match = re.match(
            r"^(?:(_src_path|_commit)|'(_src_path|_commit)'|\"(_src_path|_commit)\"):\s*(.*)$",
            line,
        )
        if not match:
            continue
        key = next(value for value in match.groups()[:3] if value)
        scalar = match.group(4).strip()
        end = start + 1
        blank = False
        for index in range(end, len(lines)):
            continuation = lines[index]
            if not continuation.strip():
                blank = True
                continue
            if not continuation[0].isspace():
                break
            if blank:
                raise ValueError(
                    f"Copier metadata must not contain line breaks: {key}."
                )
            # YAML double-quoted scalars may escape a physical line ending;
            # ordinary wrapping folds it to a space, including single quotes.
            escaped = (
                scalar.startswith('"') and (len(scalar) - len(scalar.rstrip("\\"))) % 2
            )
            scalar = (
                scalar[:-1] + continuation.lstrip()
                if escaped
                else scalar + " " + continuation.strip()
            )
            end = index + 1
        entries.append((key, scalar, start, end))
    return entries


def read_metadata(path: Path) -> dict[str, str]:
    """Read only Copier's reserved YAML string metadata.

    Copier writes these keys as plain, single-quoted, or JSON-compatible
    double-quoted scalars, sometimes wrapped across indented lines. Application
    answers are neither parsed nor compared.
    No Git command, server lookup or dependency resolution occurs here.
    """
    metadata: dict[str, str] = {}
    for key, scalar, _, _ in metadata_entries(path.read_text()):
        if key in metadata:
            raise ValueError(f"Duplicate Copier metadata key: {key}.")
        if scalar.startswith('"'):
            try:
                value, end = json.JSONDecoder().raw_decode(scalar)
            except ValueError:
                raise ValueError(f"Invalid Copier metadata string: {key}.") from None
            if scalar[end:].strip() and not scalar[end:].lstrip().startswith("#"):
                raise ValueError(f"Invalid Copier metadata string: {key}.")
        elif scalar.startswith("'"):
            quoted = re.fullmatch(r"'((?:[^']|'')*)'\s*(?:#.*)?", scalar)
            if not quoted:
                raise ValueError(f"Invalid Copier metadata string: {key}.")
            value = quoted.group(1).replace("''", "'")
        else:
            value = re.split(r"\s+#", scalar, maxsplit=1)[0].strip()
            # Match YAML 1.1 implicit typing used by Copier, without rejecting
            # string refs such as 08, 1.0e10 or a mixed-case boolean-looking ref.
            implicit = (
                value in {"~", "null", "Null", "NULL"}
                or any(
                    value in {word, word.title(), word.upper()}
                    for word in ("yes", "no", "true", "false", "on", "off")
                )
                or re.fullmatch(
                    r"[-+]?(?:0b[01_]+|0[0-7_]+|0|[1-9][0-9_]*|0x[0-9a-fA-F_]+|[1-9][0-9_]*(?::[0-5]?[0-9])+)",
                    value,
                )
                or re.fullmatch(
                    r"(?:[-+]?[0-9][0-9_]*\.[0-9_]*(?:[eE][-+][0-9]+)?|\.[0-9][0-9_]*(?:[eE][-+][0-9]+)?|[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\.[0-9_]*|[-+]?\.(?:inf|Inf|INF)|\.(?:nan|NaN|NAN))",
                    value,
                )
                or re.fullmatch(
                    r"(?:[0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}(?:[Tt]|[ \t]+)[0-9]{1,2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]*)?(?:[ \t]*(?:Z|[-+][0-9]{1,2}(?::[0-9]{2})?))?)",
                    value,
                )
            )
            if implicit or value.startswith(tuple("[{|>&*!")):
                raise ValueError(f"Copier metadata must be a string: {key}.")
        if (
            not isinstance(value, str)
            or not value
            or any(ord(char) < 32 for char in value)
        ):
            raise ValueError(f"Copier metadata must be a nonempty string: {key}.")
        metadata[key] = value
    source = metadata.get("_src_path")
    if not source:
        raise ValueError("Copier metadata is missing _src_path.")
    # Plain unversioned directory copies legitimately have no _commit.
    if "_commit" not in metadata and (
        not local_source(source)
        or source.endswith(".bundle")
        or ((path.parent / source) / ".git").exists()
    ):
        raise ValueError("Versioned Copier metadata is missing _commit.")
    return metadata


def source_environment(
    environ: dict[str, str] | None = None, *, sources: list[str] | None = None
) -> dict[str, str]:
    """Return a child environment without storing a hostname in the repository."""
    env = dict(os.environ if environ is None else environ)
    if sources is not None and not any(
        source.startswith("template-factory:") for source in sources
    ):
        return env
    base = env.get("TEMPLATE_GIT_BASE_URL") or env.get("CI_SERVER_URL")
    if not base:
        raise ValueError(
            "Set TEMPLATE_GIT_BASE_URL (or CI_SERVER_URL) for template maintenance. "
            "Ordinary build, test and hooks do not require template access."
        )
    parsed = urlsplit(base)
    if (
        parsed.scheme not in {"https", "http", "ssh", "file"}
        or parsed.query
        or parsed.fragment
        or parsed.password
        or (parsed.username and parsed.scheme != "ssh")
        or any(ord(char) < 32 for char in base)
        or (parsed.scheme != "file" and not parsed.hostname)
        or (
            parsed.scheme == "file"
            and (parsed.netloc or not parsed.path.startswith("/"))
        )
    ):
        raise ValueError(
            "Template source base must be a credential-free Git server URL."
        )
    try:
        count = int(env.get("GIT_CONFIG_COUNT", "0"))
        if count < 0:
            raise ValueError
    except ValueError:
        raise ValueError("GIT_CONFIG_COUNT must be a nonnegative integer.") from None
    env[f"GIT_CONFIG_KEY_{count}"] = f"url.{base.rstrip('/')}/.insteadOf"
    env[f"GIT_CONFIG_VALUE_{count}"] = "template-factory:"
    env["GIT_CONFIG_COUNT"] = str(count + 1)
    return env


def switch_source(
    directory: Path, source: str, *, env: dict[str, str] | None = None
) -> None:
    """Change source only when both histories contain the exact recorded commit."""
    answers = directory / ".copier-answers.yml"
    metadata = read_metadata(answers)
    revision = metadata.get("_commit")
    if not revision:
        raise ValueError("Source transitions require a recorded Git revision.")
    commits = []
    with tempfile.TemporaryDirectory(prefix="template-source-review-") as scratch:
        for index, selected in enumerate((metadata["_src_path"], source)):
            clone = Path(scratch) / str(index)
            subprocess.run(
                [
                    "git",
                    "clone",
                    "--quiet",
                    "--bare",
                    "--no-hardlinks",
                    "--",
                    selected,
                    str(clone),
                ],
                cwd=directory,
                env=env,
                check=True,
            )
            result = subprocess.run(
                [
                    "git",
                    "rev-parse",
                    "--verify",
                    "--end-of-options",
                    f"{revision}^{{commit}}",
                ],
                cwd=clone,
                env=env,
                check=True,
                capture_output=True,
                text=True,
            )
            commits.append(result.stdout.strip())
    if commits[0] != commits[1]:
        raise ValueError(
            "Source transition rejected: recorded revision resolves to different commits."
        )
    original = answers.read_text()
    spans = [
        (start, end)
        for key, _, start, end in metadata_entries(original)
        if key == "_src_path"
    ]
    if len(spans) != 1:
        raise ValueError("Source transition requires one _src_path metadata entry.")
    start, end = spans[0]
    lines = original.splitlines(keepends=True)
    lines[start:end] = ["_src_path: " + json.dumps(source, ensure_ascii=False) + "\n"]
    answers.write_text("".join(lines))


def main() -> int:
    try:
        if len(sys.argv) < 2:
            raise ValueError("Provide the Copier command to run.")
        if sys.argv[1] == "check":
            read_metadata(Path(".copier-answers.yml"))
            print(
                "Copier metadata valid (offline; authenticity and publication not checked)."
            )
            return 0
        source = (
            sys.argv[-2]
            if Path(sys.argv[1]).name == "copier" and sys.argv[2:3] == ["copy"]
            else read_metadata(Path(".copier-answers.yml"))["_src_path"]
        )
        return subprocess.run(
            sys.argv[1:], env=source_environment(sources=[source]), check=False
        ).returncode
    except (OSError, ValueError) as error:
        print(str(error), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
