#!/usr/bin/env bash
# One watchdog round, called by mechdost-watchdog.service. Uses the host's Node when there is one, else a throwaway
# node container (no install needed; the image is pulled once). State survives in /var/lib/mechdost-watchdog.
# Never prints an env value.
set -euo pipefail
DIR=$(cd "$(dirname "$0")" && pwd)
STATE=${STATE_FILE:-/var/lib/mechdost-watchdog/state.json}
if command -v node >/dev/null 2>&1 && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 20 ]; then
  exec node "$DIR/ops-watchdog.mjs" check --state "$STATE"
fi
exec docker run --rm --network host --read-only \
  -v "$DIR/ops-watchdog.mjs:/w/ops-watchdog.mjs:ro" -v "$(dirname "$STATE"):/state" \
  -e OPS_WA_TOKEN -e OPS_WA_PHONE_ID -e OPS_WA_TO -e OPS_WA_API_VERSION -e RESEND_API_KEY -e OPS_EMAIL_TO -e OPS_EMAIL_FROM -e WATCH_EXTRA_URLS \
  "${WATCHDOG_NODE_IMAGE:-node:24-alpine}" node /w/ops-watchdog.mjs check --state "/state/$(basename "$STATE")"
