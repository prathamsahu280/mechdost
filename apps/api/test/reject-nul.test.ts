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
});
