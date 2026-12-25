'use client';

import { TrendingUp } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { resolveAnalyticsRange } from '@mechdost/shared/analytics-range';
import { GROWTH_GRANULARITIES, type GrowthGranularity } from '@mechdost/shared/growth';
import type { Growth } from '@mechdost/shared/growth-api';
import { track } from '@/lib/analytics';
import { durationParts, formatCount } from '@/lib/admin-analytics-view';
import {
  bpPercent,
  cohortCell,
  GROWTH_PRESETS,
  growthCsv,
  growthIsEmpty,
  growthPresetOf,
  growthRange,
  type GrowthPreset,
  type GrowthQuery,
} from '@/lib/admin-growth-view';
import { DailyBars, DataTable } from './analytics-charts';
import { adminCard } from './admin-ui';
import { AdminToolbar } from './admin-page-header';
import { portalField, portalPrimary, portalQuiet } from './portal-styles';
import { IconTile } from '../ui/icon-tile';

type Funnel = Growth['funnels']['shopping'] | Growth['funnels']['signup'];

/**
 * Admin → Analytics → Growth (founder 2026-12-01; docs/research/startup-analytics.md). Visitors vs sign-ups by day,
 * week or month, engagement, drop-offs, retention cohorts, time metrics, sources and the Mechanic Network — every
 * figure with a one-line "what it means / what to improve". Read from the nightly roll-up through
 * `GET /v1/admin/analytics/growth` (five-minute cache), so opening it never scans raw events. Lazy chunk.
 */
export function AdminGrowthApi({ range }: { range?: { from: string; to: string } }) {
  const t = useTranslations('growth');
  const locale = useLocale();
  const [own, setQuery] = useState<GrowthQuery>(() => ({
    preset: '30d',
    granularity: 'day',
    ...growthRange('30d', new Date()),
  }));
  const from = range?.from;
  const to = range?.to;
  // The page's one date control names the days (2026-12-25); alone (Analytics as it was before) the tab has its own.
  const query = useMemo<GrowthQuery>(
    () =>
      from === undefined || to === undefined
        ? own
        : { granularity: own.granularity, preset: growthPresetOf({ from, to }, new Date()), from, to },
    [own, from, to],
  );
  const [draft, setDraft] = useState({ from: query.from, to: query.to });
  const [rangeError, setRangeError] = useState(false);
  const [data, setData] = useState<Growth | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  const load = useCallback(
    async (q: GrowthQuery) => {
      const mine = ++seq.current;
      setLoading(true);
      const { fetchGrowth } = await import('@/lib/admin-growth-api');
      const res = await fetchGrowth(locale, q);
      if (mine !== seq.current) return;
      setLoading(false);
      setError(!res.ok);
      if (res.ok) setData(res.data);
    },
    [locale],
  );

  useEffect(() => {
    void load(query);
  }, [load, query]);

  function choose(next: GrowthQuery) {
    setQuery(next);
    track('admin_growth_view', { preset: next.preset, granularity: next.granularity });
  }

  function onPreset(preset: GrowthPreset) {
    if (preset === 'custom') {
      setQuery({ ...query, preset });
      return;
    }
    const r = growthRange(preset, new Date());
    setDraft(r);
    setRangeError(false);
    choose({ ...query, preset, ...r });
  }

  function onCustom(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const ok = resolveAnalyticsRange({ from: draft.from, to: draft.to }, new Date()).ok;
    setRangeError(!ok);
    if (ok) choose({ ...query, preset: 'custom', ...draft });
  }

  function onExport() {
    if (!data) return;
    const csv = growthCsv(data, [
      t('col_week'),
      t('chart_visitors'),
      t('col_new_visitors'),
      t('chart_signups'),
      t('kpi_activated'),
      t('kpi_active_users'),
    ]);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `mechdost-growth-${data.range.from}-${data.range.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    track('admin_growth_export', { rows: Math.min(1000, data.series.length) });
  }

  const today = growthRange('today', new Date()).to;
  const pill = (on: boolean) =>
    `press min-h-11 rounded-button px-5 text-sm font-bold ${on ? 'bg-accent-soft text-accent-soft-text' : 'bg-pill text-ink'}`;

  return (
    <div className="min-w-0 space-y-6">
      <div className={range ? 'min-w-0' : `${adminCard} min-w-0 space-y-4`}>
        {range ? null : (
          <>
            <AdminToolbar label={t('filters')}>
              {GROWTH_PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={query.preset === p}
                  data-track={`admin_growth_preset_${p}`}
                  onClick={() => {
                    onPreset(p);
                  }}
                  className={pill(query.preset === p)}
                >
                  {t(`preset_${p}`)}
                </button>
              ))}
            </AdminToolbar>
            {query.preset === 'custom' ? (
              <form onSubmit={onCustom} className="grid gap-3 tab:grid-cols-[1fr_1fr_auto] tab:items-end">
                {(['from', 'to'] as const).map((field) => (
                  <label key={field} className="block text-sm font-bold text-ink">
                    {t(field)}
                    <input
                      type="date"
                      required
                      max={today}
                      value={draft[field]}
                      aria-invalid={rangeError}
                      aria-describedby={rangeError ? 'growth-range-error' : undefined}
                      onChange={(e) => {
                        setDraft({ ...draft, [field]: e.target.value });
                      }}
                      className={portalField}
                    />
                  </label>
                ))}
                <button type="submit" data-track="admin_growth_apply" className={portalPrimary}>
                  {t('apply')}
                </button>
              </form>
            ) : null}
            {rangeError ? (
              <p id="growth-range-error" role="alert" className="text-sm font-bold text-error">
                {t('err_range')}
              </p>
            ) : null}
          </>
        )}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <AdminToolbar label={t('granularity')}>
            {GROWTH_GRANULARITIES.map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={query.granularity === g}
                data-track={`admin_growth_by_${g}`}
                onClick={() => {
                  choose({ ...query, granularity: g });
                }}
                className={pill(query.granularity === g)}
              >
                {t(`gran_${g}`)}
              </button>
            ))}
          </AdminToolbar>
          <button
            type="button"
            disabled={!data}
            data-track="admin_growth_export"
            onClick={onExport}
            className={portalQuiet}
          >
            {t('export')}
          </button>
        </div>
      </div>

      {error && data === null ? (
        <div role="alert" className={`${adminCard} min-w-0 space-y-3`}>
          <p className="text-sm font-bold text-error">{t('err_load')}</p>
          <button
            type="button"
            data-track="admin_growth_retry"
            className={portalPrimary}
            onClick={() => {
              void load(query);
            }}
          >
            {t('retry')}
          </button>
        </div>
      ) : data === null ? (
        <div role="status" className="space-y-3">
          <p className="sr-only">{t('loading')}</p>
          <div className="skeleton h-28 rounded-card" aria-hidden="true" />
          <div className="skeleton h-64 rounded-card" aria-hidden="true" />
        </div>
      ) : (
        <div aria-busy={loading} className={`space-y-8 ${loading ? 'opacity-70' : ''}`}>
          {error ? (
            <p role="alert" className="text-sm font-bold text-error">
              {t('err_load')}
            </p>
          ) : null}
          <GrowthBody data={data} locale={locale} granularity={query.granularity} />
        </div>
      )}
    </div>
  );
}

function GrowthBody({
  data,
  locale,
  granularity,
}: {
  data: Growth;
  locale: string;
  granularity: GrowthGranularity;
}) {
  const t = useTranslations('growth');
  const p = useTranslations('portal');
  const n = (v: number) => formatCount(v, locale);
  const pct = (bp: number | null) => {
    const v = bpPercent(bp);
    return v === null ? p('analytics_api_none') : `${v}%`;
  };
  const dur = (s: number | null) => {
    if (s === null) return p('analytics_api_none');
    const d = durationParts(s);
    return p(`analytics_api_unit_${d.unit}`, { n: d.value });
  };
  const tl = data.tiles;
  const fresh = data.rolledUpTo ? t('fresh', { date: data.rolledUpTo }) : t('fresh_never');

  if (growthIsEmpty(data)) {
    return (
      <div className="rounded-card border border-dashed border-line-card bg-surface p-6 text-center">
        <IconTile glyph={TrendingUp} tone="green" size="md" className="mx-auto" />
        <p className="mt-3 text-sm text-muted">{t('empty')}</p>
        <p className="mt-2 text-xs text-muted">{fresh}</p>
      </div>
    );
  }

  const series = (pick: (s: Growth['series'][number]) => number) =>
    data.series.map((s) => ({ date: s.period, value: pick(s) }));

  return (
    <>
      <div className="space-y-1 text-xs text-muted">
        <p>{fresh}</p>
        {data.includesToday ? <p>{t('fresh_today')}</p> : null}
        <p>{t('consent_note')}</p>
      </div>

      <Section title={t('sec_acquisition')}>
        <Tiles
          items={[
            {
              label: t('kpi_visitors'),
              value: n(tl.visitors),
              hint: tl.visitorsExact ? t('hint_visitors') : t('approx'),
            },
            { label: t('kpi_signups'), value: n(tl.signups), hint: t('hint_signups') },
            { label: t('kpi_conversion'), value: pct(tl.conversionBp), hint: t('hint_conversion') },
            {
              label: t('kpi_new_returning'),
              value: t('value_new_returning', { new: n(tl.newVisitors), returning: n(tl.returningVisitors) }),
              hint: t('hint_new_returning'),
            },
            { label: t('kpi_activated'), value: n(tl.activated), hint: t('hint_activated') },
          ]}
        />
        <div className="grid gap-4 xl:grid-cols-2">
          <div className={`${adminCard} min-w-0`}>
            <DailyBars
              title={t('chart_visitors')}
              days={series((s) => s.visitors)}
              format={n}
              locale={locale}
              tone="accent"
            />
          </div>
          <div className={`${adminCard} min-w-0`}>
            <DailyBars
              title={t('chart_signups')}
              days={series((s) => s.signups)}
              format={n}
              locale={locale}
            />
          </div>
        </div>
        {granularity === 'day' ? null : <p className="text-xs text-muted">{t('funnel_note')}</p>}
      </Section>

      <Section title={t('sec_engagement')}>
        <Tiles
          items={[
            { label: t('kpi_dau'), value: n(tl.dau), hint: t('hint_dau') },
            { label: t('kpi_wau'), value: n(tl.wau), hint: t('hint_wau') },
            { label: t('kpi_mau'), value: n(tl.mau), hint: t('hint_mau') },
            { label: t('kpi_stickiness'), value: pct(tl.stickinessBp), hint: t('hint_stickiness') },
            { label: t('kpi_active_users'), value: n(tl.activeUsers), hint: t('hint_active_users') },
            { label: t('kpi_sessions'), value: n(tl.sessions), hint: t('hint_sessions') },
            {
              label: t('kpi_pages'),
              value:
                tl.pagesPerSessionX100 === null
                  ? p('analytics_api_none')
                  : (tl.pagesPerSessionX100 / 100).toFixed(1),
              hint: t('hint_pages'),
            },
            { label: t('kpi_bounce'), value: pct(tl.bounceBp), hint: t('hint_bounce') },
            {
              label: t('kpi_session_time'),
              value: dur(tl.sessionSecondsP50),
              sub: t('value_session_time', {
                p50: dur(tl.sessionSecondsP50),
                p75: dur(tl.sessionSecondsP75),
              }),
              hint: t('hint_session_time'),
            },
          ]}
        />
      </Section>

      <Section title={t('sec_funnels')}>
        <div className="grid gap-4 xl:grid-cols-2">
          <FunnelCard
            title={t('funnel_shopping')}
            funnel={data.funnels.shopping}
            hint={t('hint_funnel_shopping')}
            n={n}
          />
          <FunnelCard
            title={t('funnel_signup')}
            funnel={data.funnels.signup}
            hint={t('hint_funnel_signup')}
            n={n}
          />
        </div>
        <div className={`${adminCard} min-w-0`}>
          <h4 className="font-bold text-ink">{t('by_device')}</h4>
          <DataTable
            caption={t('by_device')}
            columns={[
              { label: t('col_device') },
              { label: t('col_step_visit'), numeric: true },
              { label: t('col_step_last'), numeric: true },
              { label: t('col_worst') },
            ]}
            rows={data.funnels.shoppingByDevice.map((d) => [
              t(`device_${d.device}`),
              n(d.funnel.steps[0]?.count ?? 0),
              n(d.funnel.steps.at(-1)?.count ?? 0),
              d.funnel.worst ? t(`step_${d.funnel.worst}`) : p('analytics_api_none'),
            ])}
            empty={t('table_empty')}
          />
          <p className="mt-2 text-xs text-muted">{t('funnel_note')}</p>
        </div>
      </Section>

      <Section title={t('sec_retention')}>
        <Tiles
          items={[
            { label: t('kpi_returning'), value: pct(tl.returningBp), hint: t('hint_returning') },
            { label: t('kpi_churn'), value: pct(tl.churnBp), hint: t('hint_churn') },
            { label: t('kpi_repeat'), value: pct(tl.repeatPurchaseBp), hint: t('hint_repeat') },
            {
              label: t('kpi_second_order'),
              value:
                tl.secondOrderDaysP50 === null
                  ? p('analytics_api_none')
                  : t('value_days', { n: n(tl.secondOrderDaysP50) }),
              hint: t('hint_second_order'),
            },
          ]}
        />
        <div className={`${adminCard} min-w-0`}>
          <h4 className="font-bold text-ink">{t('cohorts_title')}</h4>
          <p className="mt-1 max-w-prose text-xs text-muted">{t('cohorts_note')}</p>
          <DataTable
            caption={t('cohorts_title')}
            columns={[
              { label: t('col_week') },
              { label: t('col_new_visitors'), numeric: true },
              { label: t('col_d1'), numeric: true },
              { label: t('col_d7'), numeric: true },
              { label: t('col_d14'), numeric: true },
              { label: t('col_d30'), numeric: true },
              { label: t('col_new_users'), numeric: true },
              { label: t('col_d1'), numeric: true },
              { label: t('col_d7'), numeric: true },
              { label: t('col_d30'), numeric: true },
            ]}
            rows={data.cohorts.map((c) => [
              c.week,
              n(c.visitors.size),
              <Cell key="v1" size={c.visitors.size} bp={c.visitors.d1} />,
              <Cell key="v7" size={c.visitors.size} bp={c.visitors.d7} />,
              <Cell key="v14" size={c.visitors.size} bp={c.visitors.d14} />,
              <Cell key="v30" size={c.visitors.size} bp={c.visitors.d30} />,
              n(c.users.size),
              <Cell key="u1" size={c.users.size} bp={c.users.d1} />,
              <Cell key="u7" size={c.users.size} bp={c.users.d7} />,
              <Cell key="u30" size={c.users.size} bp={c.users.d30} />,
            ])}
            empty={t('table_empty')}
          />
        </div>
      </Section>

      <Section title={t('sec_time')}>
        <Tiles
          items={[
            { label: t('kpi_time_signup'), value: dur(tl.signupSecondsP50), hint: t('hint_time_signup') },
            {
              label: t('kpi_time_activation'),
              value:
                tl.activationHoursP50 === null ? p('analytics_api_none') : dur(tl.activationHoursP50 * 3600),
              hint: t('hint_time_activation'),
            },
            {
              label: t('kpi_time_checkout'),
              value: dur(tl.checkoutSecondsP50),
              hint: t('hint_time_checkout'),
            },
          ]}
        />
        <div className={`${adminCard} min-w-0`}>
          <h4 className="font-bold text-ink">{t('sections_title')}</h4>
          <DataTable
            caption={t('sections_title')}
            columns={[
              { label: t('col_section') },
              { label: t('col_engaged'), numeric: true },
              { label: t('col_views'), numeric: true },
            ]}
            rows={data.breakdowns.section.map((s) => [
              t(`section_${s.key}`),
              dur(s.engagedSecondsP50),
              n(s.views),
            ])}
            empty={t('table_empty')}
          />
        </div>
      </Section>

      <Section title={t('sec_sources')} note={t('hint_sources')}>
        <div className="grid gap-4 xl:grid-cols-2">
          <div className={`${adminCard} min-w-0`}>
            <DataTable
              caption={t('sec_sources')}
              columns={[
                { label: t('col_source') },
                { label: t('col_visitors'), numeric: true },
                { label: t('col_sessions'), numeric: true },
              ]}
              rows={data.breakdowns.source.map((s) => [t(`source_${s.key}`), n(s.visitors), n(s.sessions)])}
              empty={t('table_empty')}
            />
          </div>
          <div className={`${adminCard} min-w-0`}>
            <DataTable
              caption={t('by_device')}
              columns={[
                { label: t('col_device') },
                { label: t('col_visitors'), numeric: true },
                { label: t('col_sessions'), numeric: true },
                { label: t('col_bounces'), numeric: true },
              ]}
              rows={data.breakdowns.device.map((d) => [
                t(`device_${d.key}`),
                n(d.visitors),
                n(d.sessions),
                n(d.bounces),
              ])}
              empty={t('table_empty')}
            />
          </div>
        </div>
      </Section>

      <Section title={t('sec_network')} note={t('hint_network')}>
        <Tiles
          items={[
            { label: t('kpi_members'), value: n(data.network.members) },
            { label: t('kpi_new_members'), value: n(data.network.newMembers) },
            { label: t('kpi_member_dau'), value: n(data.network.memberDau) },
            { label: t('kpi_posts'), value: n(data.network.posts) },
            {
              label: t('kpi_member_retention'),
              value: t('value_pair', { a: pct(data.network.retD7Bp), b: pct(data.network.retD30Bp) }),
            },
          ]}
        />
      </Section>
    </>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="min-w-0 space-y-4">
      <div>
        <h3 className="font-heading text-lg font-extrabold text-ink">{title}</h3>
        {note ? <p className="mt-1 max-w-prose text-sm text-muted">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** Stat tiles; each carries a one-line "what it means / what to improve" (founder 2026-12-01). */
function Tiles({
  items,
}: {
  items: readonly { label: string; value: string; sub?: string; hint?: string }[];
}) {
  return (
    <dl className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 tab:grid-cols-3 xl:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} className={`${adminCard} min-w-0 p-3 min-[400px]:p-4`}>
          <dt className="text-sm break-words text-muted">{item.label}</dt>
          <dd className="mt-1 font-heading text-xl font-extrabold break-words text-ink tabular-nums min-[400px]:text-2xl">
            {item.value}
          </dd>
          {item.sub ? <dd className="mt-1 text-xs text-muted">{item.sub}</dd> : null}
          {item.hint ? <dd className="mt-2 text-xs text-ink">{item.hint}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

function FunnelCard({
  title,
  funnel,
  hint,
  n,
}: {
  title: string;
  funnel: Funnel;
  hint: string;
  n: (v: number) => string;
}) {
  const t = useTranslations('growth');
  const max = Math.max(1, ...funnel.steps.map((s) => s.count));
  return (
    <div className={`${adminCard} min-w-0`}>
      <h4 className="font-bold text-ink">{title}</h4>
      <ol className="mt-3 space-y-3">
        {funnel.steps.map((s) => {
          const worst = funnel.worst === s.step;
          return (
            <li key={s.step}>
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <span className="font-bold text-ink">
                  {t(`step_${s.step}`)}
                  {worst ? (
                    <span aria-hidden="true" className="ml-2 text-error">
                      ▼
                    </span>
                  ) : null}
                </span>
                <span className="text-ink tabular-nums">
                  {n(s.count)}
                  {s.dropBp === null ? null : (
                    <span className={`ml-2 ${worst ? 'font-bold text-error' : 'text-muted'}`}>
                      {t('step_drop', { n: Math.round(s.dropBp / 100) })}
                    </span>
                  )}
                </span>
              </div>
              <div aria-hidden="true" className="mt-1 h-2 rounded-pill bg-pill">
                <div
                  className={`h-2 rounded-pill ${worst ? 'bg-accent-button' : 'bg-info'}`}
                  style={{ width: `${String(Math.round((s.count * 100) / max))}%` }}
                />
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-sm font-bold text-ink">
        {funnel.worst ? t('worst', { step: t(`step_${funnel.worst}`) }) : t('worst_none')}
      </p>
      <p className="mt-1 text-xs text-ink">{hint}</p>
    </div>
  );
}

function Cell({ size, bp }: { size: number; bp: number | null }) {
  const t = useTranslations('growth');
  const c = cohortCell(size, bp);
  if (c.kind === 'young') return <span className="text-muted">{t('too_young')}</span>;
  const v = bpPercent(c.bp) ?? '0';
  return <span className={c.small ? 'text-muted' : 'font-bold'}>{`${v}%`}</span>;
}
