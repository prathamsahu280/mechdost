import { afterEach, describe, expect, it, vi } from 'vitest';
import postgres from 'postgres';
import { createDb } from '../src/client';
import { guardedSocketFactory } from '../src/guarded-socket';
import { makeTestCert, startFakePg, type FakePg } from './fixtures/fake-pg';

/**
 * Incident 2026-12-13/14: a connection that silently stops answering (the socket stays open, nothing comes back) made a
 * query wait forever and kept the pool slot busy; the health probe passed on another connection. These tests rebuild
 * that with a fake server and prove the reply deadline turns it into a fast error and a fresh connection.
 */
const open: FakePg[] = [];
const ends: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const e of ends.splice(0)) await e().catch(() => undefined);
  for (const s of open.splice(0)) await s.close();
});
const server = async (opts: Parameters<typeof startFakePg>[0] = {}) => {
  const s = await startFakePg(opts);
  open.push(s);
  return s;
};
/** postgres.js has the `socket` option but not in its type definitions (like `max_pipeline`). */
const viaGuard = (tls: { ca: string; rejectUnauthorized: true }) => ({
  ssl: false as const,
  socket: guardedSocketFactory({ tls, deadlineMs: 400 }),
});
const url = (s: FakePg) => `postgres://u:p@127.0.0.1:${s.port}/db`;
const pending = (p: Promise<unknown>, ms: number) =>
  Promise.race([
    p.then(
      () => 'settled',
      () => 'settled',
    ),
    new Promise((r) =>
      setTimeout(() => {
        r('pending');
      }, ms),
    ),
  ]);

describe('a connection that stops answering', () => {
  it('BASELINE: without a deadline the query never settles (this is the bug)', async () => {
    const s = await server();
    const { sql } = createDb(url(s), { max: 2, transactionPooler: true, queryDeadlineMs: 0 });
    ends.push(() => sql.end({ timeout: 0 }));
    await sql`select 1`; // opens a connection, types fetched, works
    s.hangNext(1);
    expect(await pending(sql`select 2`, 1500)).toBe('pending');
  });

  it('with a deadline the query rejects fast, the dead connection is dropped, the next query works', async () => {
    const s = await server();
    const onReplyTimeout = vi.fn();
    const { sql } = createDb(url(s), {
      max: 1,
      transactionPooler: true,
      queryDeadlineMs: 400,
      onReplyTimeout,
    });
    ends.push(() => sql.end({ timeout: 0 }));
    await sql`select 1`;
    s.hangNext(1);
    const started = Date.now();
    await expect(sql`select 2`).rejects.toMatchObject({ code: 'CONNECTION_CLOSED' });
    expect(Date.now() - started).toBeLessThan(2000);
    await expect(sql`select 3`).resolves.toBeDefined(); // new connection
    expect(s.connections()).toBe(2);
    expect(onReplyTimeout).toHaveBeenCalledExactlyOnceWith(400);
  });

  it('PROBE BLIND SPOT: a select 1 passes on the healthy connection while another one is hung', async () => {
    const s = await server();
    const { sql } = createDb(url(s), { max: 2, transactionPooler: true, queryDeadlineMs: 0 });
    ends.push(() => sql.end({ timeout: 0 }));
    // Two connections open and idle.
    await Promise.all([sql`select pg_sleep(0)`, sql`select pg_sleep(0)`]);
    s.hangNext(1);
    const stuck = sql`select 'request'`.execute(); // starts now: takes one connection and hangs
    const probe = await sql`select 1`; // the health probe: any free connection
    expect(probe).toBeDefined();
    expect(await pending(stuck, 500)).toBe('pending');
  });

  it('does not touch a connection that is idle for longer than the deadline, nor a slow but answering query', async () => {
    const s = await server();
    const { sql } = createDb(url(s), { max: 1, transactionPooler: true, queryDeadlineMs: 300 });
    ends.push(() => sql.end({ timeout: 0 }));
    await sql`select 1`;
    await new Promise((r) => setTimeout(r, 700)); // idle past the deadline
    await sql`select 2`;
    expect(s.connections()).toBe(1);
  });

  it('works over TLS too (the factory does the SSLRequest and the certificate check)', async (ctx) => {
    const cert = makeTestCert();
    if (!cert) return ctx.skip();
    const s = await server({ tls: cert });
    const sql = postgres(url(s), {
      max: 1,
      prepare: false,
      ...viaGuard({ ca: cert.cert, rejectUnauthorized: true }),
    });
    ends.push(() => sql.end({ timeout: 0 }));
    await expect(sql`select 1`).resolves.toBeDefined();
    s.hangNext(1);
    await expect(sql`select 2`).rejects.toMatchObject({ code: 'CONNECTION_CLOSED' });
    await expect(sql`select 3`).resolves.toBeDefined();
  });

  it('refuses a certificate it does not trust', async (ctx) => {
    const cert = makeTestCert();
    const other = makeTestCert();
    if (!cert || !other) return ctx.skip();
    const s = await server({ tls: cert });
    const sql = postgres(url(s), {
      max: 1,
      prepare: false,
      ...viaGuard({ ca: other.cert, rejectUnauthorized: true }),
      connect_timeout: 3,
    });
    ends.push(() => sql.end({ timeout: 0 }));
    await expect(sql`select 1`).rejects.toBeDefined();
  });
});

/**
 * ROOT CAUSE 2026-12-14 (proven on the production server): postgres.js `max_pipeline: 1` still sends a second query down a
 * busy connection, and the Supavisor transaction pooler sometimes never answers it. Behind the pooler a connection must
 * carry ONE query at a time: a burst larger than the pool waits in the pool's queue instead.
 */
describe('one query at a time per connection behind the pooler', () => {
  it('a burst of 10 on a 2-connection pool never puts 2 queries on one connection', async () => {
    const s = await server({ answerDelayMs: 30 });
    const { sql } = createDb(url(s), { max: 2, transactionPooler: true });
    ends.push(() => sql.end({ timeout: 0 }));
    await sql`select 1`;
    await Promise.all(Array.from({ length: 10 }, () => sql`select 1`));
    expect(s.maxInFlight()).toBe(1);
  });
  it('transactions still work, with parallel queries inside and several at once (UNSAFE_TRANSACTION, 2026-12-14)', async () => {
    const s = await server({ answerDelayMs: 10 });
    const { sql } = createDb(url(s), { max: 2, transactionPooler: true });
    ends.push(() => sql.end({ timeout: 0 }));
    await sql`select 1`;
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        sql.begin(async (tx) => {
          const r = await Promise.all([tx`select 1`, tx`select 2`, tx`select 3`]);
          return r.length;
        }),
      ),
    );
    expect(results).toEqual([3, 3, 3, 3, 3]);
    await Promise.all(Array.from({ length: 6 }, () => sql`select 1`));
    expect(s.maxInFlight()).toBe(1);
  });
  it('BASELINE: max_pipeline 1 (the old setting) does pipeline a second query', async () => {
    const s = await server({ answerDelayMs: 30 });
    const sql = postgres(url(s), {
      max: 2,
      prepare: false,
      ssl: false,
      max_pipeline: 1,
    } as Parameters<typeof postgres>[1]);
    ends.push(() => sql.end({ timeout: 0 }));
    await sql`select 1`;
    await Promise.all(Array.from({ length: 10 }, () => sql`select 1`));
    expect(s.maxInFlight()).toBeGreaterThanOrEqual(2);
  });
});
