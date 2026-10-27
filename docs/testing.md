# Testing

Run checks from the repository root with the locked mise tools:

```sh
mise run check
CI=true mise run //client:test:unit
CI=true mise run //client:test:coverage
mise run //server:test:unit
mise run //server:test:integration
mise run //server:test:coverage
mise run test:repository
```

Client unit tests use Vitest through Angular's unit-test builder. Add `*.spec.ts`
files beside the code they test. Shared fixtures are in `client/src/app/mockServices.ts`
and `client/src/test-setup.ts`. Server tests use pytest in `server/tests/`;
unit and in-process integration tests isolate database, identity and TAXII services.
Conversion tests also exercise the installed STIX/MISP libraries.

## Running application tests

```sh
CI=true mise run //client:test:e2e
mise run //server:test:e2e
mise run //server:test:smoke
```

Playwright starts the Angular development server. Browser scenarios and API
fixtures are in `client/e2e/`; fixtures mock API responses and block external
requests. These tests do not establish live integration behavior. Server E2E and
smoke tests start a disposable FastAPI process.

Set `E2E_BASE_URL` to test an existing deployment instead. Server conversion E2E
calls expect an API that allows unauthenticated test requests. Optional
`E2E_SERVICE_URLS` lists comma-separated readiness URLs to check before browser
tests start.

Install the matching browser locally before the first browser run:

```sh
cd client
CI=true mise exec -- pnpm exec playwright install chromium
```

Set `PLAYWRIGHT_MISE_IMAGE` to an approved image pinned by digest. It must
contain mise, browsers matching the locked Playwright package version, their OS
dependencies and directories writable by the runner's user. OpenShift runners
may use an arbitrary user ID. CI does not install OS dependencies or download
browsers at test time.

## Reports and CI

CI runs one full `check` job and separate coverage jobs for client and server.
Coverage includes unit and in-process integration tests; browser and live API
checks run separately. Tests run on merge requests and default-branch pushes.

Report paths are relative to each component:

| Report                               | Path                                                    |
| ------------------------------------ | ------------------------------------------------------- |
| Unit JUnit                           | `reports/junit-unit.xml`                                |
| Coverage JUnit                       | `reports/junit-coverage.xml`                            |
| Client coverage                      | `coverage/lcov.info`, `coverage/cobertura-coverage.xml` |
| Server coverage                      | `coverage.xml`                                          |
| Browser JUnit                        | `reports/junit-e2e.xml`                                 |
| Browser HTML, traces and screenshots | `playwright-report/`, `test-results/`                   |

View browser traces with `pnpm exec playwright show-trace` from `client/`.
Reports can contain application data; use synthetic fixtures and keep artifacts
within the configured CI access controls.

Extend generated jobs through `.gitlab-ci.yml`, not `.gitlab/ci/generated.yml`.
When supplying GitLab service containers, pass the complete service list and
configure readiness URLs and credentials through CI settings.

## Security reports

Secret scans use native report templates to retain rule and location metadata
without secret values or source snippets. Reports are written to
`reports/betterleaks.json`, `reports/trivy-secrets.json` and, for history scans,
`reports/betterleaks-history.json`. Scanner output is suppressed and raw reports
are never written. Scanner errors, findings and report failures fail the job.
Keep reports and SBOMs in internal GitLab artifact storage.
