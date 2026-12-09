/**
 * Error mapping (spec 13): a statement timeout (Postgres 57014, e.g. an analytics report over its 10 s budget) is a
 * clear, retryable 503 `QUERY_TIMEOUT`, not a 500.
 */
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { handleError } from '../src/errors';
import { setLogSink } from '../src/logger';
import type { AppEnv } from '../src/types';

describe('handleError', () => {
  it('answers a statement timeout with 503 QUERY_TIMEOUT', async () => {
    setLogSink(() => undefined);
    const app = new Hono<AppEnv>();
    app.onError(handleError);
    app.get('/slow', () => {
      const pg = Object.assign(new Error('canceling statement due to statement timeout'), { code: '57014' });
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
