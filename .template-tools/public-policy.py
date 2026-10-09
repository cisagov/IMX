"""Check publishable Git content without printing matched values or source lines."""

from __future__ import annotations

import argparse
import fnmatch
import ipaddress
import json
import os
import re
import subprocess
import sys
import tomllib
from pathlib import Path, PurePosixPath
from urllib.parse import urlsplit

PRIVATE_HOST = re.compile(
    rb"(?i)(?<![a-z0-9_.-])(?:[a-z0-9-]+[.])+(?:internal|corp|lan|local)"
    rb"(?![a-z0-9_.-])"
)
URL = re.compile(rb"(?i)\b[a-z][a-z0-9+.-]*://[^\x00-\x20\"'`<>]+")
DOCUMENTATION_NETWORKS = tuple(
    ipaddress.ip_network(value)
    for value in ("192.0.2.0/24", "198.51.100.0/24", "203.0.113.0/24", "2001:db8::/32")
)
POLICY_FILE = ".public-policy.toml"


class Policy:
    """Small explicit policy shared by local hooks and internal automation."""

    def __init__(self, data: bytes) -> None:
        config = tomllib.loads(data.decode("utf-8"))
        if set(config) - {
            "enabled",
            "forbidden_patterns",
            "forbidden_paths",
            "forbidden_path_patterns",
            "forbid_dotenv_values",
        }:
            raise ValueError("Unknown public policy option.")
        self.enabled = config.get("enabled")
        if not isinstance(self.enabled, bool):
            raise ValueError("Public policy requires a boolean enabled setting.")
        for name in (
            "forbidden_patterns",
            "forbidden_paths",
            "forbidden_path_patterns",
        ):
            value = config.get(name, [])
            if not isinstance(value, list) or any(
                not isinstance(item, str) for item in value
            ):
                raise ValueError("Public policy rules must be lists of strings.")
        self.patterns = [
            re.compile(pattern.encode())
            for pattern in config.get("forbidden_patterns", [])
        ]
        self.paths = config.get("forbidden_paths", [])
        self.path_patterns = [
            re.compile(pattern) for pattern in config.get("forbidden_path_patterns", [])
        ]
        self.forbid_dotenv_values = config.get("forbid_dotenv_values", False)
        if not isinstance(self.forbid_dotenv_values, bool):
            raise ValueError("forbid_dotenv_values must be a boolean.")

    def rules(self, data: bytes, path: str) -> set[str]:
        result = content_rules(data) | (path_rules(path, data) if path else set())
        if any(pattern.search(data) for pattern in self.patterns):
            result.add("configured-content")
        if path and any(fnmatch.fnmatchcase(path, pattern) for pattern in self.paths):
            result.add("configured-path")
        if path and any(pattern.search(path) for pattern in self.path_patterns):
            result.add("configured-path")
        if (
            self.forbid_dotenv_values
            and PurePosixPath(path).name == ".env"
            and any(
                line.strip() and not line.lstrip().startswith(b"#")
                for line in data.splitlines()
            )
        ):
            result.add("runtime-environment-file")
        return result


class ShallowHistoryError(RuntimeError):
    """A shallow checkout cannot establish readiness of the mirrored history."""


def content_rules(data: bytes) -> set[str]:
    """Inspect bytes directly so binary metadata is not silently excluded."""
    rules: set[str] = set()
    for match in PRIVATE_HOST.finditer(data):
        host = match.group().lower()
        if host == b"host.docker.internal":
            continue
        # This registered media type is vocabulary, not an operational hostname.
        if host == b"vnd.dtg." + b"local" and data[: match.start()].endswith(
            b"application/"
        ):
            continue
        rules.add("private-host")
    for match in URL.finditer(data):
        try:
            parsed = urlsplit(match.group().decode("ascii", errors="ignore"))
            host = parsed.hostname or ""
        except ValueError:
            continue
        if parsed.username is not None or parsed.password is not None:
            rules.add("url-credentials")
        try:
            address = ipaddress.ip_address(host.split("%", 1)[0])
        except ValueError:
            if re.fullmatch(r"[0-9]+(?:[.][0-9]+)*", host):
                rules.add("numeric-url-host")
            continue
        address = getattr(address, "ipv4_mapped", None) or address
        if not address.is_loopback and not any(
            address in network for network in DOCUMENTATION_NETWORKS
        ):
            rules.add("numeric-url-host")
    return rules


def path_rules(path: str, data: bytes) -> set[str]:
    """Local environment files never belong in a public Git tree."""
    name = PurePosixPath(path).name.lower()
    if name == ".env.local" or re.fullmatch(r"[.]env[.].+[.]local", name):
        return {"runtime-environment-file"}
    return set()


def git(root: Path, *args: str) -> bytes:
    result = subprocess.run(
        ["git", "-C", str(root), *args],
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        check=False,
    )
    if result.returncode:
        raise RuntimeError("Git inspection failed; no source content was printed.")
    return result.stdout


class Objects:
    """Read Git objects through one process instead of spawning once per blob."""

    def __init__(self, root: Path) -> None:
        self.process = subprocess.Popen(
            ["git", "-C", str(root), "cat-file", "--batch"],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
        )

    def read(self, object_id: str) -> tuple[str, bytes]:
        assert self.process.stdin is not None
        assert self.process.stdout is not None
        self.process.stdin.write(object_id.encode("ascii") + b"\n")
        self.process.stdin.flush()
        header = self.process.stdout.readline().split()
        if len(header) != 3:
            raise RuntimeError("Git object could not be read.")
        size = int(header[2])
        content = self.process.stdout.read(size)
        if len(content) != size or self.process.stdout.read(1) != b"\n":
            raise RuntimeError("Git object was incomplete.")
        return header[1].decode("ascii"), content

    def close(self) -> None:
        if self.process.stdin is not None:
            self.process.stdin.close()
        if self.process.stdout is not None:
            self.process.stdout.close()
        self.process.wait()


class Audit:
    def __init__(self, policy: Policy) -> None:
        self.policy = policy
        self.findings: set[tuple[str, str, str]] = set()
        self.inspected = 0

    def add(self, rules: set[str], path: str = "", object_id: str = "") -> None:
        self.findings.update((path, object_id, rule) for rule in rules)

    def inspect(self, data: bytes, path: str = "", object_id: str = "") -> None:
        self.inspected += 1
        self.add(
            self.policy.rules(data, path),
            path,
            object_id,
        )

    def report(self) -> list[dict[str, str]]:
        return [
            {
                key: value
                for key, value in (
                    ("path", path),
                    ("object", object_id),
                    ("rule", rule),
                )
                if value
            }
            for path, object_id, rule in sorted(self.findings)
        ]


def working_tree(root: Path, audit: Audit) -> None:
    paths = git(
        root, "ls-files", "-z", "--cached", "--others", "--exclude-standard"
    ).split(b"\0")
    for raw_path in sorted(set(paths) - {b""}):
        path = os.fsdecode(raw_path)
        target = root / path
        try:
            data = (
                os.fsencode(os.readlink(target))
                if target.is_symlink()
                else target.read_bytes()
            )
        except FileNotFoundError:
            # A tracked deletion contributes no bytes to the next public tree.
            continue
        if target.is_dir():
            raise RuntimeError(
                "A tracked directory cannot be inspected as file content."
            )
        audit.inspect(data, path)


def staged(root: Path, audit: Audit, *, changed_only: bool = False) -> None:
    if git(root, "ls-files", "--unmerged", "-z"):
        raise RuntimeError("Resolve unmerged index entries before publication.")
    changed = None
    if changed_only:
        changed = set(
            git(
                root, "diff", "--cached", "--name-only", "--diff-filter=ACMRT", "-z"
            ).split(b"\0")
        )
        # A changed policy must be applied to the entire proposed tree.
        if POLICY_FILE.encode() in changed:
            changed = None
    objects = Objects(root)
    try:
        for record in git(root, "ls-files", "--stage", "-z").split(b"\0"):
            if not record:
                continue
            metadata, path = record.split(b"\t", 1)
            if changed is not None and path not in changed:
                continue
            mode, object_id, _stage = metadata.split()
            if mode == b"160000":
                raise RuntimeError(
                    "Submodule contents require a separate public mirror audit."
                )
            oid = object_id.decode("ascii")
            _, data = objects.read(oid)
            audit.inspect(data, os.fsdecode(path), oid)
    finally:
        objects.close()


def tree_entries(data: bytes, hash_size: int) -> list[tuple[str, str, str]]:
    entries = []
    offset = 0
    while offset < len(data):
        end = data.index(b"\0", offset)
        mode, name = data[offset:end].split(b" ", 1)
        oid = data[end + 1 : end + 1 + hash_size].hex()
        entries.append((mode.decode("ascii"), os.fsdecode(name), oid))
        offset = end + 1 + hash_size
    return entries


def history(root: Path, audit: Audit) -> None:
    # --all includes local branches, remote-tracking branches, and tags, including
    # objects no longer present in the current checkout. Unreachable objects are
    # not part of a Git mirror and are intentionally outside this mode.
    if git(root, "rev-parse", "--is-shallow-repository").strip() == b"true":
        raise ShallowHistoryError
    ids = (
        git(root, "rev-list", "--objects", "--all", "--no-object-names")
        .decode("ascii")
        .splitlines()
    )
    objects = Objects(root)
    trees: dict[str, bytes] = {}
    blobs: dict[str, bytes] = {}
    roots: set[str] = set()
    try:
        for oid in ids:
            kind, data = objects.read(oid)
            if kind == "tree":
                trees[oid] = data
            elif kind == "blob":
                blobs[oid] = data
                audit.inspected += 1
            elif kind in {"commit", "tag"}:
                audit.inspect(data, object_id=oid)
                if kind == "commit":
                    roots.add(
                        data.split(b"\n", 1)[0].removeprefix(b"tree ").decode("ascii")
                    )
                elif data.startswith(b"object ") and b"\ntype tree\n" in data:
                    roots.add(
                        data.split(b"\n", 1)[0].removeprefix(b"object ").decode("ascii")
                    )
        paths: dict[str, set[str]] = {}
        visited: set[tuple[str, str]] = set()

        def walk(tree: str, prefix: str = "") -> None:
            key = (tree, prefix)
            if key in visited:
                return
            visited.add(key)
            for mode, name, oid in tree_entries(trees[tree], len(tree) // 2):
                path = f"{prefix}/{name}" if prefix else name
                if mode == "40000":
                    walk(oid, path)
                elif mode == "160000":
                    audit.add({"submodule-requires-audit"}, path, oid)
                else:
                    paths.setdefault(oid, set()).add(path)

        for tree in roots:
            walk(tree)
        for oid, data in blobs.items():
            names = paths.get(oid, {""})
            for path in names:
                audit.add(audit.policy.rules(data, path), path, oid)
    finally:
        objects.close()


def identities(root: Path, audit: Audit) -> None:
    audit.inspect(git(root, "var", "GIT_AUTHOR_IDENT"), "commit-author")
    audit.inspect(git(root, "var", "GIT_COMMITTER_IDENT"), "commit-committer")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument(
        "--staged",
        action="store_true",
        help="Inspect changed staged blobs; use the staged policy.",
    )
    modes.add_argument(
        "--index", action="store_true", help="Inspect every file in the staged tree."
    )
    modes.add_argument(
        "--history",
        action="store_true",
        help="Inspect all reachable history and metadata; requires a full clone.",
    )
    modes.add_argument(
        "--message",
        metavar="FILE",
        help="Inspect the proposed message and effective Git identities.",
    )
    modes.add_argument(
        "--release",
        action="store_true",
        help="Require public policy and inspect prepared source, index and identities before publication.",
    )
    args = parser.parse_args()
    try:
        root = Path(
            os.fsdecode(git(Path.cwd(), "rev-parse", "--show-toplevel").rstrip(b"\n"))
        )
        if args.staged or args.index or args.message:
            policy = Policy(git(root, "show", f":{POLICY_FILE}"))
        else:
            policy_data = (root / POLICY_FILE).read_bytes()
            if args.release and policy_data != git(root, "show", f":{POLICY_FILE}"):
                raise ValueError(
                    "Stage the complete publication policy before release."
                )
            policy = Policy(policy_data)
        if not policy.enabled:
            if args.release:
                raise ValueError("Public release requires enabled publication policy.")
            return 0
        audit = Audit(policy)
        if args.message:
            audit.inspect(Path(args.message).read_bytes(), "commit-message")
            identities(root, audit)
        elif args.history:
            history(root, audit)
        elif args.staged or args.index:
            staged(root, audit, changed_only=args.staged)
        else:
            working_tree(root, audit)
            if args.release:
                staged(root, audit)
                identities(root, audit)
    except ShallowHistoryError:
        print(
            "Public history inspection requires complete history; this checkout is shallow.",
            file=sys.stderr,
        )
        return 2
    except (OSError, RuntimeError, ValueError, KeyError, re.error):  # fmt: skip
        print(
            "Public policy inspection failed; check policy/configuration and Git state. No source content was printed.",
            file=sys.stderr,
        )
        return 2
    findings = audit.report()
    if findings:
        print(json.dumps({"findings": findings}, indent=2))
        print(
            f"Public policy check failed: {len(findings)} finding(s).", file=sys.stderr
        )
        return 1
    print(f"Public policy check passed: {audit.inspected} file(s)/object(s) inspected.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
