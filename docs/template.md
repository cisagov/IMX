# Template maintenance

Copier updates shared developer tooling: mise tasks, hk checks, helpers and CI.
Application code, dependencies, Dockerfiles, Compose, Helm and editor settings
belong to IMX. Edit those files directly; template updates preserve them.

`.copier-answers.yml` records the root template, and each component has its own
answers file. `.monorepo/manifest.toml` registers `client` and `server`.
`.monorepo/config.toml` configures shared integration, including IMX's optional
security scans and Quay build inputs.

## Updating templates

Start from a clean working tree:

```sh
mise run template:status
mise run template:update
mise run template:check
```

`template:update` updates the root and then each component with Copier. Native
update hooks refresh the affected dependency and tool locks. Review the diff and
run the application checks before committing.

If Copier reports conflicts, the update stops. Resolve and stage the conflicting
files, refresh affected locks with their native tools (`uv lock`,
`pnpm install --lockfile-only`, or `mise lock`), and commit the resolved update.
Run `template:update` again to continue any remaining components, then run
`mise run install` to install the locked dependencies.

Template sources use the `template-factory:` Git alias. Maintainers running
updates need template repository access and `TEMPLATE_GIT_BASE_URL` in the shell
or ignored `mise.local.toml`:

```toml
[env]
TEMPLATE_GIT_BASE_URL = "https://gitlab.example"
```

GitLab jobs use `CI_SERVER_URL`. Template commands provide the Git URL mapping
for their child processes; credentials remain in the credential manager or CI
settings. Ordinary builds, tests, hooks and `template:check` use local files and
do not fetch templates.

## Component and application configuration

Use `component:add` and `component:remove` to manage component registration.
Run `template:sync` after editing the manifest to refresh mise registration,
hk integration, generated CI and enabled analysis configuration. Add services
to Compose, Helm and editor workspaces yourself when the application needs them.

Both components use container delivery. IMX also maintains its own Helm chart;
its presence does not make deployment a controller responsibility. Runtime files
are starter application files, with no template drift requirement.

Saved `python_version` and `node_version` answers select runtime release lines.
Resolved tool versions are in `mise.lock`. Change answers through Copier's
`--data` option and review compatibility; do not edit answer files manually.
Application dependencies are managed in their native manifests with uv and pnpm.
The `update:deps` and `update:tools` tasks provide routine maintenance shortcuts.

## Renovate dependency updates

The central runner in `eos/cde/elm/renovate` owns the Renovate schedule. IMX does
not need a separate Renovate job or bot token. The default branch's
`renovate.json` selects both `beta-clean` and temporary `main` as update targets.
`useBaseBranchConfig: merge` loads this branch's additional `mise-monorepo`
preset. Selecting a branch only in that branch's config does not enroll it.

The shared policy groups related routine updates, limits outstanding merge
requests, and requires approval for major upgrades. Legacy `main` requires
individual approval for all updates. Approve only a small number of Dependency
Dashboard items at once because explicit requests can bypass normal limits.

The `mise-monorepo` preset refreshes the root `mise.lock` after tool changes,
including tools declared in component configs. Generated `.mise/locks/` sidecars
remain tracked and are updated with the root lock, but are excluded from
independent dependency discovery. Review those artifacts together and check
`mise install --locked --monorepo` before merging a tool update.

If the default branch changes, retain the branch-selection configuration in
the new default branch. Remove `main` from the target list and its approval
rule when that branch is retired.

## Scheduled updates and publication checks

The optional `template-update` schedule opens an update merge request. An existing
open update request for the same target branch prevents duplicate proposals.
Target this schedule at `beta-clean`; its merge request also targets
`beta-clean`. Merge or close the existing request before requesting another
update. Configure verified Git author and committer identities for automation
in GitLab settings. This Copier schedule is separate from the central Renovate
schedule.

The shared `security-public-content` CI component owns publication checks.
Keep that root include when regenerating CI. Betterleaks independently checks
credentials; application code does not maintain a second publication scanner.

Keep runner images, registry credentials, Sonar endpoints and tokens in runtime
or CI configuration. Keep the shared release preset in `.releaserc.json`.
