import { describe, expect, it } from 'vitest';
import type { MyCard } from '@mechdost/shared/ustaad/dto/verification';
import { CELEBRATED_KEY, markCelebrated, momentsFor, readCelebrated } from '../src/lib/ustaad/celebrations';

function memStorage(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      m.set(k, v);
    },
  };
}

const now = new Date('2026-11-30T10:00:00Z');
const card = {
  current: 'pakka',
  levelSince: '2026-11-29T08:00:00Z',
  badges: [
    { code: 'first_post', held: true, awardedAt: '2026-11-28T08:00:00Z' },
    { code: 'battery_expert', held: false, awardedAt: null },
  ],
} as unknown as MyCard;

describe('celebration moments on Me (founder 2026-11-30)', () => {
  it('plays the level up, then the new medal, once per device', () => {
    const store = memStorage();
    const first = momentsFor(card, readCelebrated(store), now);
    expect(first).toEqual([
      { kind: 'level', level: 'pakka' },
      { kind: 'badge', code: 'first_post' },
    ]);
    for (const c of first) markCelebrated(store, c);
    expect(momentsFor(card, readCelebrated(store), now)).toEqual([]);
  });

  it('survives broken or blocked storage without throwing', () => {
    expect(readCelebrated(memStorage({ [CELEBRATED_KEY]: '{not json' })).size).toBe(0);
    const blocked = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      },
    };
    expect(readCelebrated(blocked).size).toBe(0);
    expect(() => {
      markCelebrated(blocked, { kind: 'badge', code: 'x' });
    }).not.toThrow();
    expect(readCelebrated(null).size).toBe(0);
  });
});
