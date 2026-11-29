import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: string[] = [];
vi.mock('../src/lib/orders-api', () => ({
  authed: (_locale: string, path: string) => {
    calls.push(path);
    return Promise.resolve({ ok: false, status: 0, code: 'NETWORK' });
  },
}));

describe('early garage request (I7, 2026-11-29)', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('a primed request is taken once by the first load, for the same locale', async () => {
    const { primeGarage, takePrimedGarage } = await import('../src/lib/garage/api');
    primeGarage('en', 1_000);
    primeGarage('en', 2_000); // a second prime within the window starts nothing new
    expect(calls.filter((p) => p === '/me/garage/full')).toHaveLength(1);
    expect(takePrimedGarage('en', 3_000)).not.toBeNull();
    expect(takePrimedGarage('en', 3_000)).toBeNull();
  });

  it('a stale or other-locale request is not used', async () => {
    const { primeGarage, takePrimedGarage } = await import('../src/lib/garage/api');
    primeGarage('en', 10_000);
    expect(takePrimedGarage('hi', 10_500)).toBeNull();
    primeGarage('en', 50_000);
    expect(takePrimedGarage('en', 70_001)).toBeNull();
  });
});
