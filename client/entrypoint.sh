#!/bin/bash
set -e

if [[ ${OIDC_ENABLE:-false} == "true" ]]; then
  case "${OIDC_ISSUER:-}" in
    https://?*) ;;
    *) echo "OIDC_ISSUER must use HTTPS when OIDC is enabled." >&2; exit 1 ;;
  esac
  case "${OIDC_REDIRECT_URI:-}" in
    https://?*) ;;
    *) echo "OIDC_REDIRECT_URI must use HTTPS when OIDC is enabled." >&2; exit 1 ;;
  esac
fi

# Use the container's resolver by default (Docker and Kubernetes differ).
NGINX_RESOLVER=${NGINX_RESOLVER:-$(awk '/^nameserver / { print $2; exit }' /etc/resolv.conf)}
export NGINX_RESOLVER

# Substitute only deployment variables; preserve nginx variables.
mkdir -p /tmp/nginx
envsubst '${NGINX_RESOLVER}' < /usr/local/openresty/nginx/conf/nginx.conf.template > /tmp/nginx.conf
envsubst '${NGINX_RESOLVER}' < /etc/nginx/conf.d/oidc.conf.template > /tmp/oidc.conf

# Execute the command (nginx) as the non-root user
exec /usr/local/openresty/bin/openresty -c /tmp/nginx.conf -g "daemon off;"
