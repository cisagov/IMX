"""Read an existing release from Git without creating a version or publishing."""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys

VERSION = r"(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?"
HEADING = re.compile(
    rf"^#{{1,2}}\s+\[?v?(?P<version>{VERSION})(?=\]|\s|\(|$)", re.MULTILINE
)


def git(*args: str) -> str:
    result = subprocess.run(["git", *args], capture_output=True, text=True, check=False)
    if result.returncode:
        raise ValueError("Release tag or its committed CHANGELOG.md is unavailable.")
    return result.stdout


def release_info(tag: str) -> dict[str, str | int]:
    """Return the immutable tag target and that version's exact changelog section."""
    if not re.fullmatch(rf"v?{VERSION}", tag):
        raise ValueError(
            "Provide an existing semantic version tag, for example v1.2.3."
        )
    ref = f"refs/tags/{tag}"
    git("check-ref-format", ref)
    commit = git("rev-parse", "--verify", f"{ref}^{{commit}}").strip()
    changelog = git("show", f"{commit}:CHANGELOG.md")
    version = tag.removeprefix("v")
    headings = list(HEADING.finditer(changelog))
    matches = [
        index for index, heading in enumerate(headings) if heading["version"] == version
    ]
    if len(matches) != 1:
        raise ValueError(
            "Tagged CHANGELOG.md must contain exactly one section for this version."
        )
    index = matches[0]
    start = headings[index].start()
    end = headings[index + 1].start() if index + 1 < len(headings) else len(changelog)
    return {
        "schema_version": 1,
        "tag": tag,
        "commit": commit,
        "version": version,
        "notes": changelog[start:end].strip() + "\n",
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "tag",
        help="Existing version tag, already created by the authoritative release pipeline.",
    )
    args = parser.parse_args()
    try:
        print(json.dumps(release_info(args.tag), indent=2))
    except (OSError, ValueError) as error:
        print(str(error), file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
