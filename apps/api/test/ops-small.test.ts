import { describe, expect, it, vi } from 'vitest';
import { createStuckCounter } from '../src/ops/loops';
import * as s from '@mechdost/db/schema';
import { createReadingCollector } from '../src/ops/readings';
import { buildApp } from './helpers';
import { sweepWatch } from '../src/sweep-watch';
import { FailureBackoff } from '../src/backoff';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { INT4_MAX, VersionInt } from '@mechdost/shared/version';
import sharp from 'sharp';
import { Hono } from 'hono';
import { ApiError, handleError } from '../src/errors';
import { type AppEnv } from '../src/types';
import { MAX_WAITING_PHOTOS, photoQueue, processVehiclePhoto } from '../src/photos/image';
import { setLogSink } from '../src/logger';

/**
 * Merged 2026-12-22 (test clean-up): ops-heartbeat-stuck.test.ts, ops-readings-ai-cap.test.ts, sweep-watch.test.ts, backoff.test.ts, version-cap.test.ts, photo-queue.test.ts, errors.test.ts.
 * Each former file is one describe block; no test was removed.
 */
describe('ops-heartbeat-stuck', () => {
  /**
   * Founder 2026-12-07: after a deploy the worker's database connections broke ("CONNECTION_DESTROYED") and nothing
   * ran until a manual restart (WhatsApp messages sat unhandled). Three failed heartbeats in a row (3 minutes) now end
   * the process on purpose so Docker (`restart: unless-stopped`) starts it with fresh connections.
   */
  describe('worker heartbeat stuck counter', () => {
    it('fires once after the limit of failures in a row', () => {
      const onStuck = vi.fn();
      const c = createStuckCounter(3, onStuck);
      c.fail();
      c.fail();
      expect(onStuck).not.toHaveBeenCalled();
      c.fail();
      expect(onStuck).toHaveBeenCalledTimes(1);
      c.fail();
      expect(onStuck).toHaveBeenCalledTimes(1);
    });

    it('a success in between starts the count again', () => {
      const onStuck = vi.fn();
      const c = createStuckCounter(3, onStuck);
      c.fail();
      c.fail();
      c.ok();
      c.fail();
      c.fail();
      expect(onStuck).not.toHaveBeenCalled();
    });
  });
});

describe('ops-readings-ai-cap', () => {
  /**
   * False alarm of 2026-12-16: the alert said 103 % of the day's AI budget when 31 paise of ₹300 were spent. Costs are
   * stored in micro-paise (1 paisa = 1,000,000) and the cap was multiplied by 1,000 only.
   */
  const PAISE = 1_000_000;
  const RUPEE = 100 * PAISE;

  async function reading(...costs: number[]) {
    const { db } = await buildApp();
    for (const costMicroPaise of costs)
      await db.insert(s.aiUsageEvents).values({
        feature: 'assistant',
        model: 'test-model',
        inputTokens: 1,
        cacheWriteTokens: 0,
        cacheReadTokens: 0,
        outputTokens: 1,
        costMicroPaise,
      });
    const collect = createReadingCollector({
      db: db as never,
      diskPath: '.',
      outboxChannels: [],
      sweepInFlightMs: () => 0,
      whatsapp: null,
      tlsHosts: [],
    });
    const rows = await collect(new Date());
    return rows.find((r) => r.code === 'ai_assistant_cap_pct')?.value;
  }

  describe('the "Assistant AI spend today" alert compares like with like', () => {
    // One database per test file, so the day's spend adds up from line to line.
    it('31 paise of the ₹300 budget is about 0 %, not 103 %; ₹150 is 50 %; ₹300 is 100 %', async () => {
      expect(await reading(31 * PAISE)).toBeCloseTo(0.1, 1);
      expect(await reading(150 * RUPEE - 31 * PAISE)).toBe(50);
      expect(await reading(100 * RUPEE, 50 * RUPEE)).toBe(100);
    });
  });
});

describe('sweep-watch', () => {
  // DC-B11 (live retest 2026-11-27): the delivery offer sweep stayed silent while an offer was 5 minutes overdue.
  // The worker could not tell "0 due" from "a run never finished". This watch makes both visible.
  describe('sweepWatch', () => {
    it('reports a heartbeat with the last due count every N runs', () => {
      const logs: [string, Record<string, unknown>][] = [];
      const w = sweepWatch('delivery', {
        heartbeatEvery: 3,
        stuckAfterMs: 120_000,
        log: (m, d) => logs.push([m, d]),
      });
      for (let i = 0; i < 3; i++) {
        expect(w.begin(1_000 * i)).toBe(true);
        w.end(1_000 * i + 5, { due: i });
      }
      expect(logs).toEqual([['sweep_heartbeat', { sweep: 'delivery', runs: 3, lastDue: 2, lastMs: 5 }]]);
    });
    it('skips while a run is in flight and warns once when it is stuck', () => {
      const logs: string[] = [];
      const w = sweepWatch('delivery', {
        heartbeatEvery: 100,
        stuckAfterMs: 120_000,
        log: (m) => logs.push(m),
      });
      expect(w.begin(0)).toBe(true);
      expect(w.begin(30_000)).toBe(false);
      expect(w.begin(150_000)).toBe(false);
      expect(w.begin(180_000)).toBe(false);
      expect(logs).toEqual(['sweep_stuck']);
      w.end(200_000, { due: 0 });
      expect(w.begin(230_000)).toBe(true);
    });
  });
});

describe('backoff', () => {
  /** Worker sweeps back off items that keep failing (quote expiry, review 2026-11-14) instead of retrying each tick. */
  describe('FailureBackoff', () => {
    it('skips a failing item for a doubling delay, capped, and forgets it after a success', () => {
      const b = new FailureBackoff({ baseMs: 60_000, maxMs: 3_600_000 });
      const t0 = 1_000_000;
      expect(b.skipped(t0)).toEqual(new Set());
      expect(b.fail('q1', t0)).toBe(60_000);
      expect(b.skipped(t0 + 59_999)).toEqual(new Set(['q1']));
      expect(b.skipped(t0 + 60_000)).toEqual(new Set());
      expect(b.fail('q1', t0 + 60_000)).toBe(120_000);
      expect(b.fail('q1', t0)).toBe(240_000);
      for (let i = 0; i < 10; i++) b.fail('q1', t0);
      expect(b.fail('q1', t0)).toBe(3_600_000);
      b.succeed('q1');
      expect(b.skipped(t0)).toEqual(new Set());
      expect(b.fail('q1', t0)).toBe(60_000);
    });

    it('keeps a bounded number of entries', () => {
      const b = new FailureBackoff({ baseMs: 1, maxMs: 10, maxEntries: 2 });
      b.fail('a', 0);
      b.fail('b', 0);
      b.fail('c', 0);
      expect(b.size).toBe(2);
    });
  });
});

describe('version-cap', () => {
  const ROOTS = ['src/routes', '../../packages/shared/src'];

  function files(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : [],
    );
  }

  describe('client-sent row versions (audit 2026-12-09, M1)', () => {
    it('accept 1 up to the integer column maximum, refuse the rest', () => {
      expect(VersionInt.safeParse(1).success).toBe(true);
      expect(VersionInt.safeParse(INT4_MAX).success).toBe(true);
      expect(VersionInt.safeParse(INT4_MAX + 1).success).toBe(false);
      expect(VersionInt.safeParse(99_999_999_999).success).toBe(false);
      expect(VersionInt.safeParse(0).success).toBe(false);
    });

    it('no request schema leaves a version unbounded (use VersionInt)', () => {
      const bad: string[] = [];
      for (const root of ROOTS)
        for (const f of files(root)) {
          const lines = readFileSync(f, 'utf8').split(/\r?\n/);
          lines.forEach((l, i) => {
            if (/[vV]ersion\w*(: | = )z\.(coerce\.)?number\(\)\.int\(\)\.min\(1\)(?!\.max)/.test(l))
              bad.push(`${f}:${i + 1}`);
          });
        }
      expect(bad).toEqual([]);
    });
  });
});

describe('photo-queue', () => {
  describe('picture queue cap', () => {
    it('refuses the request past 2 running + MAX_WAITING_PHOTOS waiting with 503 and Retry-After', async () => {
      const jpeg = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#357' } })
        .jpeg()
        .toBuffer();
      const total = 2 + MAX_WAITING_PHOTOS + 3;
      const runs = Array.from({ length: total }, () =>
        processVehiclePhoto(jpeg).then(
          () => 'ok' as const,
          (e: unknown) => e,
        ),
      );
      expect(photoQueue().waiting).toBe(MAX_WAITING_PHOTOS);
      const results = await Promise.all(runs);
      const busy = results.filter((r): r is ApiError => r instanceof ApiError);
      expect(busy).toHaveLength(3);
      for (const b of busy) {
        expect(b.status).toBe(503);
        expect(b.code).toBe('PHOTOS_BUSY');
        expect(b.retryAfterSec).toBe(10);
      }
      expect(results.filter((r) => r === 'ok')).toHaveLength(2 + MAX_WAITING_PHOTOS);
      expect(photoQueue()).toEqual({ running: 0, waiting: 0 });
    }, 60_000);

    it('the error handler sends Retry-After with the 503', async () => {
      const app = new Hono<AppEnv>();
      app.onError(handleError);
      app.get('/x', () => {
        throw new ApiError(503, 'PHOTOS_BUSY', 'busy', undefined, 10);
      });
      const res = await app.request('/x');
      expect(res.status).toBe(503);
      expect(res.headers.get('retry-after')).toBe('10');
    });
  });
});

describe('errors', () => {
  describe('handleError', () => {
    it('answers a statement timeout with 503 QUERY_TIMEOUT', async () => {
      setLogSink(() => undefined);
      const app = new Hono<AppEnv>();
      app.onError(handleError);
      app.get('/slow', () => {
        const pg = Object.assign(new Error('canceling statement due to statement timeout'), {
          code: '57014',
        });
        throw new Error('Failed query', { cause: pg });
      });
      const res = await app.request('/slow');
      expect(res.status).toBe(503);
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe('QUERY_TIMEOUT');
    });

    // Audit 2026-12-09 H6: a missed validation mirror was a 500 for every CHECK, NOT NULL, FK, range, NUL or date error.
    it.each([
      ['23514', 'new row violates check constraint "partner_applications_details_for_others"'],
      ['23502', 'null value in column "details" violates not-null constraint'],
      ['23503', 'insert violates foreign key constraint "orders_user_id_fkey"'],
      ['22003', 'value "99999999999" is out of range for type integer'],
      ['22021', 'invalid byte sequence for encoding "UTF8": 0x00'],
      ['22008', 'date/time field value out of range: "2026-02-31"'],
    ])('answers Postgres %s with 422 INVALID_INPUT and never leaks the constraint', async (code, message) => {
      const logged: unknown[] = [];
      setLogSink((l) => logged.push(l));
      const app = new Hono<AppEnv>();
      app.onError(handleError);
      app.post('/x', () => {
        throw new Error('Failed query', { cause: Object.assign(new Error(message), { code }) });
      });
      const res = await app.request('/x', { method: 'POST' });
      expect(res.status).toBe(422);
      const text = await res.text();
      expect((JSON.parse(text) as { error: { code: string } }).error.code).toBe('INVALID_INPUT');
      expect(text).not.toMatch(/constraint|column|fkey|integer|UTF8|2026-02-31/);
      // Still reported: it means a validation is missing somewhere.
      expect(JSON.stringify(logged)).toContain('unmapped_db_input_error');
    });
  });
});
