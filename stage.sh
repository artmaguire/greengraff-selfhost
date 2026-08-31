#!/usr/bin/env bash
# Build/refresh the STAGING greengraff container (LAN-only test instance).
# Runs from the current code checkout — lets you verify changes before
# touching production. Safe: uses its own data-staging dir + .env.staging.
#
#   sudo bash /DATA/docker/greengraff/stage.sh
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -f .env.staging ]; then
  echo "✗ .env.staging not found. Copy .env.staging.example → .env.staging and fill it in."
  exit 1
fi

mkdir -p data-staging/collections data-staging/cache data-staging/backups data-staging/staging
chown -R 1000:1001 data-staging

echo "==> Building + starting greengraff-staging…"
docker compose -f docker-compose.staging.yml --env-file .env.staging up -d --build
docker image prune -f >/dev/null 2>&1 || true

sleep 6
echo "==> Status:"
docker compose -f docker-compose.staging.yml ps
PORT=$(grep -E '^STAGING_PORT=' .env.staging | cut -d= -f2 || echo 3001)
BIND=$(grep -E '^STAGING_BIND=' .env.staging | cut -d= -f2 || echo 127.0.0.1)
echo ""
echo "Staging is up at  http://${BIND}:${PORT}  (LAN only, not proxied)."
