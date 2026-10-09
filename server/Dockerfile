# Public defaults or approved internal mirrors; build arguments may override them.
ARG GHCR_REGISTRY=ghcr.io
ARG DOCKERHUB_REGISTRY=docker.io
ARG REGISTRY=${GHCR_REGISTRY}
ARG RUNTIME_REGISTRY=${DOCKERHUB_REGISTRY}
FROM ${REGISTRY}/astral-sh/uv:python3.14-trixie-slim AS base
WORKDIR /app
ENV UV_LINK_MODE=copy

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

FROM ${RUNTIME_REGISTRY}/library/python:3.14-slim AS prod
WORKDIR /app
RUN groupadd --gid 10001 app && useradd --uid 10001 --gid app app
# GID 0 ownership supports arbitrary runtime UIDs.
COPY --from=build --chown=10001:0 /app /app
USER 10001
ENV PATH="/app/.venv/bin:$PATH"
# Bytecode writes are disabled for a read-only runtime filesystem.
ENV PYTHONDONTWRITEBYTECODE=1
EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
