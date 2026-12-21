#!/usr/bin/env bash
# One watchdog round, called by mechdost-watchdog.service. Uses the host's Node when there is one, else a throwaway
# node container (no install needed; the image is pulled once). State survives in /var/lib/mechdost-watchdog.
# Never prints an env value. SSR_API_SECRET (optional, in /etc/mechdost/watchdog.env, same value as the server's .env) lets the
# probes of api.mechdost.com use the API's trusted bucket instead of the guest limit (incident 2026-12-21).
#
# Auto-heal (founder 2026-12-14): when the round asks for it (a `heal-requested` file next to the state, written by
# ops-watchdog.mjs at most once per 30 min and twice per incident) this starts mechdost-nightly-restart.service: the
# API + web blue/green swap (smoke test, automatic rollback) and a worker restart. Starting it while it already runs
# does nothing. WATCHDOG_AUTO_HEAL=0 in /etc/mechdost/watchdog.env turns auto-heal off.
set -uo pipefail
DIR=$(cd "$(dirname "$0")" && pwd)
STATE=${STATE_FILE:-/var/lib/mechdost-watchdog/state.json}
HEAL_FILE="$(dirname "$STATE")/heal-requested"
export WATCHDOG_AUTO_HEAL=${WATCHDOG_AUTO_HEAL:-1}
rm -f "$HEAL_FILE"
if command -v node >/dev/null 2>&1 && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 20 ]; then
  node "$DIR/ops-watchdog.mjs" check --state "$STATE"
  rc=$?
else
  docker run --rm --network host --read-only \
    -v "$DIR/ops-watchdog.mjs:/w/ops-watchdog.mjs:ro" -v "$(dirname "$STATE"):/state" \
    -e OPS_WA_TOKEN -e OPS_WA_PHONE_ID -e OPS_WA_TO -e OPS_WA_API_VERSION -e RESEND_API_KEY -e OPS_EMAIL_TO -e OPS_EMAIL_FROM -e WATCH_EXTRA_URLS -e SSR_API_SECRET \
    -e WATCHDOG_AUTO_HEAL \
    "${WATCHDOG_NODE_IMAGE:-node:24-alpine}" node /w/ops-watchdog.mjs check --state "/state/$(basename "$STATE")"
  rc=$?
fi
if [ -f "$HEAL_FILE" ]; then
  rm -f "$HEAL_FILE"
  if [ "$WATCHDOG_AUTO_HEAL" = 1 ] && systemctl start --no-block mechdost-nightly-restart.service; then
    echo "[watchdog] auto-heal: started mechdost-nightly-restart.service"
  else
    echo "[watchdog] auto-heal: could not start mechdost-nightly-restart.service" >&2
    rc=1
  fi
fi
exit "$rc"
