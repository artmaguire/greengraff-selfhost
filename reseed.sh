#!/usr/bin/env bash
# Fresh launch: reset featured history + clear collections so greengraff
# re-syncs all albums from scratch (full 10 per album / 5 favourites).
# Run:  sudo bash /DATA/Downloads/reseed.sh
set -euo pipefail
cd /DATA/docker/greengraff

echo "==> Clearing collections, cache, staging, and featured history…"
rm -rf data/collections/* data/cache/* data/staging/* data/featured.json 2>/dev/null || true
mkdir -p data/collections data/cache data/staging data/backups
chown -R 1000:1001 data

echo "==> Rebuilding + starting (bootstrap will do a full Immich sync)…"
docker compose up -d --build
docker image prune -f >/dev/null 2>&1 || true

echo "==> Waiting for the initial sync…"
prev=-1
for i in $(seq 1 30); do
  sleep 5
  n=$(find data/collections -type f 2>/dev/null | wc -l)
  echo "   [$((i*5))s] photos so far: $n"
  if [ "$n" -gt 0 ] && [ "$n" = "$prev" ]; then break; fi
  prev="$n"
done

echo ""
echo "==> Collections now:"
for d in data/collections/*/; do
  [ -d "$d" ] && echo "   $(basename "$d"): $(ls "$d" 2>/dev/null | wc -l) photos"
done
