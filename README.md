# IMX - Indicator Messaging eXchange

The IMX platform consists of a front-end TAXII client application, as well as an administrative portal used to manage TAXII Server resources.

IMX itself is intended to be used along side a compatible [TAXII Server](https://github.com/cisagov/IMX-TAXII-Server) (Must follow [OASIS TAXII Committee Specifications](https://www.oasis-open.org/standard/taxii-version-2-1/)).

## Tech Stack

| Layer            | Technology                |
| ---------------- | ------------------------- |
| Frontend         | Angular 20                |
| Backend          | Node.js                   |
| STIX Processing  | Python 3 / Flask          |
| Search & Storage | Opensearch                |
| Observability    | Opensearch Dashboard      |
| Document Parsing | Apache Tika               |
| Authentication   | Keycloak, OIDC (optional) |
| Standards        | STIX 2.1, TAXII 2.1       |

## Prerequisites

Every install needs a [TAXII Server](https://github.com/cisagov/IMX-TAXII-Server) for IMX to connect to. What else you need depends on how you run IMX.

### Helm

- A **Kubernetes** or **OpenShift** cluster
- **kubectl** (or **oc**), connected to the cluster
- **Helm** 3.8 or later
- A hostname for IMX that points at the cluster in DNS

### Docker Compose

- **Docker** and **Docker Compose**

### Local development

To run parts of IMX outside Docker, you need Docker and Docker Compose, plus:

- **Node.js** 18.19 or later (and npm)
- **Angular CLI** — install globally with `npm install -g @angular/cli`
- **Python** 3.9 or later (and pip)

## Deployment

Each IMX release publishes container images and a Helm chart to the GitHub Container Registry. There are two ways to run IMX:

| Method                                             | Use it for                                                                   |
| -------------------------------------------------- | ---------------------------------------------------------------------------- |
| [Helm](#deploy-with-helm)                          | Installing on Kubernetes or OpenShift, using the published images            |
| [Docker Compose](#run-locally-with-docker-compose) | Trying IMX out or developing on one machine, building the images from source |

### Published images and chart

| What             | Address                                |
| ---------------- | -------------------------------------- |
| IMX Client image | `ghcr.io/cisagov/imx/client`           |
| IMX Server image | `ghcr.io/cisagov/imx/server`           |
| IMX Python image | `ghcr.io/cisagov/imx/py`               |
| Helm chart       | `oci://ghcr.io/cisagov/imx/charts/imx` |

The images and the chart are public, so no login is needed to download them. For example:

```sh
docker pull ghcr.io/cisagov/imx/client:v<version>
```

### Deploy with Helm

The chart installs the IMX Client, IMX Server, IMX Python, Apache Tika, and an OpenSearch database.

**1. Write your settings.** Create a file named `my-values.yaml`:

```yaml
expose:
  type: ingress

client:
  host: imx.example.com
  image:
    tag: v<version>

server:
  image:
    tag: v<version>
  taxiiUrl: https://taxii.example.com/

py:
  image:
    tag: v<version>

dashboard:
  enabled: false

secrets:
  create: true
  opensearchPassword: "..."
  taxiiPassword: "..."
```

| Setting                                                | What to put there                                                                                                                                     |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `expose.type`                                          | How IMX is reached from outside the cluster: `route` on OpenShift (the default), `ingress` with an ingress controller, `gateway` with the Gateway API |
| `client.host`                                          | The hostname for IMX                                                                                                                                  |
| `client.image.tag`, `server.image.tag`, `py.image.tag` | The version of the IMX Client, IMX Server, and IMX Python images to run. Use the same release for all three                                           |
| `server.taxiiUrl`                                      | The address of your TAXII Server, ending with a slash                                                                                                 |
| `dashboard.enabled`                                    | Whether to install OpenSearch Dashboards. It has no login by default, so it is turned off here                                                        |
| `secrets.opensearchPassword`                           | A new password for the database the chart installs. Use at least 8 characters, with upper and lower case letters, a number, and a symbol              |
| `secrets.taxiiPassword`                                | The password of the `imx-admin` user on your TAXII Server                                                                                             |

**2. Install the chart.**

```sh
helm install imx oci://ghcr.io/cisagov/imx/charts/imx --version <version> -f my-values.yaml
```

This installs into the namespace `kubectl` is currently using. Add `--namespace <name> --create-namespace` to use a different one.

**3. Check that it started.**

```sh
kubectl get pods
```

When every pod shows `Running`, open the hostname you set in `client.host`.

With these settings IMX has no login. Before letting other people reach it, see [Setting up Authentication](#setting-up-authentication).

To change a setting, edit `my-values.yaml` and run the command below. To move to a newer release, also change the `image.tag` values and `--version`.

```sh
helm upgrade imx oci://ghcr.io/cisagov/imx/charts/imx --version <version> -f my-values.yaml
```

To remove IMX, run `helm uninstall imx`. This also deletes the database and its data.

See [chart/README.md](chart/README.md) for more settings, including your own `env.json`, upload size limits, and database disk permissions on plain Kubernetes.

### Run locally with Docker Compose

The repo root contains a `docker-compose.yml` that builds the IMX images from source and stands up the full IMX stack. Before running, copy the example settings files:

```
cp .env.example .env
cp env.json.example env.json
```

Open `.env` and configure it as needed — at minimum set any auth credentials and service URLs relevant to your setup. `env.json` holds the IMX Client settings.

#### Local Testing

To run the full stack locally:

```
docker compose up -d
```

This starts services in dependency order: Opensearch first, then IMX Server, then IMX Client. IMX Python and Apache Tika start independently. Once all containers are healthy, visit IMX at http://localhost:4200. Port mappings for each service are defined in `docker-compose.yml`.

#### Local Development

For active frontend development, bring up the backend services only and run the Angular client directly:

```
docker compose up -d --scale imx-client=0
cd imx-client && npm install && npm start
```

This runs the Angular dev server at http://localhost:4200 with hot reload enabled.

For IMX Server development, see [imx-server/README.md](imx-server/README.md) for instructions on running the server outside Docker. If running it containerized, restart it after changes with:

```
docker compose restart imx-server
```

## Setting up Authentication

There are a couple different options for setting up authentication of IMX. To do so you will need to update the IMX Client's env.json and the IMX Server env variables. Below are a few ways to can configure them:

### No Auth

This is only recommended for development use. To do so make sure that keycloak.enabled and oidc.enabled are set to false in the env.json and IMX Server's AUTH env variable is either empty or set to 'none'. This will allow you to use IMX without authentication and will show you as a 'dev-user' while using the application.

### Keycloak Authentication

It is important to note that even though Keycloak itself supports OIDC and SAML, this does not use either of the two mechanisms. This uses a Keycloak provided NodeJS package called keycloak-js. This is for a few specific use cases in IMX, but also for a tighter integration with Keycloak rather than using OIDC or SAML. To use this authentication set the following in env.json and IMX Server env variables respectively:

- `env.json` - `oidc.enabled` - false
- `env.json` - `keycloak.enabled` - true
- `env.json` - `keycloak.clientId` - {TARGET KEYCLOAK CLIENT ID}
- `env.json` - `keycloak.realm` - {TARGET KEYCLOAK REALM}
- `env.json` - `keycloak.url` - {TARGET KEYCLOAK URL}
- `env.json` - `keycloak.bearerTokenURLs` - {AN ARRAY WITH A LIST OF URLS TO SEND KEYCLOAK ACCESS TOKEN TO}
- `ENV` - `KC_URL` - {TARGET KEYCLOAK URL}
- `ENV` - `KC_REALM` - {TARGET KEYCLOAK REALM}
- `ENV` - `KC_CERT` - {IF DESIRED TO BYPASS TLS VERIFICATION FOR KEYCLOAK SET TO "TEN"}

### OIDC Authentication

For OIDC setup configure the env.json and IMX Server env variables respectively:

- `env.json` - `keycloak.enabled` - false
- `env.json` - `oidc.enabled` - true
- `env.json` - `oidc.apiRoot` - {TARGET OIDC PROVIDER API URL}
- `env.json` - `oidc.bearerTokenURLs` - {AN ARRAY WITH A LIST OF URLS TO SEND OIDC ACCESS TOKEN TO}
- `env.json` - `oidc.clientId` - {TARGET OIDC CLIENT ID}
- `env.json` - `oidc.clientScope` - {SPACE DELIMITED LIST OF OIDC SCOPES}
- `env.json` - `oidc.stsAuthority` - {TARGET OIDC PROVIDER URL}
- `env.json` - `oidc.usernameField` - {TARGET OIDC FIELD FOR USERNAME}
- `ENV` - `OIDC_URL` - {TARGET OIDC PROVIDER API URL}
- `ENV` - `OIDC_USER_FIELD` - {TARGET OIDC FIELD FOR USERNAME}
- `ENV` - `OIDC_CERT` - {IF DESIRED TO BYPASS TLS VERIFICATION FOR OIDC PROVIDER SET TO "false"}

### Testing

At time of writing tests can be executed via mise or directly with playwright. However, before running the playwright task be sure to have a functional connection to a TAXII Server. Otherwise simply run the following:

```
mise run install
mise run playwright
```

These mise tasks will install respective dependencies, execute a build with the docker compose environment with the default .env.example file, and run the playwright tests.

## Integrations

Integrations connect IMX to external threat intelligence sources, allowing users to retrieve indicators, evidences, events, and related threat data. Each integration is configured through the IMX Server env variables listed below. Env values are read as strings, so booleans must be written in lowercase as `true` or `false`.

### VirusTotal (GTI)

Connect to VirusTotal and query for indicators.

| Variable              | Type    | Default                       | Description                                                                                                                |
| --------------------- | ------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `VIRUS_TOTAL_ENABLED` | Boolean | `false`                       | Set to `true` to enable the VirusTotal integration.                                                                        |
| `VIRUS_TOTAL_PROXY`   | Boolean | `false`                       | When `true`, sets a 10 second request timeout and disables TLS certificate verification for the entire IMX Server process. |
| `VIRUS_TOTAL_URL`     | URL     | `https://www.virustotal.com/` | Base URL of VirusTotal. Must end with a trailing slash.                                                                    |
| `VIRUS_TOTAL_KEY`     | String  | None                          | VirusTotal API key. Must be base64 encoded; IMX decodes it before sending it to VirusTotal.                                |

### MISP

Connect to MISP and query for events and attributes. The MISP integration is bi-directional: IMX can pull from MISP and convert MISP JSON to STIX 2.1, or push to MISP by converting STIX 2.1 to MISP JSON.

| Variable       | Type    | Default | Description                                                                                |
| -------------- | ------- | ------- | ------------------------------------------------------------------------------------------ |
| `MISP_ENABLED` | Boolean | `false` | Enable MISP integration.                                                                   |
| `MISP_URL`     | URL     | None    | Base URL of the MISP server. Must end with a trailing slash.                               |
| `MISP_KEY`     | String  | None    | MISP API key, in plain text. IMX sends it unchanged in the `Authorization` header.         |
| `MISP_SSL`     | Boolean | None    | When `true`, IMX Server verifies the SSL certificate when connecting to the MISP instance. |

### Analyst1

Connect to Analyst1, query for evidences, and convert them to STIX.

| Variable                    | Type    | Default | Description                                                                |
| --------------------------- | ------- | ------- | -------------------------------------------------------------------------- |
| `A1_ENABLED`                | Boolean | `false` | Set to `true` to enable the Analyst1 integration.                          |
| `A1_URL`                    | URL     | None    | Base URL of the Analyst1 API. Must end with a trailing slash.              |
| `A1_USER`                   | String  | None    | Analyst1 username, in plain text. IMX encodes it for Basic authentication. |
| `A1_PASS`                   | String  | None    | Analyst1 password, in plain text. IMX encodes it for Basic authentication. |
| `A1_ALLOW_SEARCH_BY_ENV_ID` | Boolean | `true`  | Set to `true` to allow Analyst1 searches by environment ID.                |

## License

Copyright 2026 Cybersecurity and Infrastructure Security Agency (CISA)

This software is released to the public domain under 17 U.S.C. § 105. The [Apache 2.0 License](LICENSE) applies to the extent permitted by applicable law, and for the benefit of international users.
