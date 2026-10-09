# IMX Client - Indicator Messaging eXchange

The `client/` component is the Angular frontend for creating and managing STIX reports and publishing them to a TAXII server. It uses the Python API in `server/` for configuration, authenticated requests and MISP/STIX conversion.

## Development

Run these commands from the repository root with the managed Node 24 toolchain:

```sh
CI=true mise run //client:install:deps
CI=true mise run //client:test:unit
CI=true mise run //client:build
```

The application uses Angular 22. Run `mise exec -- pnpm dev` from `client/` for the Angular development server at `http://localhost:4200/`. The browser expects the API at the same origin under `/api`; a deployment proxy must route that prefix to the Python server. Configuration and user identity are loaded from the API.

Use `ng generate component component-name` for scaffolding. Build output is written to `dist/`. See the [testing guide](../docs/testing.md) for unit, coverage and browser test commands.

## Docker deployment

Deploy from the repository root with the `client` and `server` services in `compose.yaml`. The production client image serves the application through OpenResty and forwards `/api/` to `server:8000`, including the authenticated session token.

See the [root README](../README.md) for configuration, authentication and startup instructions. To run the Angular development server alongside containerized backend services, start the stack with `docker compose up -d --scale client=0` and configure the same-origin API proxy for your development environment.

## License

Copyright 2026 Cybersecurity and Infrastructure Security Agency (CISA)

This software is released to the public domain under 17 U.S.C. § 105. The [Apache 2.0 License](../LICENSE) applies to the extent permitted by applicable law, and for the benefit of international users.
