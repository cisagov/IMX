# Contributing

## Setup

See [Development](docs/development.md) for environment setup:

```bash
export MISE_CONFIG_DIR="$PWD/.mise"
mise trust --all
mise run install
mise run doctor
```

## Development workflow

Create a branch from the repository's default branch.

Before opening a merge request, run:

```bash
mise run check
mise run test
```

Run the full CI-equivalent suite when practical:

```bash
mise run ci
```

## Changes

- Keep changes focused and reviewable.
- Add or update tests for changed behavior.
- Update documentation when behavior, configuration, or operational procedures change.
- Do not commit secrets or developer-local environment files.
- Use conventional commits.
- Manage dependencies with uv or pnpm and commit their native lockfiles. Use
  `mise run update:deps` for routine updates within the declared versions.

## Python naming and readability

Use a single leading underscore for module helpers, constants, and class state
that are implementation details. Keep public functions used across modules,
request/response model fields, framework callbacks, and CLI entry points public.
Ordinary local variables do not need underscores. Test discovery methods and
fixtures retain the names their framework expects; test-only helpers are private.

Prefer descriptive names, early returns, and shared helpers for repeated logic.
Preserve request fields, serialized keys, and external library interfaces when
renaming Python symbols. Validate refactors with the existing contract tests and
add focused tests when changing previously untested control flow.

## Upstream IMX contributions

The upstream project accepts issues and pull requests at
https://github.com/cisagov/imx. Internal changes use this repository’s merge
request workflow; retain the project’s public-domain license and attribution.
