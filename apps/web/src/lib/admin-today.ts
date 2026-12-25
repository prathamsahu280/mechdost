import type { AnalyticsDashboard } from '@mechdost/shared/admin-analytics-api';
import type { Audience } from '@mechdost/shared/admin-audience-api';

/**
 * The figures of the "Today" strip on the admin's Home (founder 2026-12-25: "reading the numbers"). Pure; the numbers come
 * from answers the API already gives: today's orders and value from the overview (live, the queue counts' own poll), the
 * days before from the dashboard, new accounts and visitors from the visitors report (both cached two minutes).
 */
export const TODAY_FIGURES = ['orders', 'value', 'accounts', 'visitors'] as const;
export type TodayFigureId = (typeof TODAY_FIGURES)[number];

export interface DayValue {
  date: string;
  value: number;
}
export interface TodayFigure {
  id: TodayFigureId;
  /** Null while it is loading or when it could not be read. */
  today: number | null;
  /** Oldest first, the last one is today; null without the days before. */
  days: readonly DayValue[] | null;
}

/** The last day of a series is today; a series of yesterday (the page stood open over midnight) says nothing about it. */
function seriesOf(days: readonly DayValue[], today: string, live: number | null): readonly DayValue[] | null {
  if (days.at(-1)?.date !== today) return null;
  // One figure, one source: the last bar is the live number the tile shows.
  return live === null ? days : days.map((d) => (d.date === today ? { ...d, value: live } : d));
}

export function todayFigures(input: {
  /** IST calendar day. */
  today: string;
  ordersToday: number | null;
  valueToday: number | null;
  daily: AnalyticsDashboard['daily'] | null;
  /** Site-wide figures: only staff whose analytics covers every city have them. */
  siteWide: boolean;
  audience: Audience | null;
}): TodayFigure[] {
  const { today, daily, audience } = input;
  const own = (
    id: TodayFigureId,
    live: number | null,
    all: readonly DayValue[] | null | undefined,
  ): TodayFigure => {
    const days = all ? seriesOf(all, today, live) : null;
    return { id, today: live ?? days?.at(-1)?.value ?? null, days };
  };
  const out = [
    own(
      'orders',
      input.ordersToday,
      daily?.map((d) => ({ date: d.date, value: d.orders })),
    ),
    own(
      'value',
      input.valueToday,
      daily?.map((d) => ({ date: d.date, value: d.gmvPaise })),
    ),
  ];
  if (input.siteWide)
    out.push(
      own(
        'accounts',
        null,
        audience?.series.map((d) => ({ date: d.key, value: d.signUps })),
      ),
      own(
        'visitors',
        null,
        audience?.series.map((d) => ({ date: d.key, value: d.visitors })),
      ),
    );
  return out;
}

export interface Change {
  dir: 'up' | 'down' | 'same';
  by: number;
}

/** Today so far against the whole of yesterday; null when either is not known. */
export function changeSinceYesterday(figure: TodayFigure): Change | null {
  const yesterday = figure.days?.at(-2)?.value;
  if (figure.today === null || yesterday === undefined) return null;
  const by = figure.today - yesterday;
  return { dir: by > 0 ? 'up' : by < 0 ? 'down' : 'same', by: Math.abs(by) };
}
