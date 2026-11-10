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

FROM ${REGISTRY}/openresty/openresty:alpine-fat AS setup
RUN luarocks install lua-resty-http && \
    luarocks install lua-resty-session && \
    luarocks install lua-resty-openidc && \
    luarocks install lua-resty-jwt

FROM ${REGISTRY}/openresty/openresty:alpine-slim AS prod
# Alpine repository selects compatible gettext and bash versions.
# hadolint ignore=DL3018
RUN apk upgrade --no-cache && apk add --no-cache gettext bash

COPY --from=setup /usr/local/openresty/luajit/share/lua/5.1/ /usr/local/openresty/luajit/share/lua/5.1/
COPY --from=setup /usr/local/openresty/luajit/lib/lua/5.1/ /usr/local/openresty/luajit/lib/lua/5.1/

RUN chmod -R a+rX /usr/local/openresty/lualib /usr/local/openresty/nginx/modules && \
    mkdir -p /tmp/nginx/logs /tmp/nginx/client /tmp/nginx/fastcgi /tmp/nginx/proxy /tmp/nginx/scgi /tmp/nginx/uwsgi /etc/nginx/oidc && \
    chgrp -R 0 /tmp/nginx /var/run/openresty /usr/local/openresty/nginx/logs /etc/nginx/oidc && \
    chmod -R g+rwX /tmp/nginx /var/run/openresty /usr/local/openresty/nginx/logs /usr/local/openresty/nginx/conf /etc/nginx/conf.d /etc/nginx/oidc

COPY nginx.conf /usr/local/openresty/nginx/conf/nginx.conf.template
COPY oidc.conf /etc/nginx/conf.d/oidc.conf.template
COPY client.conf server.conf logout.conf /etc/nginx/oidc/
COPY dashboards.conf /etc/nginx/oidc/dashboards.conf.template

RUN rm -f /etc/nginx/conf.d/default.conf

COPY --chmod=755 entrypoint.sh /entrypoint.sh
COPY --from=build /app/dist/ /usr/share/nginx/html/

USER 1042
EXPOSE 8080
ENTRYPOINT ["/entrypoint.sh"]
