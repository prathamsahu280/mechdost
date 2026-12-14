import { describe, expect, it, vi } from 'vitest';
import { createRecycleGuard, createSelfHealingDb, POOLER_MAX_PIPELINE } from '../src/client';

describe('createRecycleGuard', () => {
  it('does not recycle on a single blip or on failures separated by a success', () => {
    const onRecycle = vi.fn();
    const g = createRecycleGuard({ onRecycle });
    g.noteFailure('a');
    g.noteSuccess();
    g.noteFailure('b');
    g.noteFailure('c');
    expect(onRecycle).not.toHaveBeenCalled();
  });

  it('recycles once after 3 failures inside the window, with the reason, then holds off', () => {
    let t = 0;
    const onRecycle = vi.fn();
    const g = createRecycleGuard({ onRecycle, now: () => t });
    g.noteFailure('x');
    t += 10_000;
    g.noteFailure('y');
    t += 10_000;
    expect(g.noteFailure('z')).toBe(true);
    expect(onRecycle).toHaveBeenCalledExactlyOnceWith('z');
    for (let i = 0; i < 3; i++) g.noteFailure('again'); // inside the cooldown
    expect(onRecycle).toHaveBeenCalledTimes(1);
  });

  it('does not count failures older than the window', () => {
    let t = 0;
    const onRecycle = vi.fn();
    const g = createRecycleGuard({ onRecycle, now: () => t });
    g.noteFailure('1');
    t += 40_000;
    g.noteFailure('2');
    t += 40_000;
    g.noteFailure('3');
    expect(onRecycle).not.toHaveBeenCalled();
  });
});

describe('createSelfHealingDb', () => {
  it('swaps in a fresh pool with the same options and keeps the handles stable', async () => {
    const reasons: string[] = [];
    const h = createSelfHealingDb('postgres://u:p@127.0.0.1:6543/db', {
      transactionPooler: true,
      onRecycled: (r) => reasons.push(r),
    });
    const opt = () => (h.sql as unknown as { options: Record<string, unknown> }).options;
    const before = { ...opt() };
    await h.recycle('test');
    const after = opt();
    expect(reasons).toEqual(['test']);
    expect(h.recycles).toBe(1);
    expect(after.prepare).toBe(false);
    expect(after.max_pipeline).toBe(POOLER_MAX_PIPELINE); // 0 since 2026-12-14 (root cause of the hangs)
    expect(after.max_lifetime).toBe(before.max_lifetime);
    expect(after.ssl).toEqual(before.ssl);
    await h.end(0);
  });
});
