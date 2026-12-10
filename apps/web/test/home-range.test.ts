import { describe, expect, it } from 'vitest';
import type { CardView } from '../src/lib/catalogue/view';
import { homeRangeSeed, pickHomeRange } from '../src/lib/catalogue/home-range';

const card = (slug: string, brand: string, photo: boolean, price: number | null = 100): CardView =>
  ({
    slug,
    brand,
    price: price === null ? null : { pricePaise: price, mrpPaise: null },
    photo: photo ? { path: slug, alt: slug, width: 400, height: 400, lqip: null } : null,
  }) as unknown as CardView;

describe('pickHomeRange ("Browse our product range" in API mode)', () => {
  it('shows only products with a photo, one per brand first, newest first', () => {
    const items = [
      card('a1', 'Kelvinn', true),
      card('a2', 'Kelvinn', true),
      card('n1', 'Gulf', false),
      card('b1', 'Gulf', true),
      card('c1', 'Exide', true),
      card('a3', 'Kelvinn', true),
      card('d1', 'Castrol', true),
    ];
    expect(pickHomeRange(items, 4).map((c) => c.slug)).toEqual(['a1', 'b1', 'c1', 'd1']);
  });

  it('fills up with more of the same brand when there are fewer brands than places', () => {
    const items = [card('a1', 'Kelvinn', true), card('a2', 'Kelvinn', true), card('b1', 'Gulf', true)];
    expect(pickHomeRange(items, 4).map((c) => c.slug)).toEqual(['a1', 'b1', 'a2']);
  });

  it('is empty when no product has a photo', () => {
    expect(pickHomeRange([card('x', 'Gulf', false)], 4)).toEqual([]);
  });

  it('never takes a product without a buyable price', () => {
    const items = [card('np', 'Gulf', true, null), card('ok', 'Exide', true)];
    expect(pickHomeRange(items, 4).map((c) => c.slug)).toEqual(['ok']);
  });

  const pool = Array.from({ length: 40 }, (_, i) => card(`p${String(i)}`, `B${String(i % 8)}`, true));

  it('gives the same pick for the same seed and a different one for another window', () => {
    const a = pickHomeRange(pool, 4, 7).map((c) => c.slug);
    expect(pickHomeRange(pool, 4, 7).map((c) => c.slug)).toEqual(a);
    const others = [8, 9, 10, 11].map((s) =>
      pickHomeRange(pool, 4, s)
        .map((c) => c.slug)
        .join(),
    );
    expect(others.some((o) => o !== a.join())).toBe(true);
  });

  it('keeps brand diversity when rotating', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const brands = pickHomeRange(pool, 4, seed).map((c) => c.brand);
      expect(new Set(brands).size).toBe(4);
    }
  });

  it('shows what there is when fewer than four qualify', () => {
    expect(pickHomeRange(pool.slice(0, 2), 4, 3)).toHaveLength(2);
  });

  it('seed changes once per 60 s window', () => {
    expect(homeRangeSeed(0)).toBe(homeRangeSeed(59_999));
    expect(homeRangeSeed(60_000)).not.toBe(homeRangeSeed(59_999));
  });
});
