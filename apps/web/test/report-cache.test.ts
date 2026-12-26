import { beforeEach, describe, expect, it, vi } from 'vitest';
import { partShown } from '../src/components/portal/admin-ia/sub-sections';
import type { AdminResult } from '../src/lib/admin-api';
import { growthPresetOf } from '../src/lib/admin-growth-view';

/** Fewer calls from the admin (founder 2026-12-25, "Too many tries at once"; spec 13 "Staff reading the admin"). */
describe('a report is asked for once in two minutes', () => {
  beforeEach(() => {
    vi.resetModules();
  });
  const ok = (n: number): Promise<AdminResult<number>> => Promise.resolve({ ok: true, data: n });
  const load = async () => (await import('../src/lib/report-cache')).keptReport;

  it('the same question, also while the first is still on its way', async () => {
    const kept = await load();
    const ask = vi.fn(() => ok(1));
    await Promise.all([kept('/a', ask, 0), kept('/a', ask, 1_000)]);
    // With the time of the answer, not of this look at it: the screen says how old the numbers are.
    expect(await kept('/a', ask, 119_000)).toEqual({ ok: true, data: 1, readAt: 0 });
    expect(ask).toHaveBeenCalledTimes(1);
    await kept('/a', ask, 120_000);
    expect(ask).toHaveBeenCalledTimes(2);
  });
  it('a failure is never kept: "Try again" asks again', async () => {
    const kept = await load();
    const ask = vi.fn((): Promise<AdminResult<number>> =>
      Promise.resolve({ ok: false, status: 503, code: 'X' }),
    );
    await kept('/a', ask, 0);
    await kept('/a', ask, 1);
    expect(ask).toHaveBeenCalledTimes(2);
  });
  it('one person’s answer is never given to the next one on the same page', async () => {
    const kept = await load();
    await kept('/a', () => ok(1), 0);
    (await import('../src/lib/admin-person')).bindAdminPerson('staff-b');
    expect(await kept('/a', () => ok(2), 1)).toEqual({ ok: true, data: 2, readAt: 1 });
  });
  it('"today" and "7 days" of yesterday are not today\'s: a new day in India asks again', async () => {
    const kept = await load();
    const midnight = Date.parse('2026-12-24T18:30:00Z');
    await kept('/admin/analytics/audience?range=today', () => ok(1), midnight - 5_000);
    expect(await kept('/admin/analytics/audience?range=today', () => ok(2), midnight + 5_000)).toMatchObject({
      data: 2,
    });
  });
});

describe('only the open part of a section is on the page', () => {
  const items = [
    { id: 'list', label: 'Partners' },
    { id: 'prices', label: 'Price requests' },
  ];
  it('none before the section has said which parts it has: each would ask the API for its list', () => {
    expect(partShown('list', [], null)).toBe(false);
  });
  it('the open one, or the only one', () => {
    expect(partShown('prices', items, 'prices')).toBe(true);
    expect(partShown('list', items, 'prices')).toBe(false);
    expect(partShown('list', items.slice(0, 1), null)).toBe(true);
    expect(partShown('prices', items.slice(0, 1), null)).toBe(false);
  });
});

describe('Growth takes the days of the page', () => {
  const now = new Date('2026-12-25T06:00:00Z');
  it.each([
    [{ from: '2026-12-25', to: '2026-12-25' }, 'today'],
    [{ from: '2026-12-19', to: '2026-12-25' }, '7d'],
    [{ from: '2026-11-26', to: '2026-12-25' }, '30d'],
    [{ from: '2026-12-01', to: '2026-12-25' }, 'month'],
    [{ from: '2026-12-24', to: '2026-12-24' }, 'custom'],
  ])('%o is %s in its event', (range, preset) => {
    expect(growthPresetOf(range, now)).toBe(preset);
  });
});
