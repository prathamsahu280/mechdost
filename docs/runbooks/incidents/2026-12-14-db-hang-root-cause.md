# Incident 2026-12-13 / 14: API and worker "hung" (root cause write-up)

Founder, 2026-12-14: "i want you to debug why the api and worker keeps getting hung".
Related: `2026-12-12-db-pool-504.md` (first incident). Evidence below is read-only (host logs, Supabase logs and
`pg_stat_activity`, nothing changed in production).

## Timeline (UTC, 2026-12-13)

- 18:51 / 19:20 release 80a66a8f/4802eb24 (self-healing pool + deep probes) goes live; API restarts 19:49, worker 19:50.
- 20:12:03 a burst of ~12 public GETs (web pages refreshing) opens 6 new pooler connections. One request,
  `GET /v1/roadside/city`, never gets an answer from the database and ends in a 504 at 20:12:13.
- From 20:12 to 22:24: 1,455 x 504, all GET, all after exactly 10 s, rising from ~108 to ~225 per 15 min. 8,992 other GETs and
  all 4 POSTs in the same window were fine. The probe (`/ready`, 10 s probe) stayed green; `db_pool_recycled` never fired.
- Worker: from 20:51 and every 2-10 min `db_pool_recycled` (shared, `health_ping_timeout`) followed by `live_relay_failed`,
  `refund_dispatch_failed`, `rsa_sweep_failed` (`CONNECTION_DESTROYED`) and others. `ops_apply_failed` (PhaseTimeoutError,
  20 s) every 10 min from the first round after start.
- 22:25 restart of API and worker: everything answers at once.

## What was ruled out

- Not the database or the pooler. `pg_stat_activity` now: 6-7 Supavisor server connections, all idle, no waiting, no open
  transactions; `max_connections` 60. Supavisor logs for 12:00-22:40 contain no error, only 4 "pool checkout took over 1 s"
  warnings (1-2 s). A starved server pool would queue many transactions and log many; the 2 h of never-ending 504s on the same
  keys cannot be a queue (a queue drains). `pg_stat_statements` max: one outlier of 21 s on the catalogue ranking query
  (mean 110 ms); nothing holds transactions for minutes.
- Not a connection budget problem: the API pool is 10 per slot, the worker has 13 across 9 small pools (shared 2, probe 1,
  sweep 2, mail 2, notify 1, WhatsApp 2, delivery 1, ops 1, heartbeat 1) plus one LISTEN on the session URL: about 24-34 clients
  against a transaction pooler that multiplexes them. Still worth a budget table (below), but not the cause.
- Not exhaustion of the API pool: 7,000+ handler runs succeeded during the incident.

## Mechanism (proved by code reading, logs and local reproduction)

Two defects stacked:

1. **A query on a silent connection waits for ever.** postgres.js has no query timeout, `statement_timeout` cannot be set
   behind the transaction pooler (startup parameters are dropped), and its TCP keep-alive only runs on an idle socket. When
   a connection stops answering without a FIN or RST, a query sent on it waits for the kernel retransmission limit
   (`tcp_retries2` = 15, about 15 min on the host) or for ever, and the connection stays busy for the pool. `idle_timeout` and
   `max_lifetime` both wait for the connection to be free, so they never reclaim it. The trigger (what makes a connection go
   silent) is NOT proved, see "Open question".
2. **The public cache turned one hung query into a permanent outage of that URL.** `PublicCache.serve` keeps one in-flight
   run per key ("single flight") and every later request for the key joins it and waits. There was no limit on the run. The
   10 s request timeout answers the caller but does not stop the run, so the entry stayed in `flights` until the process was
   restarted: every request for that key joined the dead run and got a 504. Evidence: failing requests are logged with route
   `/v1/*` (the cache middleware, the handler was never reached: 1,453 of 1,455), and the `GET /v1/site/motion?x=N` test failed
   7/7 because the cache key drops unknown query parameters, so `?x=N` is the same key. The number grew as more keys got
   their own hung query. POSTs and uncached routes were unaffected.

Why the probes stayed green: `select 1` takes any FREE connection; the hung connection is busy, so the probe uses a healthy
one (test `PROBE BLIND SPOT`). The API pool never filled up, so there was no failing probe and no recycle (0 `db_pool_recycled`).

Why the worker's 2 s ping timed out with `max: 2`: the ping queues behind the relay and sweeps on the same two connections;
on a dead connection it hangs; three of them in a minute swapped the whole pool, which destroyed the runs that were working
(`CONNECTION_DESTROYED` x26 each). The self-healing swap was therefore itself a source of failures.

Why `ops_apply_failed` repeats (not just after start): `opsPool` is one connection used every 5 minutes; the failure pattern
(every second round, fine right after a recycle) fits a connection that goes silent while idle for minutes. Same open question.

Why only GETs: only the cache middleware has a flight that outlives its request (point 2).

## Open question: why does a connection go silent?

Candidates, none proved: a middlebox/NAT between the host and the Supabase pooler dropping idle flows (the pooler is
`aws-0-ap-south-1.pooler.supabase.com:6543`; AWS NLB drops idle flows after 350 s; the API idles connections up to 600 s since
the egress change of 2026-12-08, before it was 20 s); Docker NAT on the host (conntrack established timeout is 5 days, ruled
out); Supavisor client handler state lost (no log). Host counters: `TcpExtTCPTimeouts` 86,986 and `TcpExtTCPSynRetrans` 98,672
since boot (30 days) show the path loses packets. Experiments that would settle it: (a) from the host, open one pooler
connection, `select 1` every N minutes for N = 1, 2, 4, 6, 10 and record when the first query hangs (script is read-only);
(b) `ss -tio` inside the container netns for the API's 6543 sockets during an incident (retransmit counters, unacked bytes);
(c) `tcpdump -i any port 6543` for one hung query (do the retransmits get an ACK?). Until then the fix does not depend on the trigger.

## Fix (this change)

1. `packages/db/src/guarded-socket.ts` + `createDb`: a **client-side reply deadline**. Every socket write arms a timer, any
   byte back disarms it; after `deadlineMs` with nothing back the socket is destroyed, postgres.js rejects the waiting query
   (`CONNECTION_CLOSED`), drops the connection and opens a fresh one on the next query. Idle connections are never touched.
   API: 30 s (`DATABASE_REPLY_DEADLINE_MS`, 0 = off, the kill switch). Pooler connections elsewhere (worker): 130 s, above the
   server `statement_timeout` of 120 s, so a slow but alive query is never cut. Logged as `db_reply_timeout`. The TLS upgrade
   (SSLRequest, `tls.connect`, CA verify-full) now happens in the factory so the deadline watches the encrypted socket.
   The socket is destroyed without an error on purpose: with an error postgres.js rejects on 'error' but forgets the
   connection only on 'close', and a query issued in between is written to the dead socket and never answered (reproduced).
2. `PublicCache`: a flight older than `FLIGHT_MAX_MS` (9 s) is abandoned (removed from the map, `flightsAbandoned` counter,
   `public_cache_flight_abandoned` log), waiters stop waiting after 9 s and run the handler themselves.
3. Worker: the health probe has its own one-connection pool and only logs (`db_probe_failed`); it no longer recycles the
   shared pool under running work.

### Pool-settings policy note (`deploy.md` section 8)

Changed: connection creation path for the pooler (own socket and TLS code) and a new silence deadline. Not changed:
`max`, `max_lifetime`, `idle_timeout`, `max_pipeline`, `prepare`, `fetch_types`. Risk: a bug in the TLS upgrade would stop all
database access (mitigation: tests cover TLS with a fake server, CA verify-full and an untrusted certificate; deploy gate
`release.sh` runs real requests against the new slot and rolls back; the new slot's `/ready` must pass); a legitimately silent
query longer than the deadline would be cut (API 30 s is above the 10 s request limit; worker 130 s above the 120 s server
limit; streaming reads send bytes). Soak: watch `db_reply_timeout` and 5xx for 2 h. Rollback: set
`DATABASE_REPLY_DEADLINE_MS=0` for the API (needs a restart of that slot) or redeploy the previous image; the worker needs the image.

## Connection budget (for the record)

API 10/slot (x2 during a deploy), worker 13 across 9 pools + 1 LISTEN, scripts 1-4. Supavisor multiplexes clients onto its
server pool (6-7 observed); keep API max at 10 and do not add worker pools without adding them here.

## How to verify in production after deploy

1. `docker compose logs api_green | grep -c db_reply_timeout` stays small (0-3 per hour is a sign of the old problem, now
   contained; a flood means something else is wrong, check `/ready`).
2. 50 uncached GETs: `for i in $(seq 50); do curl -s -o /dev/null -w '%{http_code} %{time_total}\n' "https://mechdost.com/api/v1/site/motion?x=$i"; done`
   all 200 under 1 s; repeat after 10 min idle.
3. Worker log: no `ops_apply_failed` after the first round, no `CONNECTION_DESTROYED`, no `db_pool_recycled`.
4. Cache stats line `public_cache` shows `flightsAbandoned` (0 normally).

## What would catch it within 2 minutes

An uncached database GET probe in the host watchdog (`deploy/watchdog`): every 2 minutes request a cache-busting URL that
reaches the handler (for example `/v1/geo/pincode/492001?_=<random>` through a path that bypasses the cache, or a signed-in
route) and alert when it is not 200 within 3 s. The existing probes only hit cached or non-database URLs, which is why a
poisoned key was invisible. Add `db_reply_timeout` count > 5 in 5 min to the in-process outage watchdog.

## Update 2026-12-14 afternoon: the actual root cause (pipelining), proven on the server

The "silent connection" above was real but incomplete. A read-only trial in a throwaway container on the production server
showed WHY connections go quiet: postgres.js 3.4.9 with `max_pipeline: 1` still pipelines a second query onto a busy
connection (`execute()` returns `sent.length < max_pipeline` while the running query is not in `sent`), and the Supavisor
transaction pooler sometimes never answers that pipelined query. Bursts of 10 queries on a 2-connection pool:

| setting                                   | burst 1 | burst 2 | burst 3 |
| ----------------------------------------- | ------- | ------- | ------- |
| `max_pipeline: 1` (live since 2026-12-07) | 4/10    | 0/10    | 0/10    |
| `max_pipeline: 0`                         | 10/10   | 10/10   | 10/10   |

Any burst larger than a pool's free connections could jam it, which fits every incident: the worker's 1-2 connection pools
(2026-12-07), the API under load (2026-12-11/12) and the cache flights (2026-12-13/14). Fix: `POOLER_MAX_PIPELINE = 0` in
`packages/db/src/client.ts`, plus the reply deadline as a backstop (with one query per connection it covers every case: a
35 s query was cut at 30.0 s and the pool recovered in 97 ms on the server).
