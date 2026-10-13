# Indicator Messaging eXchange

IMX creates and manages STIX reports and exchanges them with TAXII services.
The Angular application is in `client/`; the FastAPI API and STIX/MISP converters
are in `server/`. OpenResty handles browser OIDC sessions and proxies `/api/`
requests to the API. OpenSearch or Elasticsearch stores application data.

## Getting started

Install [mise](https://mise.jdx.dev), then run:

```sh
export MISE_CONFIG_DIR="$PWD/.mise"
mise trust --all
mise run install
```

Run `mise run compose` for the local application stack and open
`http://localhost:4200`. Committed `.env` and `config.json.example` defaults work
without an init step. Put private credentials and overrides in `.env.local`.
See [deployment](docs/deploy.md) for configuration and authentication options.

Use `mise run check`, `mise run fix`, `mise run test` and `mise run build` for
daily work. Application dependencies, Compose and Helm files belong to this
repository and can be edited directly. Template maintenance updates shared
tooling; it is separate from developing the application.

Deployment endpoints, credentials and environment values belong in runtime
configuration or the operations repository.

## Documentation

- [Application guide](docs/application.md)
- [Development](docs/development.md)
- [Testing](docs/testing.md)
- [Tasks](docs/tasks.md)
- [Deployment](docs/deploy.md)
- [Releases](docs/releasing.md)
- [Template maintenance](docs/template.md)
- [Security](SECURITY.md)
- [Contributing](CONTRIBUTING.md)
