#!/usr/bin/env bash
# Zero-downtime release of the MechDost stack (decision 2026-12-01, docs/runbooks/deploy.md § 4).
# Runs ON THE SERVER in /opt/mechdost (the Deploy workflow copies it there and calls it over SSH); also the
# one-command rollback: `./release.sh <older commit sha>`.
#
#   usage:  ./release.sh <image-tag>
#   env:    DRY_RUN=1          print every command instead of running it (state is read from STACK_DIR)
#           STACK_DIR          default /opt/mechdost
#           DRAIN_SECONDS      wait after switching Caddy before the old slot is stopped (default 15)
#           HEALTH_TIMEOUT     seconds to wait for a new slot to become healthy (default 120)
#           MD_LEGACY          dry-run/test only: comma list of apps (web,api) treated as running the old
#                              single-slot containers
#
# Per app (api first, then web): start the idle slot with the new image, wait until healthy, check it through
# Caddy's network, switch Caddy (slots/<app>.caddy + graceful reload), wait for in-flight requests, stop the old
# slot. If the new slot is not healthy it is stopped and the old one keeps serving: a failed release changes nothing
# for visitors. Never prints .env values.
set -euo pipefail

STACK_DIR=${STACK_DIR:-/opt/mechdost}
DRAIN_SECONDS=${DRAIN_SECONDS:-15}
HEALTH_TIMEOUT=${HEALTH_TIMEOUT:-120}
DRY_RUN=${DRY_RUN:-0}
TAG=${1:?usage: release.sh <image-tag>}

cd "$STACK_DIR"

log() { printf '[release] %s\n' "$*"; }
die() { printf '[release] ERROR: %s\n' "$*" >&2; exit 1; }

# One release at a time (2026-12-14): a deploy, the nightly restart and the watchdog's auto-heal all call this script, and
# two swaps at once could switch Caddy to a slot the other one is stopping. The second one waits (up to 15 min).
if [ "$DRY_RUN" != 1 ] && command -v flock >/dev/null 2>&1; then
  exec 9>"$STACK_DIR/.release.lock"
  flock -w 900 9 || die "another release is still running after 15 minutes"
fi

# Run (or, in a dry run, only print) a command that changes something.
run() {
  if [ "$DRY_RUN" = 1 ]; then printf '+ %s\n' "$*"; else "$@"; fi
}
compose() { docker compose "$@"; }

case "$TAG" in
  *[!A-Za-z0-9._-]* | '') die "image tag has unexpected characters" ;;
esac

port_of() { case "$1" in web) echo 3000 ;; api) echo 4000 ;; esac; }
# The switch gate (decision 2026-12-03): the API slot must be READY, not just alive. /ready answers 503 until the
# database answers and the sign-in wait script passed its startup self-test on the real Redis, so a slot that would
# refuse every sign-in is never switched to. Docker's HEALTHCHECK and Caddy's active check stay on /health (liveness),
# so a running slot never flaps.
path_of() { case "$1" in web) echo / ;; api) echo /ready ;; esac; }
other_slot() { case "$1" in blue) echo green ;; green) echo blue ;; *) echo blue ;; esac; }

# Edit one KEY=value line of .env (replace or append); the value is never printed.
set_env() {
  if [ "$DRY_RUN" = 1 ]; then printf '+ .env: %s=<value>\n' "$1"; return; fi
  sed -i "/^$1=/d" .env
  printf '%s=%s\n' "$1" "$2" >> .env
}

# Running containers of the old single-slot layout (compose services `web` / `api`, before 2026-12-01).
has_legacy() {
  case ",${MD_LEGACY:-}," in *",$1,"*) return 0 ;; esac
  command -v docker >/dev/null 2>&1 || return 1
  [ -n "$(docker ps -q --filter "label=com.docker.compose.project=mechdost" --filter "label=com.docker.compose.service=$1" 2>/dev/null)" ]
}

# Which slot of an app is live: blue | green | legacy | none (nothing running).
get_slot() {
  local app=$1 line
  line=$(grep "^$app=" .slots 2>/dev/null || true)
  if [ -n "$line" ]; then echo "${line#*=}"; return; fi
  if has_legacy "$app"; then echo legacy; else echo none; fi
}

set_slot() {
  if [ "$DRY_RUN" = 1 ]; then printf '+ .slots: %s=%s\n' "$1" "$2"; return; fi
  { grep -v "^$1=" .slots 2>/dev/null || true; printf '%s=%s\n' "$1" "$2"; } > .slots.tmp
  mv .slots.tmp .slots
}

upstream_of() { # app slot
  case "$2" in
    blue | green) echo "${1}_${2}:$(port_of "$1")" ;;
    *) echo "${1}:$(port_of "$1")" ;; # legacy container (network alias = service name)
  esac
}

# Caddy reads these on start; they must exist before the first `up` of the new Caddy mounts.
ensure_slot_files() {
  run mkdir -p slots
  local app
  for app in web api; do
    if [ ! -f "slots/$app.caddy" ] || [ "$DRY_RUN" = 1 ]; then
      if [ "$DRY_RUN" = 1 ]; then
        printf '+ slots/%s.caddy (if missing): to %s\n' "$app" "$(upstream_of "$app" "$(get_slot "$app")")"
      else
        printf 'to %s\n' "$(upstream_of "$app" "$(get_slot "$app")")" > "slots/$app.caddy"
      fi
    fi
  done
}

# Validate first (a bad file must never reach the running Caddy), then a graceful reload. A just-started Caddy needs
# a moment before its admin endpoint answers, so the reload is retried.
caddy_reload() {
  local try
  run docker compose exec -T caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile || return 1
  for try in 1 2 3 4 5 6 7 8 9 10; do
    if run docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile; then return 0; fi
    sleep 1
  done
  return 1
}

wait_healthy() { # service
  local svc=$1 waited=0 id status
  [ "$DRY_RUN" = 1 ] && { printf '+ wait until %s is healthy (<= %ss)\n' "$svc" "$HEALTH_TIMEOUT"; return 0; }
  while [ "$waited" -lt "$HEALTH_TIMEOUT" ]; do
    id=$(compose ps -q "$svc")
    if [ -n "$id" ]; then
      status=$(docker inspect -f '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' "$id")
      case "$status" in
        "running healthy") return 0 ;;
        exited* | dead*) return 1 ;;
      esac
    fi
    sleep 2
    waited=$((waited + 2))
  done
  return 1
}

# Real database-backed requests against the NEW API slot, from Caddy's network (incident 2026-12-11..12: /health was green
# while every database route timed out; "healthy" and /ready alone are not proof). Prints the HTTP status ("" = no
# answer) and takes more than SMOKE_MAX_SECONDS as a failure. $2 = JSON body for a POST.
SMOKE_MAX_SECONDS=${SMOKE_MAX_SECONDS:-5}
smoke_status() { # url [json-body]
  local out start=$SECONDS
  if [ -n "${2:-}" ]; then
    out=$(docker compose exec -T caddy wget -S -O /dev/null -T "$SMOKE_MAX_SECONDS" --header 'Content-Type: application/json' --post-data "$2" "$1" 2>&1 || true)
  else
    out=$(docker compose exec -T caddy wget -S -O /dev/null -T "$SMOKE_MAX_SECONDS" "$1" 2>&1 || true)
  fi
  if [ $((SECONDS - start)) -gt "$SMOKE_MAX_SECONDS" ]; then echo "slow"; return; fi
  printf '%s\n' "$out" | grep -oE 'HTTP/[0-9.]+ [0-9]{3}' | tail -n 1 | awk '{print $2}'
}

smoke_api() { # service  (0 = every check passed)
  local base="http://$1:4000" bad=0 st
  if [ "$DRY_RUN" = 1 ]; then
    printf '+ smoke %s: GET /v1/catalogue/products?limit=1, GET /v1/geo/pincode/492001, POST /v1/auth/password (junk) within %ss\n' "$1" "$SMOKE_MAX_SECONDS"
    return 0
  fi
  for sp in '/v1/catalogue/products?limit=1' '/v1/geo/pincode/492001'; do
    st=$(smoke_status "$base$sp")
    case "$st" in 2??) ;; *) log "smoke FAILED: GET $sp -> '${st:-no answer}'"; bad=1 ;; esac
  done
  st=$(smoke_status "$base/v1/auth/password" '{"junk":true}')
  case "$st" in 4??) ;; *) log "smoke FAILED: POST /v1/auth/password -> '${st:-no answer}' (expected 4xx)"; bad=1 ;; esac
  return $bad
}

stop_slot() { # app slot
  local app=$1 slot=$2 ids
  case "$slot" in
    blue | green)
      run docker compose stop -t 30 "${app}_${slot}"
      run docker compose rm -f "${app}_${slot}"
      ;;
    legacy)
      if [ "$DRY_RUN" = 1 ]; then printf '+ stop and remove the legacy %s container\n' "$app"; return; fi
      ids=$(docker ps -aq --filter "label=com.docker.compose.project=mechdost" --filter "label=com.docker.compose.service=$app")
      # shellcheck disable=SC2086 # ids are container ids, word splitting is wanted
      [ -z "$ids" ] || { docker stop -t 30 $ids >/dev/null; docker rm $ids >/dev/null; }
      ;;
  esac
}

deploy_app() { # app
  local app=$1 old new svc port path tagvar
  old=$(get_slot "$app")
  new=$(other_slot "$old")
  svc="${app}_${new}"
  port=$(port_of "$app")
  path=$(path_of "$app")
  tagvar="$(echo "$app" | tr a-z A-Z)_$(echo "$new" | tr a-z A-Z)_TAG"
  log "$app: live slot '$old', starting '$new' with tag ${TAG:0:12}"

  set_env "$tagvar" "$TAG"
  # Pull only when the image is not on the server yet (2026-12-14): the nightly restart and the watchdog's auto-heal
  # re-release the tag that is already running, without the registry login a deploy does; an always-pull failed with
  # "unauthorized" at 02:30 and left the slot unchanged. A deploy's new tag is missing, so it is still pulled.
  run docker compose pull --quiet --policy missing "$svc"
  run docker compose up -d --no-deps --force-recreate "$svc"

  if ! wait_healthy "$svc"; then
    log "$app: new slot did not become healthy; leaving '$old' live"
    [ "$DRY_RUN" = 1 ] || compose logs --tail 40 "$svc" 2>&1 | grep -oE '"message":"[a-z_]+"' | sort | uniq -c || true
    run docker compose stop "$svc"
    die "$app: release aborted, nothing changed for visitors"
  fi
  # Reachable (and, for the API, ready) from Caddy's own network, which is the path visitors take. A few tries: the
  # API's startup self-test may still be running when Docker first reports the slot healthy.
  local reached=0 try
  for try in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do
    if run docker compose exec -T caddy wget -q -O /dev/null -T 10 "http://$svc:$port$path"; then
      reached=1
      break
    fi
    log "$app: $path not ready yet (try $try)"
    sleep 2
  done
  if [ "$reached" != 1 ]; then
    run docker compose stop "$svc"
    die "$app: new slot is healthy but not ready ($path) from Caddy; release aborted, nothing changed"
  fi

  local prev=""
  [ "$DRY_RUN" = 1 ] || { [ -f "slots/$app.caddy" ] && prev=$(cat "slots/$app.caddy"); }
  if [ "$DRY_RUN" = 1 ]; then
    printf '+ slots/%s.caddy: to %s\n' "$app" "$(upstream_of "$app" "$new")"
  else
    printf 'to %s\n' "$(upstream_of "$app" "$new")" > "slots/$app.caddy.tmp"
    mv "slots/$app.caddy.tmp" "slots/$app.caddy"
  fi
  if ! caddy_reload; then
    [ "$DRY_RUN" = 1 ] || printf '%s\n' "$prev" > "slots/$app.caddy"
    run docker compose stop "$svc"
    die "$app: Caddy refused the new config; restored the old slot file, nothing changed"
  fi
  set_slot "$app" "$new"

  # Post-switch smoke test (API only): real database reads and a sign-in probe on the new slot. Any 5xx or an answer
  # slower than 5 s rolls back to the previous slot, which is still running (it is stopped only after the drain).
  if [ "$app" = api ] && ! smoke_api "$svc"; then
    log "$app: smoke test failed on '$new'; rolling back to '$old'"
    [ "$DRY_RUN" = 1 ] || { [ -n "$prev" ] && printf '%s\n' "$prev" > "slots/$app.caddy"; }
    caddy_reload || log "$app: Caddy reload failed during rollback; check by hand"
    set_slot "$app" "$old"
    run docker compose stop "$svc"
    die "$app: release rolled back, '$old' keeps serving (see docs/runbooks/deploy.md § 8)"
  fi

  log "$app: switched to '$new'; draining ${DRAIN_SECONDS}s, then stopping '$old'"
  run sleep "$DRAIN_SECONDS"
  stop_slot "$app" "$old"
}

# ------------------------------------------------------------------------------------------------------------
[ "$DRY_RUN" = 1 ] || [ -f .env ] || die ".env is missing in $STACK_DIR"
[ "$DRY_RUN" = 1 ] || { free -m | sed -n '1,2p'; }

set_env IMAGE_TAG "$TAG"
ensure_slot_files

# Shared services (redis, srh, caddy): started or left alone. No --remove-orphans here: it would remove the old
# single-slot containers before their replacement is live.
# The API runs when `api` is one of the COMPOSE_PROFILES in the stack's .env (`COMPOSE_PROFILES=api`, `a,api`,
# quoted or with a Windows line end). Live 2026-12-01: the old pattern never matched `COMPOSE_PROFILES=api`, so the
# first blue-green deploy switched only the web. Dry runs read the same .env; MD_API=1 forces it on for tests.
api_on=0
profiles=$(grep -E '^COMPOSE_PROFILES=' .env 2>/dev/null | tail -n 1 | cut -d= -f2- | tr -d '" ' || true)
case ",${profiles}," in *,api,*) api_on=1 ;; esac
[ "$DRY_RUN" = 1 ] && [ "${MD_API:-}" = 1 ] && api_on=1
if [ "$api_on" = 1 ]; then
  run docker compose up -d redis srh caddy
else
  run docker compose up -d caddy
fi
# A changed Caddyfile (copied by the deploy) is picked up by a graceful reload, not a restart.
caddy_reload || die "Caddy refused the Caddyfile; nothing was switched"

# API first: the website only ever talks to an API that is the same or newer (migrations are expand-first, § 6).
if [ "$api_on" = 1 ]; then deploy_app api; fi
deploy_app web

if [ "$api_on" = 1 ]; then
  # One worker at a time: compose stops the old one before it starts the new one. (The jobs lock their rows, so an
  # overlap would also be safe; this keeps it simple.)
  run docker compose up -d --no-deps worker
fi

log "done"
run docker compose ps
[ "$DRY_RUN" = 1 ] || { free -m | sed -n '1,2p'; }
