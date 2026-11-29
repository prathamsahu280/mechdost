/**
 * The "usual range" rules (research how-to 5.2): n >= 10 lines from >= 3 workshops, no workshop over 40 % of the
 * sample, log scale with Tukey 3 x IQR outer fences, p25 to p75 rounded, nothing at all under the minimum.
 */
import { describe, expect, it } from 'vitest';
import {
  fairPriceRange,
  FAIR_MIN_SAMPLE,
  percentile,
  roundPaise,
  type FairPriceRow,
} from '../src/repo/fair-price';

const rows = (prices: number[], workshops: string[]): FairPriceRow[] =>
  prices.map((unitPaise, i) => ({ unitPaise, workshopId: workshops[i % workshops.length] ?? 'w' }));

describe('percentile', () => {
  it('interpolates between ranks like percentile_cont', () => {
    expect(percentile([10, 20, 30, 40], 0.25)).toBeCloseTo(17.5);
    expect(percentile([10, 20, 30, 40], 0.5)).toBe(25);
    expect(percentile([5], 0.9)).toBe(5);
    expect(percentile([], 0.5)).toBeNaN();
  });
});

describe('roundPaise', () => {
  it('rounds to INR 10 from INR 100 up and to INR 1 below', () => {
    expect(roundPaise(123_456)).toBe(123_000);
    expect(roundPaise(8_049)).toBe(8_000);
    expect(roundPaise(40)).toBe(100);
  });
});

describe('fairPriceRange', () => {
  const ten = rows(
    [70_000, 72_000, 75_000, 78_000, 80_000, 82_000, 85_000, 88_000, 90_000, 95_000],
    ['a', 'b', 'c', 'd'],
  );

  it('gives p25 to p75 and the median for a healthy sample', () => {
    const r = fairPriceRange(ten);
    expect(r).not.toBeNull();
    expect(r).toMatchObject({ sample: 10, workshops: 4, outliers: 0 });
    expect(r?.lowPaise).toBeLessThanOrEqual(r?.medianPaise ?? 0);
    expect(r?.medianPaise).toBeLessThanOrEqual(r?.highPaise ?? 0);
    expect(r?.lowPaise).toBe(76_000); // p25 = 75,750 -> INR 760
    expect(r?.highPaise).toBe(87_000); // p75 = 87,250 -> INR 870
  });

  it('shows nothing under the minimum (9 lines is not a range)', () => {
    expect(fairPriceRange(ten.slice(0, 9))).toBeNull();
  });

  it('the admin number can raise the minimum but never lower it under 10', () => {
    expect(fairPriceRange(ten, 3)).not.toBeNull(); // asked for 3, the floor is still 10 (and 10 is enough)
    expect(fairPriceRange(ten.slice(0, 9), 3)).toBeNull();
    expect(fairPriceRange(ten, 12)).toBeNull();
    expect(FAIR_MIN_SAMPLE).toBe(10);
  });

  it('needs at least 3 different workshops', () => {
    expect(
      fairPriceRange(
        rows(
          ten.map((r) => r.unitPaise),
          ['a', 'b'],
        ),
      ),
    ).toBeNull();
    expect(
      fairPriceRange(
        rows(
          ten.map((r) => r.unitPaise),
          ['a', 'b', 'c'],
        ),
      ),
    ).not.toBeNull();
  });

  it('no workshop may be more than 40 % of the sample: its extra rows are dropped, newest kept', () => {
    // One chatty workshop quoted 10 of 20 lines (50 %): it is cut to 40 % of what remains.
    const chatty: FairPriceRow[] = [
      ...Array.from({ length: 10 }, (_, i) => ({ unitPaise: 50_000 + i * 100, workshopId: 'big' })),
      ...rows(
        [80_000, 82_000, 84_000, 86_000, 88_000, 90_000, 92_000, 94_000, 96_000, 98_000],
        ['b', 'c', 'd', 'e'],
      ),
    ];
    const r = fairPriceRange(chatty);
    expect(r).not.toBeNull();
    // 20 -> 16 lines: the cap settles at floor(0.4 x 16) = 6 rows for 'big' (37.5 %), newest first
    expect(r?.sample).toBe(16);
    // the chatty workshop alone can no longer set the market: the median is well above its own 50,xxx prices
    expect(r?.medianPaise).toBeGreaterThan(70_000);
  });

  it('falls back to nothing when capping the chatty workshop leaves fewer than 10 lines', () => {
    const chatty: FairPriceRow[] = [
      ...Array.from({ length: 12 }, () => ({ unitPaise: 50_000, workshopId: 'big' })),
      ...rows([80_000, 82_000], ['b', 'c']),
    ];
    expect(fairPriceRange(chatty)).toBeNull();
  });

  it('drops a line beyond the outer Tukey fence on the log scale and counts it', () => {
    const withTypo = [...ten, { unitPaise: 8_000_000, workshopId: 'e' }]; // a mistyped extra zero
    const r = fairPriceRange(withTypo);
    expect(r).toMatchObject({ outliers: 1, sample: 10 });
    expect(r?.highPaise).toBeLessThan(100_000);
  });

  it('keeps a spread that is merely wide (inside 3 x IQR); only extremes go', () => {
    const wide = rows(
      [30_000, 45_000, 60_000, 75_000, 90_000, 120_000, 150_000, 200_000, 260_000, 300_000],
      ['a', 'b', 'c', 'd'],
    );
    expect(fairPriceRange(wide)).toMatchObject({ outliers: 0, sample: 10 });
  });

  it('ignores zero, negative and fractional prices (integer paise only)', () => {
    const dirty = [...ten.slice(0, 9), { unitPaise: 0, workshopId: 'x' }, { unitPaise: -5, workshopId: 'y' }];
    expect(fairPriceRange(dirty)).toBeNull(); // 9 valid lines
  });

  it('equal prices do not drop themselves (IQR 0)', () => {
    const same = rows(
      Array.from({ length: 12 }, () => 60_000),
      ['a', 'b', 'c'],
    );
    expect(fairPriceRange(same)).toMatchObject({
      sample: 12,
      lowPaise: 60_000,
      highPaise: 60_000,
      outliers: 0,
    });
  });
});
