#!/usr/bin/env bash
# greengraff deploy — run with sudo:  sudo bash /DATA/Downloads/greengraff/deploy.sh
set -euo pipefail

SRC=/DATA/Downloads/greengraff
DEST=/DATA/docker/greengraff

echo "==> Deploying greengraff to $DEST"

# Create destination and move the staged project in (preserve the .env).
mkdir -p "$DEST"
# Sync staged files into place (keeps existing ./data if re-deploying).
rsync -a --delete \
  --exclude 'data/cache' --exclude 'data/backups' \
  --exclude 'data/staging' --exclude 'data/featured.json' \
  "$SRC"/ "$DEST"/

# Ensure the data dir exists and is owned by the container user (uid 1000 /
# gid 1001 = docker_user:docker_group) so the app can write to it.
mkdir -p "$DEST/data/collections" "$DEST/data/cache" \
         "$DEST/data/backups" "$DEST/data/staging"
chown -R 1000:1001 "$DEST/data"

cd "$DEST"

echo "==> Building and starting the container"
docker compose up -d --build

echo "==> Waiting for health…"
sleep 8
docker compose ps
echo ""
echo "==> Recent logs:"
docker compose logs --tail=30 greengraff || true

echo ""
echo "==> Local check (inside server):"
curl -s -o /dev/null -w "  /gate -> HTTP %{http_code}\n" http://127.0.0.1:3000/gate || echo "  (not responding yet — check logs)"

echo ""
echo "Done. Point your reverse proxy at  <server-ip>:3000  for your domain."
echo "Remember: ORIGIN in .env must match that domain (currently: $(grep -E '^ORIGIN=' "$DEST/.env" | cut -d= -f2-))"
