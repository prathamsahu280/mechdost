import { describe, expect, it } from 'vitest';
import { istDateString } from '../src/time';
import { addDays, buildPriceHistory, isLowestIn30Days, type PriceRecord } from '../src/price-history';

const TODAY = '2026-12-15';
/** Records for each of the `n` days before today (oldest first), priced by `price(daysAgo)`. */
const run = (n: number, price: (ago: number) => number, skip: readonly number[] = []): PriceRecord[] =>
  Array.from({ length: n }, (_, i) => n - i)
    .filter((ago) => !skip.includes(ago))
    .map((ago) => ({ day: addDays(TODAY, -ago), pricePaise: price(ago) }));

describe('lowest price in the last 30 days', () => {
  const dropped = (ago: number) => (ago > 5 ? 100000 : 90000);

  it('is true with 30 full days, a higher day, and today the lowest', () => {
    expect(isLowestIn30Days(run(30, dropped), TODAY, 90000, null)).toBe(true);
  });
  it('is false with only 29 days of records', () => {
    expect(isLowestIn30Days(run(29, dropped), TODAY, 90000, null)).toBe(false);
  });
  it('is false when the price never changed (equal prices)', () => {
    expect(
      isLowestIn30Days(
        run(30, () => 90000),
        TODAY,
        90000,
        null,
      ),
    ).toBe(false);
  });
  it('is false when today is not the lowest (a lower day inside the 30)', () => {
    expect(
      isLowestIn30Days(
        run(30, (ago) => (ago === 12 ? 80000 : 100000)),
        TODAY,
        90000,
        null,
      ),
    ).toBe(false);
  });
  it('is false after a rise (today above the earlier price)', () => {
    expect(
      isLowestIn30Days(
        run(30, () => 90000),
        TODAY,
        95000,
        null,
      ),
    ).toBe(false);
  });
  it('is true when today equals the lowest day and another day was higher', () => {
    expect(
      isLowestIn30Days(
        run(30, (ago) => (ago > 20 ? 100000 : 90000)),
        TODAY,
        90000,
        null,
      ),
    ).toBe(true);
  });
  it('never counts a gap, even one the chart bridges (the claim needs a real record for each of the 30 days)', () => {
    const records = run(30, (ago) => (ago > 10 ? 100000 : 90000), [18, 17]);
    expect(isLowestIn30Days(records, TODAY, 90000, null)).toBe(false);
    // Drawing still bridges equal prices on both sides of a gap.
    expect(buildPriceHistory(records, TODAY, 90000, 30).points.every((p) => p.pricePaise !== null)).toBe(
      true,
    );
  });
  it('does not count a gap between different prices as known', () => {
    // 100000 until 11 days ago, 90000 after: the missing days 12 and 11 straddle the drop.
    expect(
      isLowestIn30Days(
        run(30, (ago) => (ago > 11 ? 100000 : 90000), [11]),
        TODAY,
        90000,
        null,
      ),
    ).toBe(false);
  });
  it('a missing day right before today is not a record either', () => {
    expect(
      isLowestIn30Days(
        run(30, (ago) => (ago > 5 ? 100000 : 90000), [1]),
        TODAY,
        90000,
        null,
      ),
    ).toBe(false);
  });
  it('is false for a gap at the very start of the window', () => {
    expect(isLowestIn30Days(run(30, dropped, [30]), TODAY, 90000, null)).toBe(false);
  });
  it("is false when today's own recorded low is below the live price (it sold at 90 this morning, 100 now)", () => {
    const records = run(30, () => 100000);
    expect(isLowestIn30Days(records, TODAY, 100000, 90000)).toBe(false);
    // ... but with a higher day somewhere the line is only blocked by today's low:
    const dropped = run(30, (ago) => (ago > 5 ? 110000 : 100000));
    expect(isLowestIn30Days(dropped, TODAY, 100000, null)).toBe(true);
    expect(isLowestIn30Days(dropped, TODAY, 100000, 100000)).toBe(true);
    expect(isLowestIn30Days(dropped, TODAY, 100000, 99000)).toBe(false);
  });
  it('is false with no records (city without data)', () => {
    expect(isLowestIn30Days([], TODAY, 90000, null)).toBe(false);
  });
  it('is false with no live price', () => {
    expect(isLowestIn30Days(run(30, dropped), TODAY, null, null)).toBe(false);
  });
  it('follows the IST day, not the UTC day, at midnight', () => {
    // 2026-12-14 20:00 UTC is 01:30 on 2026-12-15 in India.
    const today = istDateString(new Date('2026-12-14T20:00:00Z'));
    expect(today).toBe('2026-12-15');
    expect(isLowestIn30Days(run(30, dropped), today, 90000, null)).toBe(true);
    const before = istDateString(new Date('2026-12-14T18:00:00Z'));
    expect(before).toBe('2026-12-14');
    // The same records are one day short for the earlier day, so the window loses its oldest day of cover.
    expect(isLowestIn30Days(run(30, dropped), before, 90000, null)).toBe(false);
  });
});

describe('buildPriceHistory', () => {
  it('uses the live price as today and the records for the days before', () => {
    const h = buildPriceHistory(
      run(40, (ago) => (ago > 5 ? 100000 : 90000)),
      TODAY,
      90000,
      30,
    );
    expect(h.points).toHaveLength(30);
    expect(h.points.at(-1)).toEqual({ day: TODAY, pricePaise: 90000 });
    expect(h.low).toBe(90000);
    expect(h.high).toBe(100000);
    expect(h.sentence).toEqual({ kind: 'lowest', days: 30 });
    expect(h.chart).toBe(true);
  });
  it('breaks the line at an unknown gap between different prices', () => {
    const h = buildPriceHistory(
      run(40, (ago) => (ago > 20 ? 100000 : 90000), [21, 20]),
      TODAY,
      90000,
      90,
    );
    const gap = h.points.filter((p) => p.pricePaise === null).map((p) => p.day);
    expect(gap).toEqual([addDays(TODAY, -21), addDays(TODAY, -20)]);
  });
  it('bridges a gap between equal prices', () => {
    const h = buildPriceHistory(
      run(40, () => 90000, [10, 9]),
      TODAY,
      90000,
      30,
    );
    expect(h.points.every((p) => p.pricePaise === 90000)).toBe(true);
  });
  it('never changed: one sentence, no chart, no 90-day choice', () => {
    const h = buildPriceHistory(
      run(60, () => 90000),
      TODAY,
      90000,
      30,
    );
    expect(h.sentence).toEqual({ kind: 'flat', days: 30 });
    expect(h.chart).toBe(false);
    expect(h.canNinety).toBe(false);
  });
  it('under 30 days of records: the sentence with the start day, no chart', () => {
    const h = buildPriceHistory(
      run(6, (ago) => (ago > 3 ? 100000 : 90000)),
      TODAY,
      90000,
      30,
    );
    expect(h.chart).toBe(false);
    expect(h.sentence).toEqual({ kind: 'lowest', days: 7 });
    expect(h.young).toBe(true);
  });
  it('under 30 days and never changed: "same price since" the first record', () => {
    const h = buildPriceHistory(
      run(6, () => 90000),
      TODAY,
      90000,
      30,
    );
    expect(h.sentence).toEqual({ kind: 'since', day: addDays(TODAY, -6) });
    expect(h.chart).toBe(false);
  });
  it('offers 90 days only when it holds more than the 30', () => {
    const only30 = buildPriceHistory(
      run(30, (ago) => (ago > 5 ? 100000 : 90000)),
      TODAY,
      90000,
      30,
    );
    expect(only30.canNinety).toBe(false);
    const more = buildPriceHistory(
      run(80, (ago) => (ago > 50 ? 120000 : ago > 5 ? 100000 : 90000)),
      TODAY,
      90000,
      30,
    );
    expect(more.canNinety).toBe(true);
    expect(
      buildPriceHistory(
        run(80, () => 90000),
        TODAY,
        90000,
        90,
      ).canNinety,
    ).toBe(false);
  });
  it('lists the changes with their size, oldest first', () => {
    const h = buildPriceHistory(
      run(40, (ago) => (ago > 20 ? 100000 : ago > 5 ? 95000 : 90000)),
      TODAY,
      90000,
      30,
    );
    expect(h.changes.map((c) => [c.day, c.pricePaise, c.diffPaise])).toEqual([
      [addDays(TODAY, -29), 100000, null],
      [addDays(TODAY, -20), 95000, -5000],
      [addDays(TODAY, -5), 90000, -5000],
    ]);
  });
  it('says how far above the lowest today is', () => {
    const h = buildPriceHistory(
      run(40, (ago) => (ago === 10 ? 85000 : 90000)),
      TODAY,
      90000,
      30,
    );
    expect(h.sentence).toEqual({ kind: 'above', days: 30, abovePaise: 5000 });
  });
  it('no records: no history', () => {
    expect(buildPriceHistory([], TODAY, 90000, 30).available).toBe(false);
  });
  it('a live price with no records is still no history (nothing to compare)', () => {
    expect(buildPriceHistory([], TODAY, 90000, 90).points).toHaveLength(0);
  });
});
