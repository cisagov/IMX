# Tasks

Run `mise run <task>` from the repository root. Use
`mise run //client:<task>` or `mise run //server:<task>` for one component.

## Daily development

| Task                                        | Purpose                                                      |
| ------------------------------------------- | ------------------------------------------------------------ |
| `install`                                   | Install locked tools and dependencies, then Git hooks        |
| `dev`                                       | Start component development servers                          |
| `dev:container` / `compose`                 | Build and start the integrated local stack in the foreground |
| `dev:container:down` / `compose:down`       | Stop and remove the local Compose containers                 |
| `dev:container:restart` / `compose:restart` | Restart existing Compose containers                          |
| `dev:container:rebuild` / `compose:rebuild` | Build and recreate Compose containers in the background      |
| `check`                                     | Check formatting, lint, types and repository hygiene         |
| `fix`                                       | Apply available fixes without staging changes                |
| `test` / `test:*`                           | Run application tests or a test tier                         |
| `test:coverage`                             | Run unit and in-process integration tests with coverage      |
| `test:repository`                           | Check repository, publication and release behavior           |
| `test:chart`                                | Check Helm rendering and packaging                           |
| `build` / `build:image`                     | Build application packages or container images               |

`check` examines all eligible files, including unchanged tracked files. `fix`
uses the same scope; review its changes and rerun `check`. Git hooks use staged
changes. For a focused check, run a named hk step after installing dependencies,
such as `hk run typecheck --all --check --no-stage`.

Compose uses committed defaults plus optional ignored `.env.local` overrides.
See [deployment](deploy.md) for authentication and private JSON configuration.
Append a service name, such as `mise run compose:rebuild client`, to target one
service. Restart preserves existing container configuration; rebuild applies
image and environment changes and refreshes anonymous dependency volumes. Named
database volumes are preserved. Tasks that build client images refresh its
changelog from `CHANGELOG.md`.

## Maintenance updates

Use `mise run update` to update tools and application dependencies, or choose
`update:deps` or `update:tools` for a smaller change. `deps:check` reports available
updates. Review the diff and run the relevant application checks before committing.

Tool versions are declared in `mise.toml`; resolved versions live in `mise.lock`
and its `.mise/locks/` support files. Python `3.14` stays within that release line,
and exact tool requests stay exact. Change an exact request explicitly before
running `update:tools` when it needs a new version. Components share the root tool
lock, so their `update:tools` task delegates to the root.

Application dependencies belong to `server/pyproject.toml` and
`client/package.json`. Use uv or pnpm to add or remove dependencies, and commit
their native lockfiles. Normal installs and CI use the committed locks.

## Template and repository maintenance

| Task                    | Purpose                                                         |
| ----------------------- | --------------------------------------------------------------- |
| `template:status`       | Report available template updates                               |
| `template:update`       | Update shared tooling with Copier                               |
| `template:check`        | Validate component registration and shared integration          |
| `template:sync`         | Refresh component registration in tasks, hooks, CI and analysis |
| `component:add`         | Create and register a component                                 |
| `component:remove`      | Unregister a component while preserving its files               |
| `doctor`                | Check the local development environment                         |
| `release:info -- <tag>` | Read an existing release's commit, version and notes            |

Application files—including Compose, Helm, Dockerfiles, package manifests and
editor settings—are edited directly. `template:sync` does not rewrite them, and
`template:check` does not require them to match template starters. See
[template maintenance](template.md) for update and conflict handling.

## CI and security

`ci` runs the local CI-equivalent sequence. `security` and individual `security:*`
tasks run IMX's configured scans. `security:sbom` runs Trivy in each component
and writes a CycloneDX JSON dependency inventory to `dist/sbom.cdx.json`.
Generated build directories, caches and mise tools are excluded. The component
task `security:sbom:image` writes `dist/sbom.image.cdx.json` from the immutable
image digest in `IMAGE`. Keep these reports in internal artifact storage.
`clean` removes generated build and test artifacts.

CI has one full `check` job, component coverage jobs, and separate security and
build jobs. Live application tests and browser tests run separately from coverage.
See [testing](testing.md) for test tiers, reports and service requirements.
