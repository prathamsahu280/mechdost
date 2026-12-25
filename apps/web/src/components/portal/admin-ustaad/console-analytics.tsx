'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useState } from 'react';
import {
  USTAAD_ANALYTICS_SERIES,
  UstaadAnalyticsReportDto,
  type UstaadAnalyticsReport,
} from '@mechdost/shared/ustaad/dto/network-analytics';
import type { ConsoleCaps } from '@mechdost/shared/ustaad/dto/console';
import { adminApi } from '@/lib/admin-api';
import { track } from '@/lib/analytics';
import { commonErrorKey, type CommonErrorKey } from '@/lib/api-error-key';
import {
  analyticsCsv,
  analyticsTiles,
  ANALYTICS_RANGES,
  rangeFor,
  type AnalyticsRange,
} from '@/lib/admin-ustaad-analytics';
import { LoadState } from '../admin-site-api';
import { adminCard } from '../admin-ui';
import { DailyBars, DataTable } from '../analytics-charts';
import { portalField } from '../portal-styles';
import { useConsoleT } from './console-common';

/**
 * Admin → Ustaad → Analytics (founder 2026-12-02: "a separate mechanic network analytics too for everything to see how
 * much users are engaging and interacting"). Counts only, from the nightly roll-up (5-minute cache): stat tiles with a
 * one-line "what this means / what to improve" hint each, one SVG chart per measure (decision 2026-11-14), every
 * breakdown as a table, CSV of the day series. City scoped by the API.
 */
export function AnalyticsSection({ caps, headId }: { caps: ConsoleCaps; headId: string }) {
  const c = useConsoleT();
  const locale = useLocale();
  const consoleT = useTranslations('ustaad.console');
  // Codes are shown in the page's language (hard rule 10) from the console's own keys (the admin bundle carries no
  // member-screen namespaces); PIN codes and hashtags stay as they are.
  const label = (dim: string, key: string): string => {
    // Codes outside the known lists (staff sanction or automatic-hold codes) show as they are, never a missing key.
    const known = (k: string) => (consoleT.has(k as 'sec_analytics') ? c(k) : key);
    if (dim === 'by_level') return known(`level_${key}`);
    if (dim === 'report_reasons') return known(`reason_${key}`);
    if (dim === 'by_speciality') return known(`spec_${key}`);
    return key;
  };
  const ids = { range: useId(), city: useId() };
  const [range, setRange] = useState<AnalyticsRange>('30d');
  const [city, setCity] = useState<string>('');
  const [data, setData] = useState<UstaadAnalyticsReport | null>(null);
  const [error, setError] = useState<CommonErrorKey | null>(null);

  const load = useCallback(async () => {
    setData(null);
    setError(null);
    const { from, to, days } = rangeFor(range, new Date());
    const q = new URLSearchParams({ from, to, ...(city ? { city } : {}) });
    const res = await adminApi(locale, `/admin/ustaad/analytics?${q.toString()}`, UstaadAnalyticsReportDto);
    if (!res.ok) {
      setError(commonErrorKey(res.code));
      return;
    }
    setData(res.data);
    track('admin_ustaad_analytics_viewed', { days });
  }, [locale, range, city]);

  useEffect(() => {
    void load();
  }, [load]);

  const fmt = (n: number) => new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN').format(n);
  const pct = (bp: number | null) => (bp === null ? '—' : `${(bp / 100).toFixed(1)}%`);

  function download() {
    if (!data) return;
    const blob = new Blob([analyticsCsv(data)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mechanic-network-${data.from}-${data.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    track('admin_ustaad_analytics_exported', { days: data.series.length });
  }

  return (
    <section aria-labelledby={headId} className="space-y-4" data-ustaad-analytics>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id={headId} tabIndex={-1} className="font-heading text-xl font-extrabold text-ink">
            {c('sec_analytics')}
          </h2>
          <p className="text-sm text-muted">{c('an_intro')}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid gap-1">
            <label htmlFor={ids.range} className="text-sm font-bold text-ink">
              {c('an_range')}
            </label>
            <select
              id={ids.range}
              value={range}
              onChange={(e) => {
                setRange(e.target.value as AnalyticsRange);
              }}
              className={portalField}
            >
              {ANALYTICS_RANGES.map((r) => (
                <option key={r} value={r}>
                  {c(`an_range_${r}`)}
                </option>
              ))}
            </select>
          </div>
          {caps.cities === null || caps.cities.length > 1 ? (
            <div className="grid gap-1">
              <label htmlFor={ids.city} className="text-sm font-bold text-ink">
                {c('an_city')}
              </label>
              <select
                id={ids.city}
                value={city}
                onChange={(e) => {
                  setCity(e.target.value);
                }}
                className={portalField}
              >
                <option value="">{c('an_city_all')}</option>
                {(caps.cities ?? []).map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <button
            type="button"
            onClick={download}
            aria-disabled={!data}
            className="press inline-flex min-h-11 items-center rounded-button border border-line-card px-4 text-sm font-bold text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus"
          >
            {c('an_csv')}
          </button>
        </div>
      </div>

      {!data ? (
        <LoadState error={error} onRetry={() => void load()} />
      ) : (
        <>
          <p role="status" className="text-sm text-muted">
            {data.rolledUpTo ? c('an_rolled', { day: data.rolledUpTo }) : c('an_not_rolled')}
          </p>
          {analyticsTiles(data).map((group) => (
            <section key={group.key} aria-labelledby={`${headId}-${group.key}`} className={adminCard}>
              <h3 id={`${headId}-${group.key}`} className="font-heading text-base font-extrabold text-ink">
                {c(`an_group_${group.key}`)}
              </h3>
              <ul className="mt-3 grid gap-3 min-[560px]:grid-cols-2 min-[1100px]:grid-cols-3">
                {group.tiles.map((tile) => (
                  <li key={tile.key} className="rounded-xl border border-line-card p-3">
                    <p className="text-sm font-bold text-muted">{c(`an_${tile.key}`)}</p>
                    <p className="font-heading text-2xl font-extrabold tabular-nums text-ink">
                      {tile.kind === 'bp'
                        ? pct(tile.value)
                        : tile.kind === 'min'
                          ? tile.value === null
                            ? '—'
                            : c('an_minutes', { n: tile.value })
                          : fmt(tile.value ?? 0)}
                    </p>
                    <p className="mt-1 text-sm text-ink">{c(`an_hint_${tile.key}`)}</p>
                  </li>
                ))}
              </ul>
            </section>
          ))}

          <section aria-labelledby={`${headId}-charts`} className={adminCard}>
            <h3 id={`${headId}-charts`} className="font-heading text-base font-extrabold text-ink">
              {c('an_group_daily')}
            </h3>
            <div className="mt-3 grid gap-6 min-[1100px]:grid-cols-2">
              {USTAAD_ANALYTICS_SERIES.map((k) => (
                <DailyBars
                  key={k}
                  title={c(`an_series_${k}`)}
                  days={data.series.map((d) => ({ date: d.day, value: d.values[k] ?? 0 }))}
                  format={fmt}
                  locale={locale}
                  tone={k === 'reports_opened' ? 'accent' : 'info'}
                />
              ))}
            </div>
          </section>

          {/* Side-by-side cards share title and body rows (audit rule c-row-align): a wrapped title in one card moves them all. */}
          <ul className="card-rows grid gap-4 [--card-rows:3] min-[1100px]:grid-cols-2">
            {(
              [
                ['by_level', data.byLevel],
                ['by_speciality', data.bySpeciality],
                ['by_pincode', data.byPincode],
                [
                  'top_tags',
                  data.topTags.map((x) => ({
                    key: `#${locale === 'hi' ? x.nameHi : x.nameEn}`,
                    value: x.value,
                  })),
                ],
                ['report_reasons', data.reportReasons],
              ] as const
            ).map(([key, rows]) => (
              <li key={key}>
                <section aria-labelledby={`${headId}-${key}`} className={`${adminCard} card-rows-item`}>
                  <h3 id={`${headId}-${key}`} className="font-heading text-base font-extrabold text-ink">
                    {c(`an_${key}`)}
                  </h3>
                  <div data-row="body" className="min-w-0">
                    <DataTable
                      caption={c(`an_${key}`)}
                      columns={[{ label: c('an_col_what') }, { label: c('an_col_count'), numeric: true }]}
                      rows={rows.map((r) => [label(key, r.key), fmt(r.value)])}
                      empty={c('an_empty')}
                    />
                  </div>
                </section>
              </li>
            ))}
            <li>
              <section aria-labelledby={`${headId}-top`} className={`${adminCard} card-rows-item`}>
                <h3 id={`${headId}-top`} className="font-heading text-base font-extrabold text-ink">
                  {c('an_top_contributors')}
                </h3>
                <div data-row="body" className="min-w-0">
                  <DataTable
                    caption={c('an_top_contributors')}
                    columns={[{ label: c('an_col_member') }, { label: c('an_col_izzat'), numeric: true }]}
                    rows={data.topContributors.map((x, i) => [
                      x.handle ? <span data-user-content>@{x.handle}</span> : c('an_rank', { n: i + 1 }),
                      fmt(x.izzat),
                    ])}
                    empty={c('an_empty')}
                  />
                </div>
                {data.topContributors.length > 0 && data.topContributors[0]?.handle === null ? (
                  <p className="mt-2 text-sm text-muted">{c('an_counts_only')}</p>
                ) : null}
              </section>
            </li>
          </ul>
        </>
      )}
    </section>
  );
}
