/**
 * Undo after a bulk removal (review finding B, 2026-12-16): up to 100 products come back, a few requests at a time, and
 * a 429 waits for its Retry-After and tries that product again, so every row returns. What still fails is counted.
 */
import { describe, expect, it } from 'vitest';
import { restoreMany } from '../src/lib/wishlist-restore';

const items = (n: number) => Array.from({ length: n }, (_, i) => ({ slug: `p${String(i)}`, addedAt: 'x' }));

describe('restoreMany', () => {
  it('sends a few at a time, never all at once', async () => {
    let live = 0;
    let peak = 0;
    const failed = await restoreMany(
      items(30),
      async () => {
        live += 1;
        peak = Math.max(peak, live);
        await new Promise((r) => setTimeout(r, 1));
        live -= 1;
        return { code: null };
      },
      { concurrency: 4, wait: () => Promise.resolve() },
    );
    expect(failed).toEqual([]);
    expect(peak).toBeLessThanOrEqual(4);
    expect(peak).toBeGreaterThan(1);
  });

  it('waits out a 429 (Retry-After) and tries that product again, so every row comes back', async () => {
    const waits: number[] = [];
    const sent: string[] = [];
    let limited = 0;
    const failed = await restoreMany(
      items(10),
      (i) => {
        sent.push(i.slug);
        // the first three requests hit the limit once
        if (limited < 3) {
          limited += 1;
          return Promise.resolve({ code: 'RATE_LIMITED', retryAfterSeconds: 7 });
        }
        return Promise.resolve({ code: null });
      },
      {
        concurrency: 2,
        wait: (ms) => {
          waits.push(ms);
          return Promise.resolve();
        },
      },
    );
    expect(failed).toEqual([]);
    expect(waits).toEqual([7000, 7000, 7000]);
    expect(new Set(sent).size).toBe(10);
  });

  it('gives up on one product after a few tries and reports how many failed; other errors are not retried', async () => {
    const failed = await restoreMany(
      items(4),
      (i) =>
        Promise.resolve(
          i.slug === 'p1'
            ? { code: 'RATE_LIMITED', retryAfterSeconds: 1 }
            : i.slug === 'p2'
              ? { code: 'WISHLIST_FULL' }
              : { code: null },
        ),
      { concurrency: 2, wait: () => Promise.resolve(), maxTries: 3 },
    );
    expect(failed.map((f) => f.slug).sort()).toEqual(['p1', 'p2']);
  });

  it('stops asking when the account is no longer the same', async () => {
    let calls = 0;
    const failed = await restoreMany(
      items(8),
      () => {
        calls += 1;
        return Promise.resolve({ code: 'STALE_SESSION' });
      },
      { concurrency: 2, wait: () => Promise.resolve() },
    );
    expect(calls).toBeLessThanOrEqual(2);
    expect(failed).toEqual([]);
  });
});
