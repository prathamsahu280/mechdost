import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchPriceHistory } from '../src/lib/catalogue/price-history-source';

const body = { today: '2026-12-16', todayLowPaise: null, days: [{ day: '2026-12-16', pricePaise: 90000 }] };

describe('fetchPriceHistory (server): a slow or failed history never breaks the page', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  const answer = (status: number, json: unknown = body) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify(json), { status }))),
    );

  it('an answer is data', async () => {
    answer(200);
    expect(await fetchPriceHistory('exide-xltz4a', 'EXI-1')).toEqual({ kind: 'ok', data: body });
  });
  it('a 404 is "nothing to show", not a failure', async () => {
    answer(404, {});
    expect(await fetchPriceHistory('exide-xltz4a', 'EXI-1')).toEqual({ kind: 'ok', data: null });
  });
  it('a 500, a malformed body and a network error are failures (the browser asks again later)', async () => {
    answer(500, {});
    expect(await fetchPriceHistory('exide-xltz4a', 'EXI-1')).toEqual({ kind: 'failed' });
    answer(200, { nope: true });
    expect(await fetchPriceHistory('exide-xltz4a', 'EXI-1')).toEqual({ kind: 'failed' });
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('down'))),
    );
    expect(await fetchPriceHistory('exide-xltz4a', 'EXI-1')).toEqual({ kind: 'failed' });
  });
  it('asks with a short timeout', async () => {
    const spy = vi.fn(() => Promise.resolve(new Response(JSON.stringify(body))));
    vi.stubGlobal('fetch', spy);
    await fetchPriceHistory('exide-xltz4a', 'EXI-1');
    const init = (spy.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
});
