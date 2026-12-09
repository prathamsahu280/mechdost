import { describe, expect, it } from 'vitest';
import { buildApp } from './helpers';

/** Postgres text cannot hold a NUL (error 22021): refuse it once, at the edge, not as a 500 per field (audit M2). */
describe('NUL bytes in requests', () => {
  it('a JSON body with a NUL character is a 422 INVALID_INPUT before any handler runs', async () => {
    const ctx = await buildApp();
    const res = await ctx.app.request('/v1/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ note: 'abc\u0000def' }),
    });
    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('INVALID_INPUT');
  });

  it('a query string with %00 is refused the same way', async () => {
    const ctx = await buildApp();
    const res = await ctx.app.request('/v1/products?q=a%00b');
    expect(res.status).toBe(422);
  });

  it('ordinary requests are untouched', async () => {
    const ctx = await buildApp();
    const res = await ctx.app.request('/v1/products?q=oil');
    expect(res.status).not.toBe(422);
  });

  it('never reads a body on a route that skips the global limit (no unbounded buffering)', async () => {
    const { Hono } = await import('hono');
    const { rejectNulBytes } = await import('../src/middleware/security');
    let read = false;
    const app = new Hono();
    app.use('*', rejectNulBytes);
    app.post('/v1/shop/csv/:id/apply', (c) => c.json({ ok: true }));
    const req = new Request('http://x/v1/shop/csv/abc/apply', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"a":"\u0000"}',
    });
    const spy = req.text.bind(req);
    Object.defineProperty(req, 'text', {
      value: () => {
        read = true;
        return spy();
      },
    });
    const res = await app.fetch(req);
    expect(res.status).toBe(200);
    expect(read).toBe(false);
  });

  it('an oversized JSON body on a normal route is stopped by the body limit (413), not buffered', async () => {
    const ctx = await buildApp();
    const res = await ctx.app.request('/v1/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pad: 'x'.repeat(1_100_000) }),
    });
    expect(res.status).toBe(413);
  });
});
