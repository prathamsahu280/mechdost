#!/usr/bin/env bash
# Nightly fresh start of the MechDost stack (founder 2026-12-14: "schedule a daily restart of all the server
# worker,api,web at like 2:30 am ist"). API and web restart through release.sh with the tag already running (blue/green
# swap: zero downtime, database smoke test, automatic rollback); the worker restarts in place (no customer traffic).
# Then it checks /ready and an uncached database read. Never prints .env values. Logs go to the journal.
set -euo pipefail
cd /opt/mechdost
tag=$(grep -E '^IMAGE_TAG=' .env | tail -n 1 | cut -d= -f2- | tr -d '" ')
case "$tag" in *[!A-Za-z0-9._-]* | '') echo "[nightly] ERROR: no valid IMAGE_TAG in .env" >&2; exit 1 ;; esac
echo "[nightly] restarting api + web (zero-downtime swap) on ${tag:0:9}"
./release.sh "$tag"
echo "[nightly] restarting worker"
docker compose restart worker
sleep 30
ready=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 https://api.mechdost.com/ready || true)
# Area search with a fresh `q` is a real database read: the public cache keys on `q` (an unknown `?x=` param is dropped
# from the key, so it would be answered from the cache).
fresh=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "https://api.mechdost.com/v1/geo/localities?q=nightly$(date +%s)&limit=1" || true)
echo "[nightly] after restart: /ready $ready, uncached read $fresh"
docker compose ps --format '{{.Service}} {{.State}}' | grep -E '^(api|web|worker)' || true
case "$ready$fresh" in 200200) echo "[nightly] ok" ;; *) echo "[nightly] WARNING: check failed after restart" >&2; exit 1 ;; esac
