'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AUDIENCE_RANGES, type Audience, type AudienceRange } from '@mechdost/shared/admin-audience-api';
import { track } from '@/lib/analytics';
import { formatCount } from '@/lib/admin-analytics-view';
import { commonErrorKey, type CommonErrorKey } from '@/lib/api-error-key';
import { DailyBars, DataTable } from './analytics-charts';
import { adminCard } from './admin-ui';
import { AdminToolbar } from './admin-page-header';
import { portalPrimary } from './portal-styles';

/**
 * Admin → Analytics → Visitors and sign-ins (founder 2026-12-03): today by default, or yesterday, 7 or 30 IST days.
 * Visitors (unique devices that allowed analytics), page views, new vs returning, sign-ins with the role split, new
 * accounts, active users, an hourly or daily chart of visitors and of sign-ins (two charts, one measure each), top
 * pages and where visitors came from. `GET /v1/admin/analytics/audience` (two-minute cache). Site-wide data: a
 * city-scoped staff member gets 403 `ALL_CITIES_REQUIRED` and the section is not shown at all.
 */
export function AdminAudienceApi() {
  const t = useTranslations('portal');
  const g = useTranslations('growth');
  const locale = useLocale();
  const [range, setRange] = useState<AudienceRange>('today');
  const [data, setData] = useState<Audience | null>(null);
  const [error, setError] = useState<CommonErrorKey | null>(null);
  const [hidden, setHidden] = useState(false);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  const load = useCallback(
    async (r: AudienceRange) => {
      const mine = ++seq.current;
      setLoading(true);
      const { fetchAudience } = await import('@/lib/admin-analytics-api');
      const res = await fetchAudience(locale, r);
      if (mine !== seq.current) return;
      setLoading(false);
      if (!res.ok) {
        if (res.code === 'ALL_CITIES_REQUIRED' || res.status === 403) setHidden(true);
        else setError(commonErrorKey(res.code));
        return;
      }
      setError(null);
      setData(res.data);
    },
    [locale],
  );

  useEffect(() => {
    void load(range);
  }, [load, range]);

  if (hidden) return null;
  const n = (v: number) => formatCount(v, locale);
  const hourly = data?.bucket === 'hour';
  const hourLabel = (k: string) => t('analytics_api_aud_hour', { h: k.padStart(2, '0') });

  return (
    <section aria-labelledby="admin-audience-title" className={`${adminCard} min-w-0 space-y-5`}>
      <div>
        <h2 id="admin-audience-title" className="font-heading text-lg font-extrabold text-ink">
          {t('analytics_api_aud_title')}
        </h2>
        <p className="mt-1 max-w-prose text-sm text-muted">{t('analytics_api_aud_note')}</p>
      </div>
      <AdminToolbar label={t('analytics_api_aud_period')}>
        {AUDIENCE_RANGES.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={range === r}
            data-track={`admin_audience_range_${r}`}
            onClick={() => {
              setRange(r);
              track('admin_audience_view', { range: r, from: 'analytics' });
            }}
            className={`press min-h-11 rounded-button px-5 text-sm font-bold ${
              range === r ? 'bg-accent-soft text-accent-soft-text' : 'bg-pill text-ink'
            }`}
          >
            {t(`analytics_api_aud_range_${r}`)}
          </button>
        ))}
      </AdminToolbar>

      {error ? (
        <div role="alert" className="space-y-3">
          <p className="text-sm font-bold text-error">{t(error)}</p>
          <button
            type="button"
            data-track="admin_audience_retry"
            className={portalPrimary}
            onClick={() => {
              void load(range);
            }}
          >
            {t('api_common_retry')}
          </button>
        </div>
      ) : data === null ? (
        <div role="status">
          <p className="sr-only">{t('api_common_loading')}</p>
          <div className="skeleton h-40 rounded-card" aria-hidden="true" />
        </div>
      ) : (
        <div aria-busy={loading} className={`space-y-6 ${loading ? 'opacity-70' : ''}`}>
          <dl className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 tab:grid-cols-3 xl:grid-cols-5">
            <Tile
              label={t('analytics_api_aud_visitors')}
              value={n(data.totals.visitors)}
              sub={
                data.totals.newVisitors === null || data.totals.returningVisitors === null
                  ? undefined
                  : t('analytics_api_aud_new_returning', {
                      new: n(data.totals.newVisitors),
                      returning: n(data.totals.returningVisitors),
                    })
              }
            />
            <Tile label={t('analytics_api_aud_page_views')} value={n(data.totals.pageViews)} />
            <Tile
              label={t('analytics_api_aud_sign_ins')}
              value={n(data.totals.signIns)}
              sub={t('analytics_api_aud_signed_in_people', { n: n(data.totals.signedInUsers) })}
            />
            <Tile label={t('analytics_api_aud_sign_ups')} value={n(data.totals.signUps)} />
            <Tile
              label={t('analytics_api_aud_active')}
              value={data.totals.activeUsers === null ? '—' : n(data.totals.activeUsers)}
              sub={
                data.totals.activeUsers === null
                  ? t('analytics_api_aud_active_pending')
                  : hourly
                    ? t('analytics_api_aud_active_live')
                    : t('analytics_api_aud_active_rolling')
              }
            />
          </dl>

          <div className="grid min-w-0 gap-6 lg:grid-cols-2">
            <DailyBars
              title={t(
                hourly ? 'analytics_api_aud_chart_visitors_hour' : 'analytics_api_aud_chart_visitors_day',
              )}
              days={data.series.map((s) => ({ date: s.key, value: s.visitors }))}
              format={n}
              locale={locale}
              tone="accent"
              {...(hourly ? { labelOf: hourLabel } : {})}
            />
            <DailyBars
              title={t(
                hourly ? 'analytics_api_aud_chart_signins_hour' : 'analytics_api_aud_chart_signins_day',
              )}
              days={data.series.map((s) => ({ date: s.key, value: s.signIns }))}
              format={n}
              locale={locale}
              {...(hourly ? { labelOf: hourLabel } : {})}
            />
          </div>

          <div className="min-w-0">
            <h3 className="font-heading text-base font-extrabold text-ink">
              {t('analytics_api_aud_roles_title')}
            </h3>
            <p className="mt-1 max-w-prose text-xs text-muted">{t('analytics_api_aud_sign_in_note')}</p>
            <DataTable
              caption={t('analytics_api_aud_roles_title')}
              columns={[
                { label: t('analytics_api_aud_col_role') },
                { label: t('analytics_api_aud_sign_ins'), numeric: true },
                { label: t('analytics_api_aud_col_people'), numeric: true },
              ]}
              rows={data.signInsByRole.map((r) => [
                t(`analytics_api_aud_role_${r.role}`),
                n(r.signIns),
                n(r.users),
              ])}
              empty={t('analytics_api_aud_empty')}
            />
          </div>

          <div className="grid min-w-0 gap-6 lg:grid-cols-2">
            <div className="min-w-0">
              <h3 className="font-heading text-base font-extrabold text-ink">
                {t('analytics_api_aud_top_pages')}
              </h3>
              <DataTable
                caption={t('analytics_api_aud_top_pages')}
                columns={[
                  { label: t('analytics_api_aud_col_page') },
                  { label: t('analytics_api_aud_col_views'), numeric: true },
                  { label: g('col_visitors'), numeric: true },
                ]}
                rows={data.topPages.map((p) => [
                  <span key="p" dir="ltr" className="break-all">
                    {p.path}
                  </span>,
                  n(p.views),
                  n(p.visitors),
                ])}
                empty={t('analytics_api_aud_empty')}
              />
            </div>
            <div className="min-w-0">
              <h3 className="font-heading text-base font-extrabold text-ink">
                {t('analytics_api_aud_sources')}
              </h3>
              <DataTable
                caption={t('analytics_api_aud_sources')}
                columns={[
                  { label: t('analytics_api_aud_col_source') },
                  { label: g('col_visitors'), numeric: true },
                ]}
                rows={data.sources.map((s) => [
                  <span key="s">
                    {g(`source_${s.group}`)}
                    {' · '}
                    {s.source === null ? (
                      t('analytics_api_aud_source_none')
                    ) : (
                      <span dir="ltr">{s.source}</span>
                    )}
                  </span>,
                  n(s.visitors),
                ])}
                empty={t('analytics_api_aud_empty')}
              />
            </div>
          </div>
          <p className="text-xs text-muted">{t('analytics_api_aud_top_note')}</p>
        </div>
      )}
    </section>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string | undefined }) {
  return (
    <div className="min-w-0 rounded-card border border-line p-3 min-[400px]:p-4">
      <dt className="text-sm break-words text-muted">{label}</dt>
      <dd className="mt-1 font-heading text-xl font-extrabold break-words text-ink tabular-nums min-[400px]:text-2xl">
        {value}
      </dd>
      {sub ? <dd className="mt-1 text-xs text-muted">{sub}</dd> : null}
    </div>
  );
}
