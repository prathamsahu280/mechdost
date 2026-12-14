import { readFileSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { guardedSocketFactory } from './guarded-socket';
import * as schema from './schema';

export type Schema = typeof schema;

export type TlsOption = false | 'require' | { ca: string; rejectUnauthorized: true };

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * Encryption in transit (decision 2026-11-01 "Encryption"). Every connection to a non-local database uses TLS;
 * with `DATABASE_CA_CERT` (path to Supabase's CA certificate, Dashboard → Database → SSL) the server certificate
 * is verified too (verify-full), which also stops man-in-the-middle attacks. Only a database on this machine
 * (tests, Supabase local) may connect without TLS.
 */
export function tlsFor(url: string, env: Record<string, string | undefined> = process.env): TlsOption {
  const host = new URL(url).hostname;
  if (LOCAL_HOSTS.has(host)) return false;
  const caPath = env.DATABASE_CA_CERT?.trim();
  if (caPath) return { ca: readFileSync(caPath, 'utf8'), rejectUnauthorized: true };
  // Fail closed in production: encryption without certificate verification is open to man-in-the-middle, so
  // the server refuses to start rather than downgrade. Dev may use 'require' until the CA is installed (Q23).
  if (env.NODE_ENV === 'production') {
    throw new Error('DATABASE_CA_CERT is required in production (verify-full TLS to the database)');
  }
  return 'require';
}

/**
 * Production/dev client. Use the Supabase *transaction* pooler (port 6543) for the API at runtime
 * (prepare: false is required there) and the *session* pooler (5432) for migrations.
 */
/**
 * TRULY one query at a time per connection behind the transaction pooler: `max_pipeline: 0` (ROOT CAUSE of the 2026-12-07,
 * 2026-12-11/12 and 2026-12-13/14 hangs, proven on the production server 2026-12-14). In postgres.js 3.4.9
 * `max_pipeline: 1` still sends a SECOND query down a busy connection (`execute` returns `sent.length < max_pipeline`
 * with the first query not counted in `sent`), and the Supavisor transaction pooler sometimes never answers that
 * pipelined query: on the server, bursts of 10 queries on a 2-connection pool hung 4/10, then 10/10, 10/10 with
 * `max_pipeline: 1`, and passed 10/10 every time with 0. With 0 a busy connection never takes another query; extra
 * queries wait in the pool's queue until a connection is free. `max_pipeline` is missing from postgres.js' types.
 * Needs the postgres.js patch in `patches/postgres@3.4.9.patch`: upstream only runs `sql.begin`'s connection reservation
 * when pipelining is allowed, so with 0 every transaction failed with UNSAFE_TRANSACTION (server trial 2026-12-14).
 * Re-check that patch before any postgres.js upgrade (3.4.11 still has the same code).
 */
export const POOLER_MAX_PIPELINE = 0;
function pipelineOption(transactionPooler: boolean): Record<string, number> {
  return { max_pipeline: transactionPooler ? POOLER_MAX_PIPELINE : 100 };
}

/** A pooled connection closes after this many idle seconds (egress 2026-12-08: was 20 s). */
export const POOL_IDLE_SECONDS = 600;
/**
 * A pooled connection is replaced after this long. INCIDENT 2026-12-11..12: a 6 h lifetime (2026-12-10, egress) kept
 * connections that the Supabase transaction pooler had silently dropped inside the pool for hours, every query on them
 * hung and the API answered 504 for ~30 h (docs/runbooks/incidents/2026-12-12-db-pool-504.md). Back to 1 h. Raising
 * it again needs the written risk note, soak and rollback of the pool-settings policy (docs/runbooks/deploy.md § 8).
 * postgres.js adds its own jitter to this.
 */
export const POOL_MAX_LIFETIME_SECONDS = 60 * 60;
/** `keepPoolWarm`'s default ping interval: inside the idle timeout, so warm connections are never closed. */
export const KEEP_WARM_EVERY_MS = 240_000;

/**
 * Client-side reply deadline for connections behind the transaction pooler (incident 2026-12-13/14, guarded-socket.ts,
 * docs/runbooks/incidents/2026-12-14-db-hang-root-cause.md): a connection whose server stops answering a query is
 * destroyed after this long instead of hanging the query for ~15 minutes or for ever; the pool opens a fresh one. An idle
 * connection is never touched. Above the server-side `statement_timeout` (120 s), so a slow but alive query is never cut;
 * the API passes a shorter one (`DATABASE_REPLY_DEADLINE_MS`, its requests end at 10 s anyway). 0 turns it off.
 */
export const DEFAULT_REPLY_DEADLINE_MS = 130_000;

let replyTimeoutListener: ((deadlineMs: number) => void) | undefined;
/** One place for the process to log every reply-deadline hit, whichever pool it came from (call once at start-up). */
export function onDbReplyTimeout(listener: (deadlineMs: number) => void): void {
  replyTimeoutListener = listener;
}

export function createDb(
  url: string,
  opts: {
    max?: number;
    transactionPooler?: boolean;
    /** Reply deadline in ms; default DEFAULT_REPLY_DEADLINE_MS behind the transaction pooler, off otherwise. */
    queryDeadlineMs?: number;
    /** The reply deadline destroyed a silent connection (log it); defaults to the `onDbReplyTimeout` listener. */
    onReplyTimeout?: (deadlineMs: number) => void;
  } = {},
) {
  const tls = tlsFor(url);
  const deadlineMs = opts.queryDeadlineMs ?? (opts.transactionPooler ? DEFAULT_REPLY_DEADLINE_MS : 0);
  const sql = postgres(url, {
    max: opts.max ?? 10,
    prepare: opts.transactionPooler ? false : true,
    ...pipelineOption(opts.transactionPooler === true),
    // Egress (2026-12-08: the free 5 GB was used up): postgres.js reads the pg_type catalogue (~620 rows) on every NEW
    // connection, and a 20 s idle timeout reopened connections ~3,000 times a day (72M of the 79M rows the database ever
    // returned). Connections now stay open for minutes. `fetch_types` must stay on: without it arrays come back as text.
    idle_timeout: POOL_IDLE_SECONDS,
    max_lifetime: POOL_MAX_LIFETIME_SECONDS,
    connect_timeout: 10,
    // With the deadline the TLS upgrade happens in the socket factory (postgres.js would wrap the socket in a TLS socket
    // the guard cannot watch); same certificate checks as `tlsFor`.
    ...(deadlineMs > 0
      ? {
          ssl: false,
          socket: guardedSocketFactory({
            tls,
            deadlineMs,
            connectTimeoutMs: 10_000,
            onTimeout: (ms) => {
              (opts.onReplyTimeout ?? replyTimeoutListener)?.(ms);
            },
          }),
        }
      : { ssl: tls }),
    connection: { application_name: 'mechdost-api', TimeZone: 'UTC' },
  });
  const db = drizzle(sql, { schema, casing: 'snake_case' });
  return { db, sql };
}

export type Db = ReturnType<typeof createDb>['db'];

/**
 * A single session-mode connection that LISTENs on a channel (the live relay's wake-up, migration 0014).
 * Needs a direct or session-pooler URL (port 5432); the transaction pooler cannot hold LISTEN.
 */
export function createListener(
  url: string,
  channel: string,
  onNotify: () => void,
  /** More channels on the same connection (no extra connection): `wa_inbound` wakes the WhatsApp bridge (2026-12-07). */
  more: Record<string, () => void> = {},
) {
  const sql = postgres(url, {
    max: 1,
    ssl: tlsFor(url),
    connection: { application_name: 'mechdost-worker-listen' },
  });
  const ready = Promise.all([
    sql.listen(channel, () => {
      onNotify();
    }),
    ...Object.entries(more).map(([name, fn]) =>
      sql.listen(name, () => {
        fn();
      }),
    ),
  ]);
  return {
    ready,
    end: () => sql.end({ timeout: 5 }),
  };
}

/**
 * Keeps `connections` pooled connections open (spec 16, budget incident 2026-11-22). The pool closes a connection
 * after `POOL_IDLE_SECONDS` idle, so a quiet API paid a new TLS + SCRAM handshake to the database (~0.5 s measured)
 * on the first request after every pause — the "cold" request. A cheap ping inside that window keeps them open:
 * every 4 minutes since the idle timeout became 600 s (egress 2026-12-08; it was every 15 s against a 20 s timeout).
 * Pings never throw; call the returned function to stop.
 */
export function keepPoolWarm(
  ping: () => Promise<unknown>,
  opts: { connections?: number; everyMs?: number } = {},
): () => void {
  const connections = Math.max(1, opts.connections ?? 2);
  const everyMs = opts.everyMs ?? KEEP_WARM_EVERY_MS;
  const round = () => {
    for (let i = 0; i < connections; i++) void ping().catch(() => undefined);
  };
  round();
  const timer = setInterval(round, everyMs);
  timer.unref();
  return () => {
    clearInterval(timer);
  };
}

/**
 * Decides when the pool is dead (incident 2026-12-11..12): `limit` failures (a probe or a request that timed out)
 * within `windowMs` call `onRecycle` once; a success clears the count, and a single blip never recycles. After a
 * recycle it holds `cooldownMs` so a still-down database is not churned every second.
 */
export function createRecycleGuard(opts: {
  onRecycle: (reason: string) => void;
  limit?: number;
  windowMs?: number;
  cooldownMs?: number;
  now?: () => number;
}) {
  const limit = opts.limit ?? 3;
  const windowMs = opts.windowMs ?? 60_000;
  const cooldownMs = opts.cooldownMs ?? 30_000;
  const now = opts.now ?? Date.now;
  let failures: number[] = [];
  let lastRecycle = Number.NEGATIVE_INFINITY;
  return {
    noteFailure(reason: string): boolean {
      const t = now();
      failures = [...failures.filter((f) => t - f < windowMs), t];
      if (failures.length < limit || t - lastRecycle < cooldownMs) return false;
      failures = [];
      lastRecycle = t;
      opts.onRecycle(reason);
      return true;
    },
    noteSuccess() {
      failures = [];
    },
  };
}

/**
 * `createDb` whose pool can be swapped for a fresh one with the same options (`recycle`). `db` and `sql` are stable
 * handles that always talk to the CURRENT pool, so long-lived parts built once (the live relay, repositories) survive a
 * swap. The old pool is ended with a short timeout and never blocks the swap. `noteFailure` / `noteSuccess` feed the
 * guard: three failures in a minute recycle (`onRecycled(reason)` is called, log it as `db_pool_recycled`).
 *
 * statement_timeout is deliberately NOT set: behind the Supabase transaction pooler (Supavisor) startup parameters other
 * than search_path are dropped and session SETs do not persist (reports: supabase/supavisor#1272), so it would be a false
 * safety. Hung statements are bounded client-side (probe deadline, request timeout, `withStatementTimeout`'s SET LOCAL).
 */
export function createSelfHealingDb(
  url: string,
  opts: { max?: number; transactionPooler?: boolean; onRecycled?: (reason: string) => void } = {},
) {
  const { onRecycled, ...poolOpts } = opts;
  let current = createDb(url, poolOpts);
  let recycles = 0;
  const bind = <T extends object>(pick: () => T): T =>
    new Proxy((() => undefined) as unknown as T, {
      apply: (_t, _this, args: unknown[]) =>
        Reflect.apply(pick() as unknown as (...a: unknown[]) => unknown, undefined, args),
      get: (_t, prop) => {
        const target = pick();
        const v = Reflect.get(target, prop) as unknown;
        return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
      },
    });
  const db = bind(() => current.db);
  const sql = bind(() => current.sql);
  function recycle(reason: string): Promise<void> {
    const old = current;
    current = createDb(url, poolOpts);
    recycles += 1;
    onRecycled?.(reason);
    return old.sql.end({ timeout: 2 }).catch(() => undefined);
  }
  const guard = createRecycleGuard({
    onRecycle: (reason) => {
      void recycle(reason);
    },
  });
  return {
    db,
    sql,
    recycle,
    noteFailure: (reason: string) => guard.noteFailure(reason),
    noteSuccess: () => {
      guard.noteSuccess();
    },
    get recycles() {
      return recycles;
    },
    end: (timeout = 5) => current.sql.end({ timeout }),
  };
}
