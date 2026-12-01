/**
 * Growth tab helpers and the browser engagement timer (founder 2026-12-01): IST presets, percent formatting, cohort
 * cells, the CSV export, and visible seconds per page view (once per page view, previous page on the next view).
 */
import { describe, expect, it } from 'vitest';
import type { Growth } from '@mechdost/shared/growth-api';
import { bpPercent, cohortCell, growthCsv, growthIsEmpty, growthRange } from '../src/lib/admin-growth-view';
import { createEngagement } from '../src/lib/engagement';

describe('growthRange (IST)', () => {
  // 2026-12-01 20:00 UTC is already 2 December in India.
  const now = new Date('2026-12-01T20:00:00Z');
  it('builds presets from the IST date', () => {
    expect(growthRange('today', now)).toEqual({ from: '2026-12-02', to: '2026-12-02' });
    expect(growthRange('7d', now)).toEqual({ from: '2026-11-26', to: '2026-12-02' });
    expect(growthRange('30d', now)).toEqual({ from: '2026-11-03', to: '2026-12-02' });
    expect(growthRange('month', now)).toEqual({ from: '2026-12-01', to: '2026-12-02' });
  });
});

describe('formatting', () => {
  it('shows one decimal under 10 %', () => {
    expect(bpPercent(null)).toBeNull();
    expect(bpPercent(0)).toBe('0');
    expect(bpPercent(250)).toBe('2.5');
    expect(bpPercent(300)).toBe('3');
    expect(bpPercent(3333)).toBe('33');
  });

  it('greys small cohorts and hides young ones', () => {
    expect(cohortCell(50, null)).toEqual({ kind: 'young' });
    expect(cohortCell(5, 4000)).toEqual({ kind: 'value', small: true, bp: 4000 });
    expect(cohortCell(50, 4000)).toEqual({ kind: 'value', small: false, bp: 4000 });
  });
});

const sample = {
  tiles: { visitors: 0, signups: 0, activeUsers: 0 },
  network: { members: 0 },
  series: [
    { period: '2026-11-30', visitors: 12, newVisitors: 9, signups: 2, activated: 1, activeUsers: 3 },
    { period: '2026-12-01', visitors: 8, newVisitors: 5, signups: 0, activated: 0, activeUsers: 2 },
  ],
} as unknown as Growth;

describe('CSV and empty state', () => {
  it('writes one row per period with quoted headers when needed', () => {
    expect(growthCsv(sample, ['Week of', 'Visitors, unique', 'New', 'Sign-ups', 'Activated', 'Active'])).toBe(
      'Week of,"Visitors, unique",New,Sign-ups,Activated,Active\n2026-11-30,12,9,2,1,3\n2026-12-01,8,5,0,0,2\n',
    );
  });

  it('is empty only with no visitors, sign-ups, active users or members', () => {
    expect(growthIsEmpty(sample)).toBe(true);
    expect(growthIsEmpty({ ...sample, tiles: { ...sample.tiles, signups: 1 } })).toBe(false);
  });
});

describe('createEngagement', () => {
  function clock() {
    let t = 0;
    let visible = true;
    return {
      c: { now: () => t, visible: () => visible },
      advance: (ms: number) => {
        t += ms;
      },
      setVisible: (v: boolean) => {
        visible = v;
      },
    };
  }

  it('reports the previous page on the next page view, and nothing for a quick pass', () => {
    const k = clock();
    const e = createEngagement(k.c);
    expect(e.pageView('/')).toEqual({});
    k.advance(12_500);
    expect(e.pageView('/shop/exide')).toEqual({ prevSection: 'home', prevSeconds: 12 });
    k.advance(1_000);
    expect(e.pageView('/cart')).toEqual({});
  });

  it('sends page_engaged once on the first hide, counts only visible time, and not again on the next view', () => {
    const k = clock();
    const e = createEngagement(k.c);
    e.pageView('/services');
    k.advance(5_000);
    expect(e.hidden()).toEqual({ path: '/services', section: 'services', seconds: 5 });
    k.setVisible(false);
    k.advance(60_000); // hidden time never counts
    k.setVisible(true);
    e.visible();
    k.advance(3_000);
    expect(e.hidden()).toBeNull();
    expect(e.pageView('/shop')).toEqual({});
  });

  it('caps a page left open at 30 minutes', () => {
    const k = clock();
    const e = createEngagement(k.c);
    e.pageView('/garage');
    k.advance(5 * 3_600_000);
    expect(e.hidden()?.seconds).toBe(1800);
  });
});
