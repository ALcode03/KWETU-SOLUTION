#!/bin/sh
set -eu

UPLOAD_DIR="${UPLOADS_DIR:-/app/uploads}"

# Ensure uploaded photos volume is writable by the non-root `node` user, even on
# volumes created by an older container that ran as root.
if [ "$(id -u)" = "0" ]; then
  mkdir -p "$UPLOAD_DIR"
  chown -R node:node "$UPLOAD_DIR"
  chown node:node /app
fi

run_as_node() {
  if [ "$(id -u)" = "0" ]; then
    su-exec node "$@"
  else
    "$@"
  fi
}

echo "Running database migrations..."
run_as_node node node_modules/node-pg-migrate/bin/node-pg-migrate.js up

if [ "${RUN_SEED:-false}" = "true" ]; then
  echo "Loading sample apartments..."
  run_as_node node scripts/seed.js
fi

echo "Starting backend as unprivileged user..."
# exec an external binary directly (POSIX exec does not run shell functions).
if [ "$(id -u)" = "0" ]; then
  exec su-exec node node src/server.js
else
  exec node src/server.js
fi
