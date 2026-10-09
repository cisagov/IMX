# IMX application guide

IMX creates STIX reports and exchanges them with TAXII services. The client
uses Angular 22 in `client/`. The FastAPI backend is organized under `server/` into
API clients, controllers, database adapters, endpoints, authentication and startup
modules. OpenResty handles browser OIDC and proxies same-origin `/api/` requests.
OpenSearch or Elasticsearch stores application data.

The editor and guided workflow publish through the shared TAXII service. The
`/taxii-search` screen separates query, server information, previews and submission
status. Configuration comes from the backend's filtered `/config` response;
`/users/me` provides the current user's username and roles. TAXII connection
credentials remain in the server-side `config.json` file.

Use [development](development.md) for managed tools and commands and
[deployment](deploy.md) for local Compose and Helm. The API serves STIX 1 exports at `/stix_1`
(text, CSV, XML, AIS and JSON), MISP to STIX conversion at `/misp-to-stix`,
and STIX to MISP conversion at `/stix-to-misp`. Browser requests use the same
`/api/` proxy and authentication as the other API routes.

## License

Copyright 2026 Cybersecurity and Infrastructure Security Agency (CISA).
This software is released to the public domain under 17 U.S.C. § 105. The
[Apache 2.0 License](../LICENSE) applies to the extent permitted by applicable law
and for the benefit of international users.
