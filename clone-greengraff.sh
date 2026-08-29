#!/usr/bin/env bash
# One-time: clone greengraff from GitHub into the docker dir as a git checkout,
# preserving the existing .env and ./data. Run with sudo:
#   sudo bash /DATA/Downloads/clone-greengraff.sh
set -euo pipefail

REPO=https://github.com/artmaguire/greengraff.git
DEST=/DATA/docker/greengraff
ENV_BACKUP=/DATA/Downloads/greengraff-env.backup
TMP=/DATA/docker/.greengraff-clone-tmp

echo "==> Stopping existing container (if any)…"
if [ -d "$DEST" ] && [ -f "$DEST/docker-compose.yml" ]; then
  (cd "$DEST" && docker compose down) || true
fi

echo "==> Preserving current data + .env…"
# Keep the .env: prefer the live one, fall back to the backup.
if [ -f "$DEST/.env" ]; then cp "$DEST/.env" "$ENV_BACKUP"; fi

echo "==> Fresh clone into $TMP…"
rm -rf "$TMP"
git clone --depth 1 "$REPO" "$TMP"

echo "==> Moving existing ./data into the fresh checkout (preserve photos)…"
if [ -d "$DEST/data" ]; then
  rm -rf "$TMP/data"
  mv "$DEST/data" "$TMP/data"
fi

echo "==> Swapping into place…"
rm -rf "$DEST"
mv "$TMP" "$DEST"

echo "==> Restoring .env…"
cp "$ENV_BACKUP" "$DEST/.env"

echo "==> Ownership for the container user (uid 1000 / gid 1001)…"
mkdir -p "$DEST/data/collections" "$DEST/data/cache" "$DEST/data/backups" "$DEST/data/staging"
chown -R 1000:1001 "$DEST/data"

echo "==> Build + start…"
cd "$DEST"
docker compose up -d --build
docker image prune -f >/dev/null 2>&1 || true

echo "==> Status:"
sleep 6
docker compose ps
echo ""
echo "==> Git checkout ready at $DEST — future deploys: git pull && docker compose up -d --build"
echo "==> .env preserved. ORIGIN=$(grep -E '^ORIGIN=' "$DEST/.env" | cut -d= -f2-)"
