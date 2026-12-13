# Incident 2026-12-14: uncached database requests hung after the self-healing pool release

## Summary

About 40 minutes after release 80a66a8f/4802eb24 (2026-12-14 00:21–00:50 IST) every API request that had to read the
database without a cached answer hung until the 10 s request timeout. Cached pages, `/health` and `/ready` kept
answering, so the outside checks stayed green. The in-app outage watchdog alerted the founder on WhatsApp and email at
01:45 IST. A restart of the API and worker at 04:25 IST restored service at once.

## Timeline (IST)

- 00:21 / 00:50 — release with `createSelfHealingDb` in the API and the worker (both previously plain `createDb`).
- ~01:30 — uncached GETs start answering 504 after 10 s (route label "/v1/*": timed out before the handler).
- 01:45 — in-app outage watchdog (`outage_errors`) alerts the founder (WhatsApp + email sent).
- 02:30 onward — worker shared pool `db_pool_recycled` (reason `health_ping_timeout`) 26 times in 3 h; every recycle
  failed the in-flight sweeps (`rsa_sweep_failed`, `refund_dispatch_failed`, `live_relay_failed`, `data_exports_failed`,
  `posthog_read_failed` ~26 each).
- 03:50 — founder reports the alert; lead finds 1,402 x 504 in 6 h (~18 % of API requests).
- 04:25 — `docker compose restart api_green worker`; uncached GETs answer 200 in 0.15 s.
- 04:30 — hotfix: both pools back to the plain `createDb` that had run 18 h without a fault; the deep health check stays
  for detection only (/ready, outage watchdog) and never tears down connections.

## Cause

The self-healing pool wrapper of 2026-12-13 (`packages/db/src/client.ts` `createSelfHealingDb`, wired into
`apps/api/src/server.ts` and `apps/api/src/worker.ts`). In the worker its 2 s health ping shared the two busy
connections, timed out under normal load and recycled the pool, killing running jobs. In the API, requests hung without
any recycle. The exact mechanism (why connections hang instead of erroring) is being proven by a root-cause
investigation: `docs/runbooks/incidents/2026-12-14-db-hang-root-cause.md` (to follow).

## What we changed

- Plain pools again (API + worker). Detect-only health. Guard test `apps/api/test/worker-pool-wiring.test.ts` forbids
  `createSelfHealingDb` in the worker.
- Nightly fresh start at 02:30 IST (founder): `deploy/nightly-restart/` — API and web through `release.sh` (zero-downtime
  swap, smoke test, rollback), worker restarted in place.

## Lessons

- Never ship a change to how database connections are created, recycled or health-checked without a watched soak of at
  least 2 h under real load first (pool-settings policy, `docs/runbooks/deploy.md` § 8, now covers wrappers too).
- `/ready` and cached pages can stay green while uncached reads hang: watchdogs must include an uncached database read.
