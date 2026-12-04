# Public defaults or approved internal mirrors; build arguments may override them.
ARG DOCKERHUB_REGISTRY=docker.io
ARG REGISTRY=${DOCKERHUB_REGISTRY}
FROM ${REGISTRY}/library/node:24-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable
WORKDIR /app

FROM base AS dev
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
COPY . .
EXPOSE 4200
CMD ["pnpm", "dev", "--host", "0.0.0.0"]

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
COPY . .
ARG BUILD_ENV=production
RUN pnpm build --configuration "$BUILD_ENV"

FROM ${REGISTRY}/openresty/openresty:1.31.9.1-alpine-fat AS setup
RUN luarocks install lua-resty-http && \
    luarocks install lua-resty-session && \
    luarocks install lua-resty-openidc && \
    luarocks install lua-resty-jwt

FROM ${REGISTRY}/openresty/openresty:1.31.9.1-alpine-slim AS prod
# Alpine repository selects compatible gettext, bash, and curl versions.
# hadolint ignore=DL3018
RUN apk upgrade --no-cache && apk add --no-cache gettext bash curl

COPY --from=setup /usr/local/openresty/luajit/share/lua/5.1/ /usr/local/openresty/luajit/share/lua/5.1/
COPY --from=setup /usr/local/openresty/luajit/lib/lua/5.1/ /usr/local/openresty/luajit/lib/lua/5.1/

# Keep all static configs and templates read-only in /etc/nginx; only /etc/nginx/conf.d
# (rendered runtime config) and /tmp/nginx (temp buffers) are writable at runtime.
RUN mkdir -p /tmp/nginx/client /tmp/nginx/fastcgi /tmp/nginx/proxy /tmp/nginx/scgi /tmp/nginx/uwsgi \
             /etc/nginx/conf.d /etc/nginx/static.d /etc/nginx/templates /etc/nginx/oidc && \
    rm -f /etc/nginx/conf.d/default.conf && \
    chmod -R a+rX /usr/local/openresty/lualib /usr/local/openresty/nginx/modules \
                  /etc/nginx/static.d /etc/nginx/templates /etc/nginx/oidc && \
    chgrp -R 0 /etc/nginx/conf.d /tmp/nginx && \
    chmod -R g+rwX /etc/nginx/conf.d /tmp/nginx

COPY nginx.conf /etc/nginx/nginx.conf
COPY healthz.conf /etc/nginx/static.d/healthz.conf
COPY oidc.conf /etc/nginx/templates/oidc.conf.template
COPY dashboards.conf /etc/nginx/templates/dashboards.conf.template
COPY client.conf server.conf logout.conf /etc/nginx/oidc/

COPY --chmod=755 entrypoint.sh /entrypoint.sh
COPY --from=build /app/dist/ /usr/share/nginx/html/

RUN rm -f /etc/nginx/conf.d/default.conf

USER 1042
EXPOSE 8080
ENTRYPOINT ["/entrypoint.sh"]
