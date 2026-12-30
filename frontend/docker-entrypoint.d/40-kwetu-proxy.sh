#!/bin/sh
# Render Nginx config from runtime environment variables before Nginx starts.
# Official nginx:stable-alpine entrypoint runs every executable in /docker-entrypoint.d/.
set -eu

PORT="${PORT:-80}"
BACKEND_INTERNAL_URL="${BACKEND_INTERNAL_URL:-http://backend:5000}"

case "$PORT" in
  ''|*[!0-9]*)
    echo "Invalid PORT value: $PORT (must be an integer 1-65535)" >&2
    exit 1
    ;;
esac

case "$BACKEND_INTERNAL_URL" in
  http://*|https://*) ;;
  *)
    echo "BACKEND_INTERNAL_URL must start with http:// or https:// (got: $BACKEND_INTERNAL_URL)" >&2
    exit 1
    ;;
esac

# Strip trailing slashes so /api/... and /uploads/... URIs are forwarded verbatim.
BACKEND_INTERNAL_URL="${BACKEND_INTERNAL_URL%/}"

# Extract clean upstream host[:port] for the Host header (Render routes by Host header).
BACKEND_PROXY_HOST="$(printf '%s' "$BACKEND_INTERNAL_URL" | sed -E 's#^[a-zA-Z]+://##; s#/.*$##; s#:80$##; s#:443$##')"

# Use container's configured DNS resolver so runtime proxy_pass hostnames resolve.
NGINX_RESOLVER="$(awk '/^nameserver[[:space:]]+/ {print $2; exit}' /etc/resolv.conf 2>/dev/null || true)"
NGINX_RESOLVER="${NGINX_RESOLVER:-127.0.0.11}"

export PORT BACKEND_INTERNAL_URL BACKEND_PROXY_HOST NGINX_RESOLVER

# Explicit variable list: never expand Nginx's own $uri, $host, $remote_addr, etc.
envsubst '${PORT} ${BACKEND_INTERNAL_URL} ${BACKEND_PROXY_HOST} ${NGINX_RESOLVER}' \
  < /etc/nginx/kwetu.conf.template \
  > /etc/nginx/conf.d/default.conf

echo "Kwetu Nginx configured: listen=${PORT}, backend upstream=${BACKEND_INTERNAL_URL}"
