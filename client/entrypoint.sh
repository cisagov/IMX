#!/bin/bash
set -e

# Use the container's resolver by default (Docker and Kubernetes differ).
NGINX_RESOLVER=${NGINX_RESOLVER:-$(awk '/^nameserver / { print $2; exit }' /etc/resolv.conf)}
export NGINX_RESOLVER

# Substitute only deployment variables; preserve nginx variables.
mkdir -p /tmp/nginx
envsubst '${NGINX_RESOLVER}' < /usr/local/openresty/nginx/conf/nginx.conf.template > /tmp/nginx.conf
envsubst '${NGINX_RESOLVER}' < /etc/nginx/conf.d/oidc.conf.template > /tmp/oidc.conf

# Execute the command (nginx) as the non-root user
exec /usr/local/openresty/bin/openresty -c /tmp/nginx.conf -g "daemon off;"
