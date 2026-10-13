# Public defaults or approved internal mirrors; build arguments may override them.
ARG GHCR_REGISTRY=ghcr.io
ARG DOCKERHUB_REGISTRY=docker.io
ARG REGISTRY=${GHCR_REGISTRY}
ARG RUNTIME_REGISTRY=${DOCKERHUB_REGISTRY}
# Build and production inherit one Python/Alpine layer, including libc and patches.
FROM ${RUNTIME_REGISTRY}/library/python:3.14-alpine AS runtime
# Runtime installation uses locked wheels via uv; pip is not required in production.
RUN apk upgrade --no-cache && python -m pip uninstall --yes pip

FROM ${REGISTRY}/astral-sh/uv:0.12.22 AS uv
FROM runtime AS base
COPY --from=uv /uv /uvx /usr/local/bin/
WORKDIR /app
ENV UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never

FROM base AS dev
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv uv sync --locked --no-install-project
COPY . .
RUN --mount=type=cache,target=/root/.cache/uv uv sync --locked
EXPOSE 8000
CMD ["uv", "run", "uvicorn", "main:app", "--reload", "--host", "0.0.0.0", "--port", "8000"]

FROM base AS build
ENV UV_COMPILE_BYTECODE=1
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv uv sync --locked --no-install-project --no-dev
COPY . .
RUN --mount=type=cache,target=/root/.cache/uv uv sync --locked --no-dev

FROM runtime AS prod
WORKDIR /app
RUN addgroup -g 10001 app && adduser -D -u 10001 -G app app
# GID 0 ownership supports arbitrary runtime UIDs.
COPY --from=build --chown=10001:0 /app/.venv /app/.venv
# IMx keeps application modules at the repository root. Private configuration is mounted at runtime.
COPY --from=build --chown=10001:0 /app/main.py /app/.env /app/
COPY --from=build --chown=10001:0 /app/api /app/api
COPY --from=build --chown=10001:0 /app/auth /app/auth
COPY --from=build --chown=10001:0 /app/controllers /app/controllers
COPY --from=build --chown=10001:0 /app/cron /app/cron
COPY --from=build --chown=10001:0 /app/db /app/db
COPY --from=build --chown=10001:0 /app/endpoints /app/endpoints
COPY --from=build --chown=10001:0 /app/logger /app/logger
COPY --from=build --chown=10001:0 /app/startup /app/startup
USER 10001
ENV PATH="/app/.venv/bin:$PATH"
# Bytecode writes are disabled for a read-only runtime filesystem.
ENV PYTHONDONTWRITEBYTECODE=1
EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
