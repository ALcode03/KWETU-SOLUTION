#!/bin/sh
set -e

echo "Running database migrations..."
npm run migrate

if [ "${RUN_SEED:-false}" = "true" ]; then
  echo "Loading sample apartments..."
  npm run seed
fi

echo "Starting backend..."
exec npm start
