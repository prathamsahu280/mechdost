#!/usr/bin/env bash
# Installs the host watchdog (run once on the server as root or with sudo; idempotent).
#   sudo bash /opt/mechdost/watchdog/install.sh
# Then fill /etc/mechdost/watchdog.env (keys below) and `systemctl start mechdost-watchdog.service` to test.
set -euo pipefail
SRC=$(cd "$(dirname "$0")" && pwd)
[ "$(id -u)" = 0 ] || { echo "run with sudo" >&2; exit 1; }
[ -f "$SRC/ops-watchdog.mjs" ] || { echo "ops-watchdog.mjs missing next to install.sh (the deploy copies it)" >&2; exit 1; }
chmod +x "$SRC/run.sh"
install -d -m 0755 /etc/mechdost
if [ ! -f /etc/mechdost/watchdog.env ]; then
  umask 177
  cat > /etc/mechdost/watchdog.env <<'ENV'
# Root-only (0600). Same values as the GitHub repository secrets / the app's .env. Never commit, never print.
OPS_WA_TOKEN=
OPS_WA_PHONE_ID=
OPS_WA_TO=+91xxxxxxxxxx
RESEND_API_KEY=
OPS_EMAIL_TO=you@example.com
# Optional: SSR_API_SECRET=<same as the server .env> (probes use the API trusted bucket, never 429)  OPS_WA_API_VERSION=v23.0  OPS_EMAIL_FROM="MechDost <noreply@mechdost.com>"  WATCH_EXTRA_URLS=https://...,https://...
ENV
  echo "created /etc/mechdost/watchdog.env: fill it in"
fi
chmod 0600 /etc/mechdost/watchdog.env
install -m 0644 "$SRC/mechdost-watchdog.service" "$SRC/mechdost-watchdog.timer" /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now mechdost-watchdog.timer
systemctl list-timers mechdost-watchdog.timer --no-pager
