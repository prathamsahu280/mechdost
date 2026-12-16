import { describe, expect, it } from 'vitest';
import { readPriceHistory } from '../src/lib/catalogue/price-history-client';
import { chartGeometry, niceStep } from '../src/lib/catalogue/price-history-chart';

const pts = (prices: (number | null)[]) =>
  prices.map((pricePaise, i) => ({ day: `2026-12-${String(i + 1).padStart(2, '0')}`, pricePaise }));

describe('niceStep', () => {
  it('picks a round rupee step with at most 3 gridlines of range', () => {
    expect(niceStep(3000)).toBe(10);
    expect(niceStep(16900)).toBe(100);
    expect(niceStep(5000)).toBe(20);
  });
});

describe('chartGeometry', () => {
  const g = chartGeometry(pts([100000, 100000, 90000, 90000]), { width: 300, height: 200 });

  it('is a step line: flat, then a vertical drop on the day of the change', () => {
    expect(g.runs).toHaveLength(1);
    const d = g.runs[0]!.line;
    expect(d.startsWith('M')).toBe(true);
    expect(d).toMatch(/H[\d.]+V[\d.]+/);
    expect((d.match(/V/g) ?? []).length).toBe(1);
  });
  it('breaks the line at an unknown day: two runs, never a line across the gap', () => {
    const b = chartGeometry(pts([100000, null, null, 90000, 90000]), { width: 300, height: 200 });
    expect(b.runs).toHaveLength(2);
    expect(b.runs[0]!.line).not.toContain('V');
  });
  it('a lone known day between gaps is a run of one point (drawn as a dot)', () => {
    const b = chartGeometry(pts([100000, null, 90000, null, 80000]), { width: 300, height: 200 });
    expect(b.runs.every((r) => r.single)).toBe(true);
  });
  it('keeps the low and the high inside the plot with ticks around them', () => {
    expect(g.ticks[0]!.paise).toBeLessThan(90000);
    expect(g.ticks.at(-1)!.paise).toBeGreaterThan(100000);
    expect(g.y(100000)).toBeLessThan(g.y(90000));
  });
  it('x spans the plot evenly', () => {
    expect(g.x(0)).toBeLessThan(g.x(3));
    expect(g.x(1) - g.x(0)).toBeCloseTo(g.x(2) - g.x(1));
  });
});

describe('readPriceHistory (browser, no Zod)', () => {
  it('accepts the API shape and rejects anything else', () => {
    const ok = { today: '2026-12-15', todayLowPaise: null, days: [{ day: '2026-12-14', pricePaise: 90000 }] };
    expect(readPriceHistory(ok)).toEqual(ok);
    expect(readPriceHistory(null)).toBeNull();
    expect(readPriceHistory({ ...ok, todayLowPaise: 85000 })?.todayLowPaise).toBe(85000);
    expect(readPriceHistory({ ...ok, todayLowPaise: -1 })).toBeNull();
    // An answer cached before the field existed has no record of today's low: it is not "no record today".
    expect(readPriceHistory({ today: ok.today, days: ok.days })).toBeNull();
    expect(readPriceHistory({ ...ok, todayLowPaise: null })).toEqual(ok);
    expect(readPriceHistory({ ...ok, todayLowPaise: 1.5 })).toBeNull();
    expect(readPriceHistory({ today: 'x', days: [] })).toBeNull();
    expect(
      readPriceHistory({ today: '2026-12-15', days: [{ day: '2026-12-14', pricePaise: 1.5 }] }),
    ).toBeNull();
    expect(
      readPriceHistory({ today: '2026-12-15', days: [{ day: '2026-12-14', pricePaise: -1 }] }),
    ).toBeNull();
    expect(readPriceHistory({ today: '2026-12-15', days: Array(92).fill(ok.days[0]) })).toBeNull();
  });
});
