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

## Scheduled updates and publication checks

The optional `template-update` schedule opens an update merge request. An existing
open update request prevents duplicate proposals. Merge or close it before
requesting another update. Configure verified Git author and committer identities
for automation in GitLab settings.

`.public-policy.toml` defines publication checks. Run `mise run public:check`
before committing template updates. `public:check:staged` scans index changes;
`public:check:history` scans reachable history. These checks report paths and rules
without printing matched values. They supplement secret scanning and review.

Keep runner images, registry credentials, Sonar endpoints and tokens in runtime
or CI configuration. Keep the shared release preset in `.releaserc.json`.
