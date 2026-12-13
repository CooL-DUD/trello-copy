#!/bin/sh
# API container entrypoint: apply migrations, optionally seed demo data, then start the server.
set -e

echo "[entrypoint] Applying database migrations..."
npx --no-install prisma migrate deploy

if [ "${SEED_DEMO_DATA:-false}" = "true" ]; then
  echo "[entrypoint] Seeding demo data (SEED_DEMO_DATA=true)..."
  npx --no-install prisma db seed
fi

echo "[entrypoint] Starting: $*"
exec "$@"
