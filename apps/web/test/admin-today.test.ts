import { describe, expect, it } from 'vitest';
import type { Audience } from '@mechdost/shared/admin-audience-api';
import { changeSinceYesterday, todayFigures } from '../src/lib/admin-today';

const DAYS = [
  '2026-12-19',
  '2026-12-20',
  '2026-12-21',
  '2026-12-22',
  '2026-12-23',
  '2026-12-24',
  '2026-12-25',
];
const daily = DAYS.map((date, i) => ({ date, orders: i, gmvPaise: i * 100, bookings: 0, visitors: 999 }));
const audience = {
  series: DAYS.map((key, i) => ({ key, visitors: 10 + i, signIns: 0, signUps: 6 - i })),
} as unknown as Audience;
const base = {
  today: '2026-12-25',
  ordersToday: 9,
  valueToday: 1200,
  daily,
  siteWide: true,
  audience,
};

describe('the figures of Today on the admin Home', () => {
  it('four figures, each with its seven days; the last bar is the number on the tile', () => {
    const f = todayFigures(base);
    expect(f.map((x) => [x.id, x.today])).toEqual([
      ['orders', 9],
      ['value', 1200],
      ['accounts', 0],
      ['visitors', 16],
    ]);
    for (const x of f) {
      expect(x.days).toHaveLength(7);
      expect(x.days?.at(-1), x.id).toEqual({ date: '2026-12-25', value: x.today });
    }
  });

  it('staff of one city see orders and value only', () => {
    expect(todayFigures({ ...base, siteWide: false, audience: null }).map((x) => x.id)).toEqual([
      'orders',
      'value',
    ]);
  });

  it('without the days before, the live figure still stands, with no bars and no comparison', () => {
    const [orders] = todayFigures({ ...base, daily: null });
    expect(orders).toEqual({ id: 'orders', today: 9, days: null });
    expect(changeSinceYesterday(orders!)).toBeNull();
  });

  it('a page left open over midnight never shows yesterday as today', () => {
    const f = todayFigures({ ...base, today: '2026-12-26', ordersToday: 0, valueToday: 0 });
    expect(f.map((x) => [x.id, x.today, x.days])).toEqual([
      ['orders', 0, null],
      ['value', 0, null],
      ['accounts', null, null],
      ['visitors', null, null],
    ]);
  });

  it('compares today so far with the whole of yesterday', () => {
    const at = (today: number, yesterday: number) =>
      changeSinceYesterday({
        id: 'orders',
        today,
        days: [
          { date: '2026-12-24', value: yesterday },
          { date: '2026-12-25', value: today },
        ],
      });
    expect(at(9, 5)).toEqual({ dir: 'up', by: 4 });
    expect(at(2, 5)).toEqual({ dir: 'down', by: 3 });
    expect(at(5, 5)).toEqual({ dir: 'same', by: 0 });
  });
});
