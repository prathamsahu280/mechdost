# Monitoring: Sentry (errors) and PostHog (product analytics)

Decision 2026-11-14 (`docs/decisions.md` "Monitoring"). Both run in the **EU** and are **off when their keys are empty** — the website, the API and the worker start normally without them. Specs: 12 (forwarding), 16 (Sentry, JS budget), 08 (Admin → Errors).

## What is wired

| Piece                 | Where                                                                                    | What it sends                                                                                                      |
| --------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| API errors            | `apps/api/src/monitoring/sentry.ts`, `errors.ts`                                         | Unhandled exceptions (the 500s) + every `log('error', …)` line, max one per message per 10 min                     |
| Worker errors         | same module, started in `apps/api/src/worker.ts`                                         | Failed jobs (offer expiry, stock holds, outbox, PostHog read failures …) as log messages                           |
| Website server errors | `apps/web/src/instrumentation.ts` → `lib/sentry-server.ts`                               | Every failed server render / server function / route handler (`onRequestError`)                                    |
| Browser errors        | `apps/web/src/lib/error-reporting.ts` → `lib/sentry-browser.ts` (loaded after 1st error) | Uncaught errors, unhandled rejections and error-boundary errors; max 10 per page                                   |
| Product analytics     | `apps/api/src/analytics/posthog.ts`, started in the worker                               | Consented web events + server events from the event store, every 30 s                                              |
| Admin → Errors        | `GET /v1/admin/errors` → `apps/api/src/monitoring/sentry-issues.ts`                      | Reads the latest unresolved issues of both Sentry projects (counts and links) for super admin / operations manager |

Nothing personal leaves: Sentry v11 (2026-11-30) is told to collect nothing on its own (`dataCollection: sentryDataCollectionOff()` in every `init`; v11 collects everything when that is unset), and events pass `scrubErrorEvent` (`packages/shared/src/error-scrub.ts`: no user, host, body, headers, cookies, query strings; no emails, phone numbers, tokens or SQL parameters in messages). PostHog gets only events with consent under notice `2026-11-14`+, personless, GeoIP off, props scrubbed again; server events carry no user.

## Public response cache and who is calling (egress pass 3, 2026-12-08)

- **Cache health:** the API logs `public_cache` every 500 lookups: `hits`, `misses`, `shared` (waited for another
  request's answer), `bypass` (signed-in or odd query), `stored`, `overBudget` (Redis byte budget full, answer served
  but not stored), `redisErrors`, `memoryMode` (Redis down, in-process copies), `redisBytes`.
  `docker compose logs --since 1h api_<slot> | grep -E 'public_cache'`. A hit ratio under ~30 % after a day means the
  traffic is mostly unique URLs (crawlers walking the catalogue): read the bot report. `public_cache_redis_down` means
  Redis was slow (> 250 ms) or failing; requests still work. `public_cache_unclassified_write` means a write route is
  missing from `WRITE_RULES` (the rules test should have caught it; it clears every tag meanwhile).
- **Single response:** `curl -sI '<api url>' | grep -i x-cache` → `HIT`, `MISS` or `BYPASS`.
- **Who is calling:** `bash /opt/mechdost/bot-report.sh --hours 24` (`docs/runbooks/traffic.md` "Bot report").
- **Egress:** snapshot `pg_stat_statements` before and a day after the deploy (spec 16 "Database egress") and read the
  Supabase egress graph.

## Reading 429s (API rate limits)

A 429 `RATE_LIMITED` response carries `Retry-After` and `RateLimit-Limit/Remaining/Reset` (the rule that answered). The API log line has the route and status 429, no personal data. The limit that tripped is told by `RateLimit-Limit`: the signed-in number (default 300) means one account was too busy; the guest number (600) means one IP not signed in; the flood number (3000) means one IP overall. Change the numbers in Admin → Settings (API request limits); they apply on every instance within 45 seconds. Spec 13 "Global API limits".

**Watchdog and 429 (2026-12-21):** the host watchdog and the GitHub uptime check treat HTTP 429 as "reachable, busy": the probe line reads `BUSY 429`, it is never a failure, never counts toward the two-failure alert and never asks for the auto-heal restart (a crawl once made the API answer 429 and a healthy stack was restarted). After 6 rounds in a row with a 429 (about 12 minutes; `busyStreak` in the state file) it sends ONE warning "API answering 429 for N minutes (busy, not down)", no restart; a round without a 429 resets it. The probes stay unauthenticated (the watchdog does not hold `SSR_API_SECRET`).

## Settings

| Variable                                                                      | Where                                     | Value                                                                                 |
| ----------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------- |
| `SENTRY_DSN`                                                                  | server `.env` (API + worker)              | DSN of project `mechdost-api-actual` (`https://…@o….ingest.de.sentry.io/…`)           |
| `SENTRY_ENVIRONMENT`                                                          | server `.env`                             | `production`                                                                          |
| `SENTRY_RELEASE`                                                              | set by `deploy/compose.yml` (`IMAGE_TAG`) | the deployed commit                                                                   |
| `NEXT_PUBLIC_SENTRY_DSN`                                                      | GitHub variable (build argument)          | DSN of project `mechdost-api` (the website project — the slug is a historic accident) |
| `SENTRY_AUTH_TOKEN`                                                           | GitHub **secret** only                    | org token with CI scope (source-map upload); never on the server                      |
| `SENTRY_ORG`, `SENTRY_PROJECT_WEB`, `SENTRY_PROJECT_API`, `SENTRY_URL`        | GitHub variables                          | `mechdost`, `mechdost-api`, `https://de.sentry.io`                                    |
| `SENTRY_API_TOKEN`                                                            | server `.env`                             | read-only Internal Integration token (64 hex) for Admin → Errors                      |
| `SENTRY_ORG`, `SENTRY_PROJECT_WEB`, `SENTRY_PROJECT_API`, `SENTRY_REGION_URL` | server `.env`                             | `mechdost`, `mechdost-api`, `mechdost-api-actual`, `https://de.sentry.io`             |
| `POSTHOG_KEY`                                                                 | server `.env`                             | project API key `phc_…`                                                               |
| `POSTHOG_HOST`                                                                | server `.env`                             | `https://eu.i.posthog.com`                                                            |

The API refuses malformed values at start-up (`apps/api/src/config.ts`, error names the variable, never the value). **This is fail-fast even for these optional settings:** a mistyped `SENTRY_DSN`, `POSTHOG_KEY` or `SENTRY_API_TOKEN` stops the API and the worker (the site shows 502 for API calls), it is not silently ignored. To recover: `docker compose logs api --tail 20` shows `config_invalid` with the variable's name → fix or empty that line in `/opt/mechdost/.env` → `docker compose up -d --wait api worker` → `curl -fsS https://api.mechdost.com/health`. An empty value always means "off" and is always accepted.

**Sentry project settings to set once, in both projects** (`mechdost-api` and `mechdost-api-actual`): Settings → Projects → _project_ → Security & Privacy → **Prevent Storing of IP Addresses: on**, and **Data Scrubber: on** with **Use Default Scrubbers: on** (a second line of defence behind our `beforeSend`). The SDKs already send no IP (`sendDefaultPii: false`), but Sentry would otherwise record the sender's IP from the request.

### Create the read-only token for Admin → Errors (EU region)

1. Sign in at **https://de.sentry.io** (or `https://mechdost.sentry.io`) → **Settings → Developer Settings → Custom Integrations → Create New Integration → Internal Integration**.
2. Name it `MechDost admin panel (read-only)`. Permissions: **Issue & Event: Read**, **Project: Read**, **Organization: Read**; everything else **No Access**. No webhooks.
3. Save, then copy the token under **Tokens** (64 hex characters) into the server `.env` as `SENTRY_API_TOKEN=…` (with the org/project/region lines above), and restart: `docker compose up -d api`.
4. Check: Admin → Errors shows both projects (or "No unresolved problems"). "Not connected" means one of token/org/project is missing; "Sentry could not be reached" for one project means a wrong slug or a token without access to it.

Never use the CI token (`SENTRY_AUTH_TOKEN`) here: it can upload releases. To revoke: delete the token in the integration; the panel falls back to an error message for each project.

## Reading Sentry

- **Issues** (https://mechdost.sentry.io/issues/, EU): filter by project (`mechdost-api` = website, `mechdost-api-actual` = API + worker), `environment:production`, and `release:<commit>` to see what a deploy broke. Tag `service` is `web`, `api` or `worker`; API exceptions carry `route` and `requestId` (search the API logs for that request id: `docker compose logs api | grep <id>`).
- Log-message issues are named after the log line (`assignment_expiry_failed`, `posthog_read_failed`, …) with the safe fields (`errorName`, `pgCode`, `frames`) under "Additional data".
- **Alerts to create** (Alerts → Create Alert → Issues): "A new issue is created" in each project → email the owner; "Number of events > 50 in 1 h" → email. Turn on **Spike protection** (Settings → Subscription) so a storm cannot use up the monthly quota.
- Browser stack traces are readable when the Deploy run had `SENTRY_AUTH_TOKEN` (source maps uploaded for that release). If they show minified names, check that the Deploy log says the upload ran (no "upload failed" line).
- API and worker frames show TypeScript files and lines because the image runs Node with `--enable-source-maps`. Cost: only when a stack is read (an error is logged or reported) Node maps each frame through `dist/*.mjs.map`; the maps are parsed once per process (a few MB of memory) and normal requests pay nothing. If an error storm ever shows high CPU, remove `NODE_OPTIONS=--enable-source-maps` from `apps/api/Dockerfile` (frames then point into `dist/server.mjs`).
- Uncaught errors in the worker's PostHog loop are logged as `posthog_tick_failed` and never end the worker; a row that cannot be converted is skipped (`posthog_row_skipped`).

- **Sign-in failures** are issues named `SignInStepFailed <stage> <code>` in the website project (`mechdost-api`), one issue per reason (spec 12 `auth_code_failed`). `save store/timeout` = a browser could not save the sign-in in time and we kept it another way: the person noticed nothing. `exchange …`, `password http/5xx` and `send …` cost customers: look the same day. Worth an alert: "a new issue is created" with `SignInStepFailed` in its title.

## Reading PostHog (EU)

- https://eu.posthog.com → **Web analytics** (from `$pageview` with `$pathname`), **Product analytics** → Insights. Useful insights: page views by `$pathname`; funnel `view_item` → `add_to_cart` → `begin_checkout` → `purchase_submitted` (web, by visitor id); `purchase` count and `totalPaise` sum (server events, distinct id `mechdost-server`).
- Events are **personless**: there are no person profiles, and web and server events are not joined to one person (server events carry no user). "Unique users" means unique random visitor ids.
- Project settings to set once: **Discard client IP data: on**; **Session replay: off**; **Autocapture: off** (nothing is captured in the browser anyway).
- Worker log lines: `posthog_forwarded {forwarded, skipped, dropped}` (every busy 30 s), `posthog_batch_dropped` (PostHog refused or was down after 3 attempts), `posthog_read_failed` (database). Dropped events stay in our own `events` table.

## Turning things off

- **Sentry, API/worker:** empty `SENTRY_DSN` in the server `.env`, `docker compose up -d api worker`.
- **Sentry, website:** empty the GitHub variable `NEXT_PUBLIC_SENTRY_DSN` and redeploy (the DSN is compiled into the build; the CSP then drops the Sentry host).
- **PostHog:** empty `POSTHOG_KEY`, `docker compose up -d worker`. Already-sent data is deleted in PostHog (Project settings → Delete data, or by event).
- **Admin → Errors:** empty `SENTRY_API_TOKEN` → "not connected".
- A visitor's erasure request: their events are personless with a random id that is not linked to their account; delete by that visitor id in PostHog if they provide it (the browser stores it as `mechdost-visitor`).

## Worker health: what to look for (incident 2026-11-16)

- `notify_tick` (info, every 5 min): `{channels, ticks, claimed, sent, failed, retried, skipped, stuck, errors}` since the previous line. **No `notify_tick` line for 10 minutes = the dispatcher is gone; `stuck > 0` or a `notify_tick_stuck` error = a query hung and was replaced after 120 s.** If the outbox has `pending` rows older than a minute and `claimed` stays 0, check `channels`.
- `notify_channel_off` (warn, at start): a channel without its key (`RESEND_API_KEY` for email, `WHATSAPP_*`) is off **by design**; rows for it stay `pending` and nothing is logged per row. This was the cause of the 2026-11-16 "outbox not sent" report: the server `.env` got `RESEND_API_KEY` at 06:56 and the worker was restarted by the deploy after that. After changing `.env`, recreate the worker (`docker compose up -d worker`; a plain restart keeps the old environment) and read `worker_started.channels`.
- **Slow mail (incident 2026-11-16, bug 7):** rows needing attempts 2-3 and 150-250 s were a send-time lookup (template override, company, trust line, bill source) hanging on the shared pool until the 120 s server statement_timeout (57014) while the 120 s lease ran out. Every dispatcher step now has a LOCAL statement_timeout (8 s) and an app deadline (12 s); lookups get 4-10 s then fall back to the default text; the provider call has 30 s. Read: `notify_dispatch_failed` / `notify_tick_stuck` carry `phase` (claim, renew, send, record, event; stuck = no phase change for 45 s); `notify_record_failed_after_send` = the database was slow after the mail went out (retried once, never resent). SQL check: `select count(*) from notification_outbox where last_error = 'lease_expired' or attempts > 1` for recent rows; **any `lease_expired` means a sender hung or the worker died mid-send** and should be rare (none in normal days); `send_timeout` = provider call over 30 s.
- The dispatcher uses its own 1-connection pool (the other jobs share 2), so exports/copurchase cannot starve it.
- Error lines from `safeError` now carry `pgCode` (SQLSTATE) and `reason` (the database's or driver's own message of the wrapped cause, max 200 chars, quoted values hidden for data errors; never the query or parameters). A `data_exports_failed` with no `pgCode` and a `reason` like "argument must be of type string" is a driver-side encoding bug, not a database problem.

### Dead pool connections (DC-B11 root cause, live 2026-11-28)

A worker sweep can wait forever on a database connection that died (Supavisor transaction pooler): nothing runs on the
server, no lock waits, and postgres.js has no client-side query timeout. Live, the delivery offer sweep hung from
2026-11-28 00:04 UTC for ~4 h (`sweep_stuck`, then silence), so no rider offer expired.

- The delivery offer sweep has its own one-connection pool and a 60 s deadline per run; the short 30 s sweeps (shop
  accept timer, service requests, roadside offers, pauses, stock holds, ticket auto-close, unpaid orders, network
  jobs and stories) run through `boundedShared` with a 120 s deadline (`apps/api/src/sweep-pool.ts`).
- On a timeout the worker logs **`sweep_pool_recycled {sweep, afterMs}`**, drops that pool and opens a fresh one.
  The swapped pool is only the sweeps' own (`sweepPool`, and the delivery sweep's `deliveryPool`); the shared pool that
  the live relay and other long-lived parts hold is never replaced (incident 2026-11-28 15:46 IST: swapping it left the
  relay on an ended pool, `live_relay_failed: CONNECTION_ENDED` every second for 20 min until a worker restart).
- `live_relay_failed` repeating every second = the relay lost its pool: restart the worker, then find what ended it. One
  now and then is fine; several an hour means the pooler is dropping connections: check Supabase status.
- `sweep_heartbeat` (every 10 min, delivery) must keep appearing; a `sweep_stuck` without a following
  `sweep_pool_recycled` means the deadline did not fire: restart the worker (`docker compose restart worker`).
- `worker_db_stuck_exit` (2026-12-07): three ops heartbeats failed in a row (3 min, e.g. `CONNECTION_DESTROYED` after a
  deploy), so the worker exits on purpose and Docker (`restart: unless-stopped`) starts it with fresh connections. Seen
  once 2026-12-07 (WhatsApp messages sat unhandled until a manual restart). Repeating exits = check Supabase/pooler.
  Root cause found the same day: postgres.js pipelined queries behind the transaction pooler; one failing query left
  its connection waiting forever. Fix: `max_pipeline: 1` for pooled clients (`packages/db/src/client.ts`) and a 60 s
  deadline on the WhatsApp bridge and reply loops (`worker.ts`, `WA_LOOP_DEADLINE_MS`).

## Usage & limits (free-plan warnings, founder 2026-11-26)

Founder: "can u list the storage and stuff via these? and like give me warnings when we are about to exceed the free
limits right". Admin → **Usage & limits** (`/admin/usage`), the daily worker check, and `pnpm usage:check`.

### What is measured

| Metric code                                | Provider | How                                                                                                                | Default limit (free plan, checked 2026-11-26) |
| ------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| `r2_storage_bytes`                         | R2       | S3 ListObjectsV2 over the four `R2_BUCKET_*` buckets (SigV4, our signer), sum of sizes                             | 10 GB (10^9 bytes)                            |
| `r2_objects_count`                         | R2       | same listing                                                                                                       | none (shown only)                             |
| `r2_class_a_ops_month_count`               | R2       | **estimated**: our own count of uploads, copies, puts and listings (in-memory, flushed every minute)               | 1,000,000 / month                             |
| `r2_class_b_ops_month_count`               | R2       | **estimated**: our own count of signed reads, heads and range reads                                                | 10,000,000 / month                            |
| `supabase_db_bytes`                        | Supabase | `pg_database_size(current_database())`                                                                             | 500 MB                                        |
| `supabase_storage_bytes`, `_objects_count` | Supabase | `sum(metadata->>'size')` and `count(*)` of `storage.objects` (read-only)                                           | 1 GB / none                                   |
| `server_disk_used_bytes`                   | Server   | `statfs(USAGE_DISK_PATH)` inside the container (the Docker root filesystem on the VPS disk)                        | the measured total                            |
| `server_memory_used_bytes`                 | Server   | `MemTotal − MemAvailable` from `/proc/meminfo` (host figure); alerts **off** by default (a moment's reading)       | the measured total                            |
| `resend_emails_month_count`, `_day_count`  | Resend   | **estimated**: emails our dispatcher marked sent this UTC month / in the last 24 h (index `outbox_email_sent_idx`) | 3,000 / month, 100 / day                      |

Sources for the defaults: https://supabase.com/pricing (Free: 500 MB database, 1 GB file storage, 5 GB egress),
https://developers.cloudflare.com/r2/pricing/ (10 GB-month, 1M Class A, 10M Class B; Class A/B operation lists),
https://resend.com/pricing (Free: 3,000 emails a month, 100 a day). Decimal units (1 GB = 10^9 bytes) warn a little
earlier where a provider does not say which it uses. **If a plan changes, edit the limit on the page** (hard rule 8).

**Exact R2 operations (optional):** set `CLOUDFLARE_ANALYTICS_TOKEN` in the server `.env` (Cloudflare → My Profile →
API Tokens → Create → Custom: permission **Account → Account Analytics → Read**, the MechDost account only). The check
then reads `r2OperationsAdaptiveGroups` from the GraphQL Analytics API and labels the values "provider" instead of
"estimated". Without it nothing breaks.

**Not measured (by design):** Upstash Redis usage (needs a separate Upstash management API key; the database token
cannot read usage) and Resend's own counters (need a full-access key; ours is send-only). Supabase egress is not in
Postgres; read it in the Supabase dashboard (Usage).

### When it runs and what it sends

- **Daily**: the worker checks every hour (first time 2 minutes after start) and runs when the last daily check
  finished more than 23 h ago, so a restart never skips a day. Log line `usage_checked {stored, alerts, r2, supabase,
server, resend}`; failures `usage_check_failed` (never stops the worker).
- **Check now** (page header): 6 per hour per person and 12 per hour in total (each one lists the R2 buckets).
- Each provider answers `ok`, `not_configured` (no keys: skipped quietly), `failed` (nothing stored, never a 0) or
  `partial` (R2 listing cut at 200 pages per bucket or 20 s; outside Supabase the storage schema is missing).
- **Alerts:** at the warning (default 70 %) and critical (default 90 %) thresholds, one bell notice
  (`staff.usage_alert`, to staff with an all-cities `settings:read`: super admin, operations manager) and one email
  (`usage_limit_alert`, Admin → Notifications → Emails → "Emails to the MechDost team") per **metric, level and UTC
  month**. Crossing both at once sends only critical; a warning after that month's critical sends nothing. Recipients:
  the addresses typed on the page (in the chosen language), else every active super admin with a confirmed email (in
  their own language). No recovery note.

### Reading and fixing

- `docker compose logs worker | grep usage_` for the daily line. On the page: "Not set up" = the provider's keys are
  missing; "Could not be read" = the last check failed (numbers shown are older); "Partly read" = a floor.
- R2 `failed`: the R2 token needs **Object Read** on every bucket listed (ListObjectsV2 is part of Object Read).
- `pnpm usage:check` on the server (`docker compose exec api node …` is not needed: run it from a checkout with the
  production `.env`) prints the table only; `--record` stores the check and sends alerts like the daily job. It never
  prints keys, tokens or addresses.
- Tables (migration 0103): `usage_runs`, `usage_snapshots` (append-only, ML-ready: metric code with its unit, bigint
  value, limit at the time, source, UTC time), `usage_alerts` (append-only, unique per metric + level + month),
  `usage_limits` and `usage_alert_config` (the admin's, versioned and audited), `usage_counters` (our R2 counts).

**Since 2026-12-02** the critical level (default 90 %) of these metrics is sent by the ops alerts below (WhatsApp +
email + bell); this section still sends the 70 % warning (bell + email) and still records every crossing in
`usage_alerts`.

## Ops alerts and System health (founder 2026-12-02)

Founder: "warn me whenever Resend is about to hit its monthly limit or anything else — warn me at 90% — and I need a
message sent to my WhatsApp and email both; I need warnings for anything that might break our system, our website or
API". Admin → Usage & limits → **System health** (top of `/admin/usage`), the worker every 5 minutes, the API every 5
minutes (worker heartbeat), and the outage watchdog on GitHub Actions (next section). Code: `packages/shared/src/ops-alerts.ts`
(registry + decision), `ops-copy.ts` (words, en + hi), `packages/db/src/repo/ops-alerts.ts`, `apps/api/src/ops/*`,
migration 0142_ops_alerts.

### Channels

- **Critical → WhatsApp + email + bell.** Warning → email + bell (an admin can choose "Warnings and critical" for
  WhatsApp on the page). "Resolved" (incidents only) → email + bell, and WhatsApp when the incident had reached the
  WhatsApp level.
- Sent **directly** to Meta (template `ops_system_alert`) and Resend (email template `ops_system_alert`), **not through the
  notification outbox**: the outbox, its dispatcher, Resend and Meta are among the things watched. Each channel runs on
  its own: Resend at its limit still lets WhatsApp through and the other way round. Log line `ops_alert_delivered
{code, whatsapp, email, whatsappTo, emailTo}` (outcomes `sent`, `failed`, `skipped`, `not_configured`, `no_recipients`;
  counts only, never a number or an address); failures `ops_alert_whatsapp_failed` / `ops_alert_email_failed` with
  Meta / Resend codes only.
- Recipients: WhatsApp = `OPS_ALERT_WHATSAPP_TO` (server env) + the numbers on the page; email = `OPS_ALERT_EMAIL_TO` + the
  Usage & limits addresses (else the verified super admins), in the Usage & limits email language. Bell: staff with an
  all-cities `settings:read` (`staff.ops_alert`).
- WhatsApp alerts need only `WHATSAPP_PHONE_NUMBER_ID` + `WHATSAPP_ACCESS_TOKEN` (they work while `WHATSAPP_ENABLED=off`),
  and Meta must have approved `ops_system_alert` (submit: `docs/runbooks/whatsapp-templates.md`). Until then the WhatsApp
  outcome is `failed` (Meta code 132001) and the email still goes.

### What is watched (defaults; every threshold editable on the page)

| Monitor                            | Reading                                                         | Warning / critical      | Kind (alert rule)                 |
| ---------------------------------- | --------------------------------------------------------------- | ----------------------- | --------------------------------- |
| `resend_emails_month_pct`          | emails sent this UTC month vs the Resend limit (fresh, 5 min)   | (70 % via Usage) / 90 % | limit, once per level per month   |
| `resend_emails_day_pct`            | emails sent in the last 24 h vs 100/day                         | (70 % via Usage) / 90 % | limit, once per level per IST day |
| `supabase_db_pct`                  | `pg_database_size` vs 500 MB (fresh)                            | (70 % via Usage) / 90 % | limit, monthly                    |
| `supabase_storage_pct`, `r2_*_pct` | last Usage & limits check                                       | (70 % via Usage) / 90 % | limit, monthly                    |
| `ai_assistant_cap_pct`             | assistant spend today vs `assistant.daily_cost_cap_paise`       | 70 % / 90 %             | limit, per IST day                |
| `whatsapp_tier_pct`                | unique WhatsApp recipients in 24 h vs Meta's messaging tier     | 70 % / 90 %             | limit, per IST day                |
| `server_disk_pct`                  | disk used                                                       | 80 % / 90 %             | incident (2 readings, resolve)    |
| `server_memory_pct`                | `MemTotal − MemAvailable`                                       | 85 % / 95 %             | incident, **3 readings = 15 min** |
| `server_load_pct`                  | 5-min load average per core                                     | 150 % / 300 %           | incident, 3 readings              |
| `db_reachable_state`               | `select 1` within 10 s (decided in the worker's memory)         | – / down                | incident, 2 readings              |
| `db_connections_pct`               | `pg_stat_activity` vs `max_connections`                         | 70 % / 90 %             | incident                          |
| `worker_heartbeat_seconds`         | age of the worker heartbeat (checked by the **API**)            | 10 / 15 min             | incident, 1 reading               |
| `worker_sweep_stuck_seconds`       | longest in-flight delivery sweep                                | 3 / 5 min               | incident                          |
| `outbox_oldest_seconds`            | oldest due notification on a channel the worker sends           | 10 / 30 min             | incident                          |
| `outbox_failed_hour_count`         | notifications that failed for good in the last hour             | 5 / 20                  | incident                          |
| `whatsapp_quality_state`           | Meta quality rating (green/yellow/red, not connected = red)     | yellow / red            | incident (read hourly)            |
| `whatsapp_token_days`              | `debug_token` expiry (a never-expiring System User token: none) | 14 / 3 days             | incident, reminder daily          |
| `api_5xx_rate_bp`                  | 5xx share of all API instances' last 5 min (≥ 20 requests)      | 2 % / 10 %              | incident                          |
| `api_p95_ms`                       | p95 latency, worst instance, last 5 min                         | 1.5 s / 5 s             | incident, 3 readings              |
| `razorpay_webhook_failures_count`  | bad signatures + mismatched/unknown payments in 5 min           | 3 / 10                  | incident                          |
| `tls_web_days`, `tls_api_days`     | certificate days left for `OPS_TLS_HOSTS` (read every 6 h)      | 14 / 7 days             | incident, reminder daily          |

**Rules** (pure, `decideOpsAlert`, unit-tested): a _limit_ alerts once per level per period, critical wins, no
"resolved"; an _incident_ opens after its readings in a row (a single spike never alerts), sends "resolved" after as many
good readings, and repeats an open critical every 12 h (24 h for certificates and tokens). **Flap limit:** at most 4
(limits) / 6 (incidents) messages per monitor per 6 hours; past it a decision is stored as "held back" (`flapping`).
**Mute:** an admin mutes a monitor for 1–72 h (audited `ops.monitor_muted`); its state keeps moving, nothing is sent.
A probe that fails shows "Not measured" (never green); a probe that is not set up on this server sends no reading.

### Where the numbers come from

- Worker (`ops_round` every 5 min, first one a minute after start; `ops_round_failed` on error): its own one-connection
  pool, recycled when `select 1` fails. Heartbeat row `ops_heartbeats.worker` every minute.
- API: each instance counts requests, 5xx, latency (sampled) and Razorpay webhook failures in memory and writes one
  `ops_api_samples` row a minute (timer, never on the request path); kept 2 days. Every 5 minutes the API checks the
  worker heartbeat.
- Tables (0142): `ops_monitor_state` (worker memory), `ops_monitor_settings` (admin, versioned, audited),
  `ops_alert_config` (WhatsApp numbers, level), `ops_alerts` (append-only: monitor, kind, level, value, channel outcomes;
  no address or number), `ops_heartbeats`, `ops_api_samples`.

### Alerts with fixed phrases (not on System health)

Sent straight to WhatsApp and email by the process that notices, at most once an hour each (five minutes after a message that reached nobody), to `OPS_ALERT_WHATSAPP_TO` and `OPS_ALERT_EMAIL_TO` (`apps/api/src/ops/fixed-alert.ts`, words in `opsHealth.*`). No monitor, no threshold on the page, no row in `ops_alerts`; log lines `fixed_alert_sent`, `fixed_alert_failed`.

- `optout_key_missing`, `optout_audit_failed`, `optout_skip_spike`: the WhatsApp opt-out switch (2026-12-16).
- `code_reports_full` (2026-12-24, again every six hours while it goes on, one message for all API instances): more than 200 reports of sign-in codes in an hour (`CODE_REPORTS_ALL`). As long as they keep coming only proven numbers are noted (log line `code_attempt_limit_reached`, once a minute), and Admin → Customers → Unfinished sign-ups may list numbers of people who never asked. Look at the list before anybody calls: many new lines with "Asked for a code" and nothing after it are not customers. Real sign-ups are not affected. A campaign that brings more than forty sign-ups an hour needs a higher number first.

### How to change, mute and test

- Thresholds, on/off, mute: Admin → Usage & limits → System health → Edit / Mute (super admin). The free-plan monitors
  follow the critical threshold set under Usage & limits unless a monitor has its own.
- **Test the delivery:** `pnpm ops:alert:test` (dry run: channels, recipients masked, the sample alert in both
  languages) and `pnpm ops:alert:test --send` (sends that one sample; prints `Sent: WhatsApp …, email …`). Run on the
  server checkout with the production `.env`.
- Not watched (no clean source, see gaps in `docs/questions-for-user.md` Q-OPS-3): Firebase phone-auth SMS quota (set a
  budget alert in the Google Cloud console), database backups (Supabase free plan has no downloadable backups), Upstash
  Redis usage, Supabase egress.

## Outage watchdog (GitHub Actions, 2026-12-02)

**Where it runs (founder 2026-12-03, Q-OPS-5):** in the separate public repository
[`prathamsahu280/mechdost-uptime`](https://github.com/prathamsahu280/mechdost-uptime) (free Actions minutes; this repo
goes private later). It holds only `.github/workflows/uptime-watchdog.yml` (schedule every 5 minutes) and
`scripts/ops-watchdog.mjs`, a copy of `.github/scripts/ops-watchdog.mjs` here: change it here first, then copy it over.
Its secrets `OPS_WA_TOKEN`, `OPS_WA_PHONE_ID`, `OPS_WA_TO`, `OPS_RESEND_API_KEY`, `OPS_EMAIL_TO` were copied from the
server `.env` on 2026-12-03 without printing them; rotate them there when the server keys change. Logs print counts and
status codes only. First dry run 2026-12-03: all four URLs 200. In this repository the workflow stays manual-only and
`deploy-failure-alert.yml` runs only when the repository variable `OPS_WATCHDOG_ENABLED` is `true`.

If the server is down it cannot warn, so `.github/workflows/uptime-watchdog.yml` runs on GitHub every 5 minutes and opens
`https://mechdost.com/`, `/hi`, `/shop` and `https://api.mechdost.com/health` (+ `WATCH_EXTRA_URLS`), each tried twice
(15 s timeout). After **2 failed rounds in a row** it sends WhatsApp + email straight from the runner
(`.github/scripts/ops-watchdog.mjs`, no dependencies), repeats every 6 hours while down, and sends one "resolved" when all
answer. The failure streak lives in the Actions cache (`uptime-watchdog-<run id>`, restored by prefix: cache entries are
immutable). `.github/workflows/deploy-failure-alert.yml` sends the same alert when a Deploy run on main fails.

- Secrets (repository): `OPS_WA_TOKEN`, `OPS_WA_PHONE_ID`, `OPS_WA_TO`, `OPS_RESEND_API_KEY`, `OPS_EMAIL_TO`
  (`deploy.md` § 3.8). The logs (public) show only status codes and counts, never a number (not even masked).
- Test: Actions → Uptime watchdog → Run workflow (dry run ticked). Locally:
  `node .github/scripts/ops-watchdog.mjs notify --what "Test" --dry-run`.
- Limits: GitHub starts schedules late at busy times (often 5–15 min); in a public repository scheduled workflows stop
  after 60 days without a commit (GitHub emails the owner; re-enable under Actions). The watchdog needs Meta to have
  approved `ops_system_alert` for WhatsApp; email works at once.

## Database outage guards, host watchdog and status report (2026-12-13)

Incident 2026-12-11/12: 30 hours of 504s and no alert (`runbooks/incidents/2026-12-12-db-pool-504.md`). Layers, each able
to speak when the database cannot:

1. **Deep health** `GET /ready` (API): `select 1` through the request pool, 2 s limit, cached 5 s. 200 `{status:"ok",db:"ok"}` or
   503 `{status:"unavailable",db:"timeout"|"error"}`. `/health` is liveness only. Docker's API health check uses `/ready`.
   **The website's Docker health check (2026-12-15) calls `GET /api/health`** (`{status:"ok"}`, renders nothing, calls nothing). It used to fetch `/`, which kept the home page's cache expiring and refetched the product list from the API and the database every minute with nobody on the site (spec 16 "Idle catalogue reads"). It still fails when the Next server cannot answer (process down, port not bound, a broken build whose route cannot load); that a page _renders_ is proved once per release by `release.sh` (it requests `/` from Caddy's network before switching, up to 15 tries) and continuously by the outage watchdog (`/`, `/hi`, `/shop`, HEAD). The database is proved by the API's `/ready`.
2. **Reply deadline (2026-12-14; the self-healing pool was removed the same day):** every connection behind the transaction
   pooler destroys itself when a query gets no byte back in time (API `DATABASE_REPLY_DEADLINE_MS`, default 30 s; worker
   130 s, above the 120 s `statement_timeout`); the pool opens a fresh one. Look for `db_reply_timeout` in
   `docker compose logs api_blue api_green worker`: a few a day is the silent-connection bug being caught; dozens an hour
   means the database or network is sick. Off switch for the API: `DATABASE_REPLY_DEADLINE_MS=0` in `.env` + `./release.sh
<tag>`; full rollback: `./release.sh <previous sha>`. The worker's ops connection is kept warm (`select 1` every 4 min).
   **Auto-heal (founder 2026-12-14):** the host watchdog (below) asks for a restart after 2 failed rounds (~4 min); `run.sh`
   starts `mechdost-nightly-restart.service` (API + web blue/green swap with smoke test and rollback, worker restart). At most
   once per 30 min and twice per incident, then alerts only; the WhatsApp/email says "Restarting … automatically". Off:
   `WATCHDOG_AUTO_HEAL=0` in `/etc/mechdost/watchdog.env`. `release.sh` holds a lock, so a heal, the nightly restart and a
   deploy never swap at the same time. History: `journalctl -u mechdost-watchdog -u mechdost-nightly-restart`.
3. **In-process outage watchdog** (API process, memory only): more than 20 x 504 in 5 min, more than 30 % 5xx of at least
   20 requests, or `/ready` failing on 2 minutes in a row sends WhatsApp + email directly (Meta, Resend), once per incident and
   one "Resolved" message after 2 calm minutes. Log lines `outage_watchdog_notified`. Test the delivery path:
   `pnpm ops:alert:test --dry-run` (then `--send` once).
4. **Host watchdog (primary external check):** `deploy/watchdog` (systemd timer, every 2 minutes, outside the containers, no app
   database) runs `ops-watchdog.mjs check` against `https://mechdost.com/`, `/hi`, `/shop`, `api.../health`, `api.../ready`,
   the catalogue and pincode routes (+ `WATCH_EXTRA_URLS`), alerts after 2 failed rounds in a row, repeats every 6 h, sends one
   "resolved". Install on the server once (the deploy copies the files to `/opt/mechdost/watchdog/`):
   `sudo bash /opt/mechdost/watchdog/install.sh`, fill `/etc/mechdost/watchdog.env` (root-only, 0600; same values as the
   GitHub secrets), then `sudo systemctl start mechdost-watchdog.service` and `journalctl -u mechdost-watchdog -n 20`
   (prints status codes only). Dry run: `sudo -E env $(cat /etc/mechdost/watchdog.env | xargs) node /opt/mechdost/watchdog/ops-watchdog.mjs notify --what Test --dry-run`.
5. **GitHub schedule** (the public `mechdost-uptime` repository) stays as a second layer but GitHub ran it only 1 to 4 times a
   day: add the deep URLs to its `WATCH_EXTRA_URLS` (at least `https://api.mechdost.com/ready`).
6. **Optional external monitor** (founder signs up, free): UptimeRobot or Better Stack, an HTTPS keyword monitor on
   `https://api.mechdost.com/ready` with keyword `"db":"ok"`, 1 to 5 minute interval, alerts to email/WhatsApp. It is the only
   layer that survives the whole server being down; nothing was signed up automatically.

**Status report** (founder 2026-12-13): the worker sends WhatsApp every `ops.status_report_hours` (default 2) hours from 08:00
to 22:00 IST and an email at 22:00 IST to `OPS_ALERT_WHATSAPP_TO` / `OPS_ALERT_EMAIL_TO` (+ the System health lists). Content:
website status (all checks OK with the slowest of the database-backed probes in ms, or which failed; "database not answering"
when the counts cannot be read), and since the last report and today so far: visitors (distinct pseudonymous page-view ids,
staff devices left out), new sign-ups, orders, roadside requests. Numbers only. Switch: Admin, Settings, `ops.status_report_enabled`;
interval `ops.status_report_hours`. Template `ops_status_report` (utility, en + hi, nine variables) must be submitted
(`pnpm wa:templates --submit --yes`) and approved (`--status --save`); until then only the 22:00 email is sent and
`status_report_whatsapp_waiting` is logged. One report per slot (in memory; a restart inside the same hour can repeat one).

## API and worker traces, and memory (2026-12-01)

- The API image no longer runs with `--enable-source-maps`. Its source maps are uploaded to Sentry at image build (project `SENTRY_PROJECT_API`, release = the commit, the same value the runtime reports as `SENTRY_RELEASE`) and removed from the image. Sentry shows TypeScript file and line; `docker compose logs api` shows bundled `dist/server.mjs:LINE` frames. To read a log frame locally: build the API (`pnpm --filter @mechdost/api build`) at the same commit and open `dist/server.mjs.map`, or find the same error in Sentry. If Sentry frames are minified, the Deploy run had no `SENTRY_AUTH_TOKEN` secret or no `SENTRY_PROJECT_API` variable (the build prints "Sentry source-map upload failed" and still deploys).
- Memory check after a deploy: `docker stats --no-stream`; per process `docker exec <api-container> sh -c 'grep -E "VmRSS|RssAnon|RssFile" /proc/1/status'` (RssAnon is the heap plus buffers); the heap cap in force: `docker exec <api-container> printenv NODE_OPTIONS`.

### "Assistant AI spend today" (corrected 2026-12-16)

The percentage is the day's cost from `ai_usage_events` (micro-paise) against `assistant.daily_cost_cap_paise` (default 30,000 paise = ₹300). Until 2026-12-16 the alert converted the cap wrongly and showed 1,000 times too much (103 % for 31 paise). The assistant's own budget check was always right, so it never stopped answering because of this. Test: `apps/api/test/ops-readings-ai-cap.test.ts`.
