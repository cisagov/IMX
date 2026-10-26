# Development

## Bootstrap

Use mise 2026.10.0 or newer. Monorepo tasks and shared tool lockfiles use
stable mise support; no experimental setting is required.
GitLab CI uses the organization's thin mise runner and installs project tools
from the committed lockfile. The runner must provide mise 2026.10.0 or newer.
Its private image reference belongs in the group-level `MISE_IMAGE` setting;
public contributors use the local bootstrap below and need no internal image.
Runner registry access and CA trust are configured centrally.

```sh
export MISE_CONFIG_DIR="$PWD/.mise"
mise trust --all
mise run install
mise run doctor
```

`mise run install` installs locked dependencies and Git hooks. `mise run doctor`
performs a read-only environment check. Tool versions are pinned in
[`mise.toml`](../mise.toml).

For routine maintenance, run `mise run update`. Use `mise run update:deps` or
`mise run update:tools` to isolate a dependency or tool fix. Review and test the
resulting changes before committing; see [maintenance updates](tasks.md#maintenance-updates)
for lockfile and exact-pin behavior.

## Local execution

- `mise run dev` starts component development servers for source work.
- `mise run dev:container` or `mise run compose` builds and starts the application
  stack in the foreground, including OpenResty login and `/api/` proxying.
  Committed `.env` and `config.json.example` defaults work without an init step.
  Put private values in the ignored `.env.local`. See [deployment](deploy.md).
- The integrated stack includes OpenSearch Dashboards at `http://localhost:5601`.
- `client/` contains Angular and OpenResty; `server/` contains the API and
  conversion use cases. The Angular dev server alone does not provide OpenResty
  OIDC sessions.

Shared, non-secret defaults belong in committed `.env` files. Mise loads `.env`
then `.env.local`, so personal overrides remain outside version control. Native
API development uses `DB_URL=http://localhost:9200`; the Compose API uses the
database's container hostname. For private TAXII settings in Compose, point
`IMX_CONFIG_FILE` at an existing JSON file. Native execution uses `config.json`,
an explicit `CONFIG_PATH`, or the repository example when no private file exists.
See [deployment](deploy.md).

## Git hooks

[hk](https://hk.jdx.dev) owns formatting, linting, type checking, spelling,
and repository hygiene in `hk.pkl`. Language checks use hk builtins with the
project's locked tools. Mise prepares dependencies once before invoking hk;
hk steps do not call back into mise tasks.

```sh
mise run check  # Audit every eligible file, including unchanged tracked files.
mise run fix    # Apply available fixes across the same full repository.
```

`check` runs `hk validate` and `hk check --all` in check mode. It includes
trailing whitespace, final newlines, line endings, byte-order marks, structured
file syntax, merge markers, filename conflicts, symlinks, private keys, and the
applicable language checks. `fix` runs `hk fix --all` without staging changes;
checks without automatic fixes still report failures. Review the diff, repair
remaining findings, and rerun `mise run check` before committing.

The CI `check` job runs the same full audit. `CHECK_JUNIT_PATH` optionally selects
a JUnit report, and `HK_TIMING_JSON` selects a timing report. Reports describe
individual hk steps even though there is one CI job. Required typechecks are
included by default. CI checks the full checkout because shared configuration
and dependency changes can affect files that were not edited.

Git pre-commit hooks use staged changes and the same check definitions. They
also guard the main branch and scan staged changes with Betterleaks. Fixes block
the commit until you review and stage them. Commit messages are validated by the
commit-msg hook, which allows Git's normal message while a merge is in progress.
Squash commits still require a Conventional Commit message. CI checks ordinary
and squash commits and skips merge commits. Branch and commit-message policies
do not run during a full repository audit. Dedicated CI security jobs retain
their complete scans and redacted reports.

After dependency setup, `hk check --pr` is an optional changed-file check for a
local branch; it does not replace the full audit. In monorepos, root hk checks
compose registered component configurations and apply repository hygiene once.

## Toolchain

| Component      | Dependencies | Formatting | Lint   | Types            | Tests              |
| -------------- | ------------ | ---------- | ------ | ---------------- | ------------------ |
| Python API     | uv           | Ruff       | Ruff   | ty               | pytest             |
| Angular client | pnpm         | Oxfmt      | Oxlint | Angular compiler | Vitest, Playwright |

These static checks are hk builtins, with project-wide type checks and
framework-specific compiler arguments where required. Oxfmt also formats
repository documentation and configuration; Hadolint checks Dockerfiles in
container and cluster profiles. Angular template compilation runs in both `build` and hk.

- [mise](https://mise.jdx.dev): tool, environment, and task management.
- Application dependencies and framework configuration are edited in their native
  files. Shared mise tasks call uv, pnpm and the configured check/test tools.
- [oxfmt](https://oxc.rs/docs/guide/usage/formatter): repository-wide formatting.
- [Trivy](https://trivy.dev): SCA, secrets, IaC, license, image, and SBOM scans.
- [SonarQube](https://www.sonarsource.com/products/sonarqube/): centralized SAST and quality gates.
- [Opengrep](https://opengrep.dev): serverless SAST.

## VS Code

Shared editor settings disable `mise.configureExtensionsAutomatically` to keep
machine-specific tool paths out of commits. In an existing workspace, set it to
`false` in workspace and folder settings and remove any personal absolute paths
inserted for Hadolint, Node or Python. Select `server/.venv` as the Python
interpreter if needed. Application-owned editor files are preserved during
template updates, so existing repositories apply this setting directly.

## Public mirror configuration

Keep deployment endpoints, credentials, certificates, registry mirrors and
environment values in the operations repository, protected CI variables or
ignored local files. The Helm chart refers to resources provisioned by operations;
see [deployment](deploy.md). Relative GitLab project paths and public dependency
URLs are suitable for this repository.

The shared `security-public-content` CI component checks repository contents and
reachable history using the centrally maintained `PUBLIC_CONTENT_IMAGE`.
Betterleaks checks credentials separately, including during normal commit hooks.
Review screenshots, documents and datasets before publication. A clean working
tree does not sanitize old commits; coordinate any history cleanup with maintainers.
