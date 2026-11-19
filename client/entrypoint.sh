#!/bin/bash
set -euo pipefail

# Ensure writable runtime directories exist (Kubernetes emptyDir mounts start empty).
mkdir -p /tmp/nginx/client /tmp/nginx/proxy /tmp/nginx/fastcgi /tmp/nginx/uwsgi /tmp/nginx/scgi
mkdir -p /etc/nginx/conf.d/optional

# Use the container's resolver by default (Docker and Kubernetes differ).
NGINX_RESOLVER=${NGINX_RESOLVER:-$(awk '/^nameserver / { print $2; exit }' /etc/resolv.conf)}
export NGINX_RESOLVER

# Render runtime configs from read-only templates into writable /etc/nginx/conf.d
envsubst '${NGINX_RESOLVER}' < /etc/nginx/templates/oidc.conf.template > /etc/nginx/conf.d/oidc.conf

if [[ "${DASHBOARD_REVERSE_PROXY:-}" == "true" ]]; then
    echo "Adding dashboards.conf"
    cp /etc/nginx/templates/dashboards.conf.template /etc/nginx/conf.d/optional/dashboards.conf
else
    rm -f /etc/nginx/conf.d/optional/dashboards.conf
fi

# Start OpenResty using the static read-only main config
exec /usr/local/openresty/bin/openresty -c /etc/nginx/nginx.conf -g "daemon off;"
