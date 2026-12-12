import { readFileSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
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
 * One query at a time per connection behind the transaction pooler (live 2026-12-07): a query that fails while another
 * is pipelined on the same postgres.js connection can leave it waiting forever, so every later query on it hangs (the
 * worker jam after the WhatsApp deploy). `max_pipeline` is a postgres.js option missing from its type definitions.
 */
function pipelineOption(transactionPooler: boolean): Record<string, number> {
  return { max_pipeline: transactionPooler ? 1 : 100 };
}

/** A pooled connection closes after this many idle seconds (egress 2026-12-08: was 20 s). */
export const POOL_IDLE_SECONDS = 600;
/**
 * A pooled connection is replaced after this long. Back to 1 h (2026-12-13): the 6 h lifetime tried on 2026-12-10 for
 * egress left connections the pooler had silently dropped in the pool, so every database read hung until the 10 s
 * request timeout (live outage 2026-12-11/12, 504 on every route that reads the database). postgres.js adds jitter.
 */
export const POOL_MAX_LIFETIME_SECONDS = 60 * 60;
/** `keepPoolWarm`'s default ping interval: inside the idle timeout, so warm connections are never closed. */
export const KEEP_WARM_EVERY_MS = 240_000;

export function createDb(url: string, opts: { max?: number; transactionPooler?: boolean } = {}) {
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
    ssl: tlsFor(url),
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
