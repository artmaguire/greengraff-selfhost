#!/usr/bin/env bash
# Re-seed greengraff from Immich as if freshly launched this month.
# Run:  sudo bash /DATA/Downloads/greengraff/reseed.sh
set -euo pipefail
cd /DATA/docker/greengraff

echo "==> Clearing stale collection/cache/staging data…"
rm -rf data/collections/* data/cache/* data/staging/* data/featured.json 2>/dev/null || true
mkdir -p data/collections data/cache data/staging data/backups
chown -R 1000:1001 data

echo "==> Restarting container (picks up new ORIGIN + runs initial Immich sync)…"
docker compose up -d

echo "==> Waiting for the initial sync to run…"
for i in $(seq 1 24); do
  sleep 5
  n=$(find data/collections -type f 2>/dev/null | wc -l)
  echo "   [$((i*5))s] photos downloaded so far: $n"
  # Stop early once photos are present and the count settles.
  if [ "$n" -gt 0 ]; then
    prev="${prev:-0}"
    [ "$n" = "$prev" ] && break
    prev="$n"
  fi
done

echo ""
echo "==> Collections now:"
for d in data/collections/*/; do
  [ -d "$d" ] && echo "   $(basename "$d"): $(ls "$d" 2>/dev/null | wc -l) photos"
done

echo ""
echo "==> Recent logs:"
docker compose logs --tail=25 greengraff 2>/dev/null | grep -iE "immich|sync|warmed|scheduler|rotation|download" || docker compose logs --tail=25 greengraff
