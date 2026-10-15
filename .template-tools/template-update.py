"""Small, dependency-free safety checks for the scheduled template update job."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.error import HTTPError
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

ALREADY_OPEN = 10
BRANCH_PREFIX = "automation/template-update"
MARKER = re.compile(rb"^(?:<{7,}(?: |$)|>{7,}(?: |$)|\|{7,}(?: |$)|={7,}$)")


class UpdateError(Exception):
    """An update cannot safely proceed."""


class NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        # Never forward the GitLab token through an API redirect.
        raise UpdateError("GitLab API redirected the request; check CI_API_V4_URL.")


def target_branch() -> str:
    """Use the schedule's checked-out branch for every update operation."""
    target = os.environ.get("CI_COMMIT_BRANCH", "")
    if (
        not target
        or subprocess.run(
            ["git", "check-ref-format", "--branch", target], capture_output=True
        ).returncode
    ):
        raise UpdateError("Template updates require a valid CI_COMMIT_BRANCH.")
    return target


def update_branch() -> str:
    """Keep proposal branches distinct across targets and scheduled pipelines."""
    target = target_branch()
    pipeline = os.environ.get("CI_PIPELINE_ID", "")
    if not pipeline.isdecimal():
        raise UpdateError("Template updates require a numeric CI_PIPELINE_ID.")
    identity = hashlib.sha256(target.encode()).hexdigest()[:12]
    return f"{BRANCH_PREFIX}-{identity}-{pipeline}"


def api_context() -> tuple[str, dict[str, str], str]:
    """Construct an authenticated endpoint without exposing its origin."""
    try:
        token = os.environ["TEMPLATE_UPDATE_TOKEN"]
        server = urlsplit(os.environ["CI_SERVER_URL"])
        api = os.environ["CI_API_V4_URL"].rstrip("/")
        project = os.environ["CI_PROJECT_ID"]
        project_path = os.environ["CI_PROJECT_PATH"]
    except KeyError as error:
        raise UpdateError(f"Missing CI variable: {error.args[0]}.") from None
    api_url = urlsplit(api)
    if (
        not token
        or not project.isdecimal()
        or server.scheme != "https"
        or api_url.scheme != server.scheme
        or api_url.netloc != server.netloc
        or api_url.username is not None
        or not re.fullmatch(r"[\w.-]+(?:/[\w.-]+)+", project_path)
    ):
        raise UpdateError("Use a token and HTTPS API URL on this GitLab server.")
    endpoint = f"{api}/projects/{quote(project, safe='')}/merge_requests"
    return (
        endpoint,
        {"PRIVATE-TOKEN": token, "Accept": "application/json"},
        project_path,
    )


def request_json(request: Request):
    opener = build_opener(NoRedirects())
    try:
        with opener.open(request, timeout=30) as response:
            return json.load(response)
    except HTTPError as error:
        raise UpdateError(f"GitLab MR request failed (HTTP {error.code}).") from None
    except OSError:
        raise UpdateError(
            "GitLab MR request failed; check API access and CA trust."
        ) from None
    except ValueError:
        raise UpdateError("GitLab returned an invalid MR response.") from None


def mr_reference(item: dict, project_path: str) -> str:
    iid = item.get("iid")
    if not isinstance(iid, int) or isinstance(iid, bool) or iid <= 0:
        raise UpdateError("GitLab returned an invalid merge request number.")
    return f"{project_path}!{iid}"


def open_update() -> str | None:
    """Find an existing update MR, including branches from earlier schedules."""
    target = target_branch()
    endpoint, headers, project_path = api_context()
    page = 1
    while True:
        query = urlencode(
            {
                "state": "opened",
                "scope": "all",
                "target_branch": target,
                "per_page": 100,
                "page": page,
            }
        )
        requests = request_json(Request(f"{endpoint}?{query}", headers=headers))
        if not isinstance(requests, list) or any(
            not isinstance(item, dict) for item in requests
        ):
            raise UpdateError("GitLab returned an invalid MR response.")
        for item in requests:
            branch = item.get("source_branch", "")
            if (
                item.get("source_project_id") == int(os.environ["CI_PROJECT_ID"])
                and item.get("target_branch") == target
                and isinstance(branch, str)
                and (branch == BRANCH_PREFIX or branch.startswith(f"{BRANCH_PREFIX}-"))
            ):
                return mr_reference(item, project_path)
        if len(requests) < 100:
            return None
        page += 1


def create_update() -> str:
    target = target_branch()
    branch = update_branch()
    endpoint, headers, project_path = api_context()
    request = Request(
        endpoint,
        headers={**headers, "Content-Type": "application/x-www-form-urlencoded"},
        data=urlencode(
            {
                "source_branch": branch,
                "target_branch": target,
                "title": f"chore: update template applications for {target}",
                "remove_source_branch": "true",
            }
        ).encode(),
        method="POST",
    )
    result = request_json(request)
    if not isinstance(result, dict):
        raise UpdateError("GitLab returned an invalid MR response.")
    return mr_reference(result, project_path)


def git(*args: str) -> bytes:
    result = subprocess.run(["git", *args], capture_output=True, check=False)
    if result.returncode:
        raise UpdateError(
            "Git could not inspect the template update; no files were staged."
        )
    return result.stdout


def require_resolved_update() -> None:
    """Inspect changed content only; do not run installs, hooks, lint or tests."""
    unresolved = git("diff", "--name-only", "--diff-filter=U", "-z").split(b"\0")
    if any(unresolved):
        names = ", ".join(repr(os.fsdecode(name)) for name in unresolved if name)
        raise UpdateError(
            f"Unresolved Git conflicts: {names}. Resolve them before committing."
        )

    changed = git("diff", "--name-only", "-z", "HEAD", "--").split(b"\0")
    untracked = git("ls-files", "--others", "--exclude-standard", "-z").split(b"\0")
    rejects = [
        os.fsdecode(name)
        for name in set(changed + untracked)
        if name.endswith(b".rej") and Path(os.fsdecode(name)).is_file()
    ]
    if rejects:
        names = ", ".join(repr(name) for name in sorted(rejects))
        raise UpdateError(
            f"Template update left rejected patches: {names}. Resolve them first."
        )

    # Added diff lines catch unstaged and staged markers without flagging an
    # unchanged conflict example elsewhere in the same tracked file.
    diff = git(
        "diff",
        "--no-ext-diff",
        "--no-textconv",
        "--no-color",
        "--unified=0",
        "HEAD",
        "--",
    )
    if any(
        line.startswith(b"+") and MARKER.match(line[1:]) for line in diff.splitlines()
    ):
        raise UpdateError(
            "Template update left conflict markers in tracked changes. Resolve them first."
        )
    for name in untracked:
        if not name:
            continue
        path = Path(os.fsdecode(name))
        # Do not follow symlinks or inspect files outside the checkout.
        if path.is_symlink() or not path.is_file():
            continue
        content = path.read_bytes()
        if b"\0" not in content and any(
            MARKER.match(line) for line in content.splitlines()
        ):
            raise UpdateError(
                f"Conflict markers in new file {str(path)!r}. Resolve them first."
            )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "operation", choices=("preflight", "check-conflicts", "branch", "create-mr")
    )
    args = parser.parse_args()
    try:
        if args.operation == "preflight":
            existing = open_update()
            if existing:
                print(f"Template update already awaiting review: {existing}")
                print(
                    "Keeping that branch and any reviewer changes intact; no new update applied."
                )
                return ALREADY_OPEN
        elif args.operation == "branch":
            print(update_branch())
        elif args.operation == "create-mr":
            print(f"Template update proposed: {create_update()}")
        else:
            require_resolved_update()
    except UpdateError as error:
        print(error, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
