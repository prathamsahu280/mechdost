'use client';

import { ArrowDown, ArrowUp, Equal } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import type { AnalyticsDashboard } from '@mechdost/shared/admin-analytics-api';
import type { Audience } from '@mechdost/shared/admin-audience-api';
import { istDateString } from '@mechdost/shared/time';
import { formatCount, rangePreset, shortDay } from '@/lib/admin-analytics-view';
import { changeSinceYesterday, todayFigures, type DayValue, type TodayFigureId } from '@/lib/admin-today';
import { track } from '@/lib/analytics';
import { formatPrice, formatTimeIst } from '@/lib/format';
import { useAdminPanels } from '@/lib/use-admin-permissions';
import { DataTable } from '../analytics-charts';
import { useNow } from '../use-now';
import { compactRupees } from './compact-number';
import { useQueues } from './queues';
import { partHref } from './sub-sections';

/** Coming back to a Home that stood open this long reads the days again; there is no timer (the reports are not cheap). */
const STALE_MS = 10 * 60_000;

interface SevenDays {
  /** The IST day the answers were asked for. */
  day: string;
  daily: AnalyticsDashboard['daily'] | null;
  audience: Audience | null;
  /** When the visitors were read (a kept answer keeps its own time): not asked again each minute, unlike today's orders. */
  readAt: number;
}

/**
 * The last seven days, from two reports the API keeps for two minutes: orders and value per day, and (staff of every city)
 * new accounts and visitors per day. Read once per visit to Home, again on a new IST day and when somebody comes back to
 * the page after ten minutes.
 */
function useSevenDays(day: string, siteWide: boolean): SevenDays | null {
  const locale = useLocale();
  const [data, setData] = useState<SevenDays | null>(null);
  useEffect(() => {
    let live = true;
    let at = 0;
    const load = async () => {
      at = Date.now();
      const api = await import('@/lib/admin-analytics-api');
      const [days, people] = await Promise.all([
        api.fetchAnalyticsDashboard(locale, { city: null, ...rangePreset(7, new Date()) }),
        siteWide ? api.fetchAudience(locale, { range: '7d' }) : null,
      ]);
      if (!live) return;
      setData({
        day,
        daily: days.ok ? days.data.daily : null,
        audience: people?.ok ? people.data : null,
        readAt: people?.readAt ?? days.readAt,
      });
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - at > STALE_MS) void load();
    };
    void load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [locale, day, siteWide]);
  return data?.day === day ? data : null;
}

/** The measure's colour, as on every admin chart (decision 2026-11-25): counts blue, money green, visitors orange. */
const TONE: Record<TodayFigureId, string> = {
  orders: 'fill-info',
  value: 'fill-success',
  accounts: 'fill-info',
  visitors: 'fill-accent-button',
};
const LABEL = {
  orders: 'analytics_api_today_orders',
  value: 'analytics_api_today_value',
  accounts: 'analytics_api_aud_today_sign_ups',
  visitors: 'analytics_api_aud_today_visitors',
} as const satisfies Record<TodayFigureId, string>;
const COLUMN = {
  orders: 'analytics_api_kpi_orders',
  value: 'analytics_api_kpi_gmv',
  accounts: 'analytics_api_aud_sign_ups',
  visitors: 'analytics_api_kpi_visitors',
} as const satisfies Record<TodayFigureId, string>;

/**
 * Today on the admin's Home (founder 2026-12-25): big figures, each with the change since yesterday in words and an arrow
 * (never colour alone) and its last seven days as small bars. A figure opens Analytics on today. The bars are for the eye;
 * the same numbers stand in one table behind "Show as a table". Only for staff who may read analytics (the caller checks);
 * staff of one city see orders and value, because visits and accounts carry no city.
 */
export function TodayStrip() {
  const t = useTranslations('portal');
  const s = useTranslations('adminShell');
  const locale = useLocale();
  const prefix = locale === 'hi' ? '/hi' : '';
  const siteWide = useAdminPanels('analytics').includes('audience');
  const day = istDateString(new Date(useNow(60_000)));
  const { queues, valuePaise } = useQueues();
  const seven = useSevenDays(day, siteWide);
  const [table, setTable] = useState(false);
  const tableId = useId();
  const told = useRef(false);
  useEffect(() => {
    if (!siteWide || told.current) return;
    told.current = true;
    track('admin_audience_view', { range: 'today', from: 'overview' });
  }, [siteWide]);

  const figures = todayFigures({
    today: day,
    ordersToday: queues.find((q) => q.labelKey === 'analytics_api_today_orders')?.count ?? null,
    valueToday: valuePaise,
    daily: seven?.daily ?? null,
    siteWide,
    audience: seven?.audience ?? null,
  });
  const loading = seven === null;
  const failed = !loading && (seven.daily === null || (siteWide && seven.audience === null));
  const text = (id: TodayFigureId, n: number) => (id === 'value' ? compactRupees(n) : formatCount(n, locale));
  const withDays = figures.filter((f) => f.days !== null);

  return (
    <div data-home-today>
      <div className="mb-2 flex min-h-8 items-center gap-x-3 tab:min-h-7">
        <h3 className="font-heading text-lg font-extrabold text-ink">{s('todayTitle')}</h3>
        {/* Orders and their value are asked again every minute; these two are not, and say so. */}
        <p className="min-w-0 flex-1 text-xs text-muted">
          {seven?.audience ? s('todayAsOf', { time: formatTimeIst(seven.readAt, locale) }) : ''}
        </p>
        {withDays.length > 0 ? (
          <button
            type="button"
            aria-expanded={table}
            aria-controls={tableId}
            data-track="admin_home_today_table"
            data-consistency-exempt="a quiet text control beside a heading, not an action button"
            onClick={() => {
              setTable(!table);
            }}
            className="press -my-2 inline-flex min-h-11 shrink-0 items-center rounded-button px-2 text-sm font-bold text-accent-soft-text underline-offset-2 hover:underline focus-visible:outline-3 focus-visible:outline-focus"
          >
            {table ? s('todayTableHide') : t('analytics_api_chart_table')}
          </button>
        ) : null}
      </div>
      <ul className={`grid grid-cols-2 gap-3 ${figures.length > 2 ? 'nav:grid-cols-4' : ''}`}>
        {figures.map((f) => {
          const change = changeSinceYesterday(f);
          const by = change ? text(f.id, change.by) : '';
          const Arrow = change?.dir === 'up' ? ArrowUp : change?.dir === 'down' ? ArrowDown : Equal;
          return (
            <li key={f.id} className="min-w-0">
              <Link
                href={`${partHref(prefix, 'analytics')}?range=today`}
                data-figure={f.id}
                onClick={() => {
                  track('admin_home_today_open', { figure: f.id });
                }}
                className="press flex h-full min-w-0 flex-col rounded-card border border-line-card bg-surface p-3 shadow-card hover:shadow-card-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus tab:px-4"
              >
                <span className="text-sm text-muted">
                  {t(LABEL[f.id])}
                  <span className="sr-only">: </span>
                </span>
                {f.today === null ? (
                  loading ? (
                    <span className="skeleton h-9 w-20 rounded-tile" aria-hidden="true" />
                  ) : (
                    <span className="font-heading text-3xl leading-9 font-extrabold text-muted">
                      <span aria-hidden="true">{t('analytics_api_none')}</span>
                      <span className="sr-only">{s('todayNone')}</span>
                    </span>
                  )
                ) : (
                  <span className="font-heading text-3xl leading-9 font-extrabold text-ink tabular-nums">
                    {text(f.id, f.today)}
                    <span className="sr-only">. </span>
                  </span>
                )}
                <span
                  // Two lines on a phone, where the words wrap: they come after the figure and must not push the page down.
                  className={`flex min-h-10 items-start gap-1 text-xs leading-5 font-bold tab:min-h-5 ${
                    change?.dir === 'up' ? 'text-success' : 'text-muted'
                  }`}
                >
                  {change ? (
                    <>
                      <Arrow aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                      <span className="min-w-0">
                        {change.dir === 'same'
                          ? s('todaySame')
                          : s(
                              change.dir === 'up'
                                ? 'todayMore'
                                : f.id === 'value'
                                  ? 'todayLessMoney'
                                  : 'todayLess',
                              { n: by },
                            )}
                      </span>
                    </>
                  ) : null}
                </span>
                {f.days ? (
                  <span className="mt-auto block pt-2">
                    <WeekBars days={f.days} tone={TONE[f.id]} locale={locale} todayLabel={s('todayTitle')} />
                  </span>
                ) : loading ? (
                  <span className="skeleton mt-2 block h-11.5 rounded-tile" aria-hidden="true" />
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
      <p role="status" className={failed ? 'mt-2 text-sm text-muted' : 'sr-only'}>
        {failed ? s('todayDaysFailed') : ''}
      </p>
      <div
        id={tableId}
        hidden={!table}
        className="mt-3 rounded-card border border-line-card bg-surface p-4 shadow-card"
      >
        {table ? (
          <DataTable
            caption={s('todayTableCaption')}
            hideCaption={false}
            columns={[
              { label: t('analytics_api_col_day') },
              ...withDays.map((f) => ({ label: t(COLUMN[f.id]), numeric: true })),
            ]}
            rows={(withDays[0]?.days ?? []).map((d, i) => [
              d.date === day ? s('todayTitle') : shortDay(d.date, locale),
              ...withDays.map((f) => {
                const n = f.days?.[i]?.value ?? 0;
                return f.id === 'value' ? formatPrice(n) : formatCount(n, locale);
              }),
            ])}
            empty={t('analytics_api_table_empty')}
          />
        ) : null}
      </div>
    </div>
  );
}

const BAR_H = 28;
/** Seven small bars, today in the measure's colour and the days before in grey (3:1 on the card in both themes). */
function WeekBars({
  days,
  tone,
  locale,
  todayLabel,
}: {
  days: readonly DayValue[];
  tone: string;
  locale: string;
  todayLabel: string;
}) {
  const top = Math.max(1, ...days.map((d) => d.value));
  const slot = 100 / days.length;
  const first = days[0];
  return (
    <span aria-hidden="true" className="block max-w-64">
      <svg className="block w-full" height={BAR_H}>
        {days.map((d, i) => {
          const h = d.value === 0 ? 0 : Math.max(2, (d.value / top) * (BAR_H - 1));
          return h === 0 ? null : (
            <rect
              key={d.date}
              x={`${String(i * slot + slot * 0.14)}%`}
              y={BAR_H - 1 - h}
              width={`${String(slot * 0.72)}%`}
              height={h}
              rx={Math.min(3, h / 2)}
              className={i === days.length - 1 ? tone : 'fill-input-border'}
            />
          );
        })}
        <line x1="0" x2="100%" y1={BAR_H - 0.5} y2={BAR_H - 0.5} className="stroke-line" strokeWidth={1} />
      </svg>
      <span className="mt-0.5 flex justify-between text-xs leading-4 text-muted">
        <span>{first ? shortDay(first.date, locale) : ''}</span>
        <span>{todayLabel}</span>
      </span>
    </span>
  );
}
