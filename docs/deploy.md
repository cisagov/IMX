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
mise run compose
```

Open the application at `http://localhost:4200`. Compose builds the OpenResty
client and API and starts OpenSearch and Dashboards from one application-owned
`compose.yaml`. STIX export and MISP/STIX conversion run in the API. The API keeps
its source mount and reload behavior. Rebuild the client image to apply frontend
changes. Published development ports bind to localhost. This local OpenSearch
instance disables its security plugin and needs no admin password.

The committed `.env` supplies non-secret defaults. Mise loads `.env` followed by
an optional, ignored `.env.local` for credentials and personal overrides. Compose
also loads both files into the application containers. Docker Compose 2.24.0 or
newer is required for the optional environment file. No init or copy step is
needed for the default stack.

The API mounts the sanitized `config.json.example` read-only by default. To use
private TAXII configuration, create an ignored `config.json` and set
`IMX_CONFIG_FILE=./config.json` in `.env.local`. The selected file must already
exist. Native API execution also supports `CONFIG_PATH` for an explicit JSON
file. `DB_URL` defaults to `http://localhost:9200` for native development;
Compose sets the API's URL to the database service on its container network.

`compose` is an alias for `dev:container` and runs in the foreground.
`mise run compose:down` stops and removes the containers.
`mise run compose:restart server` restarts the existing API container.
Use `mise run compose:rebuild client` to build and recreate a service in the
background after image or configuration changes. Restarting alone does not apply
changed environment values. Rebuild also replaces anonymous dependency volumes,
including the API virtual environment when switching base images. Named database
volumes are preserved. Omit the service name to target the whole stack.

`docker-compose.elasticsearch.yml` is the alternative Elasticsearch stack. Select
it explicitly when working with that database:

```sh
# Set DB_PASS in .env.local for this password-protected database.
mise exec -- docker compose -f docker-compose.elasticsearch.yml up --build
```

Its existing `imx-data` volume and the default stack's `imx-os-data` volume retain
their names. Run the alternative stack separately from the default stack.

Use `AUTH_MODE=none` for local unauthenticated operation. For OIDC, configure
`AUTH_MODE=oidc`, `OIDC_PROVIDER`, `OIDC_ISSUER` and `OIDC_CLIENT_ID` for the API,
and `OIDC_ENABLE=true`, `OIDC_CLIENT_SECRET`, `OIDC_SESSION_SECRET`,
`OIDC_REDIRECT_URI` for OpenResty. The issuer and externally reachable redirect
base URI must use HTTPS. Application settings and available
features are documented in [the API guide](../server/README.md).

OpenResty verifies identity-provider certificates using
`/etc/ssl/certs/ca-certificates.crt`. For private CAs, mount an approved bundle
containing the required public and private trust anchors at that path.

The API verifies OIDC discovery, signing-key and Keycloak server certificates.
For a private identity-provider CA, mount an approved CA bundle and set
`SSL_CERT_FILE` to its container path, or use an OpenSSL-hashed `SSL_CERT_DIR`.
The mounted bundle must include all required public and private trust anchors.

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
