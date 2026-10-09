# Deployment

IMX contains portable source, chart defaults and example configuration.
Environment-specific endpoints, image repositories, credentials and identity
provider settings belong in the private operations repository or runtime values.

Compose, Dockerfiles and the Helm chart are application-owned. Edit them directly;
template updates and `template:sync` do not regenerate them.

The API runs from `server/` on port 8000. The client image runs OpenResty
on port 8080, owns browser OIDC sessions and proxies `/api/` to `server:8000`.
Liveness and readiness use `/health/live` and `/health/ready`.

## Local Compose

```sh
cp .env.example .env.local
cp config.json.example config.json
# Set DB_PASS and the deployment's other settings in these ignored local files.
mise run dev:container
```

Open the application at `http://localhost:4200`. Compose builds the OpenResty
client and API and starts OpenSearch. STIX export and MISP/STIX conversion run
in the API. `compose.yaml` defines the client and server development services;
Compose automatically adds `compose.override.yaml` for the integrated local
stack. The override uses the OpenResty client image and adds OpenSearch and
Dashboards. The API retains its source mount and reload behavior; rebuild the
client image to pick up frontend changes. The merge tags in
`compose.override.yaml` require Docker Compose 2.24.4 or newer.

`docker-compose.elasticsearch.yml` is the alternative Elasticsearch stack. Select
it explicitly when working with that database:

```sh
docker compose --env-file .env.local -f docker-compose.elasticsearch.yml up --build
```

Use `AUTH_MODE=none` for local unauthenticated operation. For OIDC, configure
`AUTH_MODE=oidc`, `OIDC_PROVIDER`, `OIDC_ISSUER` and `OIDC_CLIENT_ID` for the API,
and `OIDC_ENABLE=true`, `OIDC_CLIENT_SECRET`, `OIDC_SESSION_SECRET`,
`OIDC_REDIRECT_URI` and `OIDC_SSL_VERIFY` for OpenResty. The redirect base URI
must match the externally reachable client URL. Application settings and available
features are documented in [the API guide](../server/README.md).

## Operations-owned Helm configuration

```sh
helm upgrade --install imx ./chart \
  --namespace "$NAMESPACE" \
  --values "$IMX_VALUES_FILE"
```

Set `IMX_VALUES_FILE` to an environment values file outside this checkout.
By default (`secrets.create: false`), operations provisions:

- `imx-config`: a Secret containing the `config.json` key, mounted only at
  `/app/config.json` in the API. Use `config.json.example` for its shape.
- `imx-secrets`: credentials used by selected workloads.
- `regcred`: image pull credentials when required.

| Secret key            | Consumer                     |
| --------------------- | ---------------------------- |
| `BASIC_AUTH_PASSWORD` | API basic authentication     |
| `ELASTIC_PASSWORD`    | API and Elasticsearch        |
| `OPENSEARCH_PASSWORD` | API and OpenSearch           |
| `KIBANA_PASSWORD`     | Kibana                       |
| `OIDC_CLIENT_SECRET`  | OpenResty OIDC login         |
| `OIDC_SESSION_SECRET` | OpenResty session encryption |

Provision all referenced keys even when an integration is disabled; Kubernetes
resolves Secret references before starting containers. Configure API auth through
`server.auth`, `server.basicAuthUsername`, `server.oidcIssuer`,
`server.oidcProvider` and `server.oidcClientId`. OpenResty reads `client.oidc.*`.
The API reads TAXII servers and their credentials from its private config file;
the browser receives only the public `/config` projection.

## Optional chart-managed configuration

Setting `secrets.create: true` creates `imx-secrets` from `secrets.*` values and
`imx-config` from the sanitized `chart/config/config.json` example. Legacy string
booleans remain accepted. Use the operations-owned Secret for actual server
configuration; do not replace the tracked example with credentials. Helm stores
rendered Secrets in release metadata, so restrict access to that metadata.

Environment overlays and credential files are excluded from chart packages.
Run `mise run test:chart` to verify ownership, secret references, API probes and
packaging boundaries.
