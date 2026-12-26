'use client';

import { ArrowDown, ArrowUp, Equal, TrendingUp } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { AnalyticsDashboard } from '@mechdost/shared/admin-analytics-api';
import type { Audience } from '@mechdost/shared/admin-audience-api';
import { resolveAnalyticsRange } from '@mechdost/shared/analytics-range';
import { istDateString } from '@mechdost/shared/time';
import {
  beforeName,
  changeOf,
  glanceCharts,
  glanceFigures,
  glanceOrder,
  previousRange,
  rangeDays,
  WIDEST_DAYS,
  type GlanceChart,
  type GlanceFigure,
  type GlanceFigureId,
  type GlanceSection,
} from '@/lib/admin-analytics-glance';
import {
  ANALYTICS_TABS,
  analyticsPreset,
  audienceRequestFor,
  audienceViewed,
  durationParts,
  formatCount,
  funnelRows,
  localName,
  matchPreset,
  presetFromAddress,
  rangeLabel,
  reasonLabelKey,
  sharePercent,
  TAB_SHOWS,
  type AnalyticsPreset,
  type AnalyticsTab,
} from '@/lib/admin-analytics-view';
import { track } from '@/lib/analytics';
import { askedKey, useAnswerFor } from '@/lib/answer-for';
import { commonErrorKey, type CommonErrorKey } from '@/lib/api-error-key';
import { formatPrice, formatTimeIst } from '@/lib/format';
import { useAdminPanels } from '@/lib/use-admin-permissions';
import { IconTile } from '../ui/icon-tile';
import { compactRupees } from './admin-ia/compact-number';
import { SectionTabs } from './admin-ia/header-tabs';
import { replaceParam, useTabParam } from './admin-ia/sub-sections';
import { AnalyticsSection, Facts, RankedBars, TableCard } from './admin-analytics-parts';
import { AnalyticsRangeBar, type RangeDraft } from './admin-analytics-range';
import { DailyBars, DataTable } from './analytics-charts';
import { adminCard } from './admin-ui';
import { portalPrimary } from './portal-styles';

const WorkshopsTab = lazy(() =>
  import('./admin-workshop-analytics-api').then((m) => ({ default: m.AdminWorkshopAnalyticsApi })),
);
const GrowthTab = lazy(() => import('./admin-growth-api').then((m) => ({ default: m.AdminGrowthApi })));
const LinksTab = lazy(() => import('./admin-links-api').then((m) => ({ default: m.AdminLinksApi })));
const WhatsappTab = lazy(() => import('./admin-whatsapp-api').then((m) => ({ default: m.AdminWhatsappApi })));

type LoadError = CommonErrorKey | 'analytics_api_err_timeout';
interface Reports {
  dashboard: AnalyticsDashboard | null;
  audience: Audience | null;
  /** The visits were asked for as well (the Workshops tab reads the dashboard alone, for its cities). */
  whole: boolean;
  visitsFailed: boolean;
  /** When the older of the two was read. */
  readAt: number | null;
}
const NOTHING: Reports = {
  dashboard: null,
  audience: null,
  whole: false,
  visitsFailed: false,
  readAt: null,
};

/**
 * The two reports of the Overview for the chosen days, then the same two for as many days before (founder 2026-12-25: a number
 * says little without the one before). The days before come second and only add the change, so the figures never wait for them.
 */
function useReports(query: RangeDraft, siteWide: boolean, wanted: boolean, compared: boolean) {
  const locale = useLocale();
  const key = askedKey(query);
  const now = useAnswerFor<Reports, LoadError>(key);
  const before = useAnswerFor<Reports, never>(key);
  const [loading, setLoading] = useState(true);
  const { answered } = now;
  const { answered: answeredBefore } = before;
  const seq = useRef(0);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    setLoading(true);
    const api = await import('@/lib/admin-analytics-api');
    const ask = (q: RangeDraft) =>
      Promise.all([
        api.fetchAnalyticsDashboard(locale, q),
        siteWide && compared ? api.fetchAudience(locale, audienceRequestFor(q, new Date())) : null,
      ]);
    const [d, a] = await ask(query);
    if (mine !== seq.current) return;
    setLoading(false);
    if (!d.ok) {
      // A report over its 10 s budget (503 QUERY_TIMEOUT): say what helps, not a generic failure.
      answered(key, null, d.code === 'QUERY_TIMEOUT' ? 'analytics_api_err_timeout' : commonErrorKey(d.code));
      return;
    }
    answered(key, {
      dashboard: d.data,
      audience: a?.ok ? a.data : null,
      whole: compared,
      visitsFailed: a !== null && !a.ok,
      readAt: Math.min(d.readAt, a?.readAt ?? d.readAt),
    });
    if (!compared) return;
    const [db, ab] = await ask({ ...query, ...previousRange(query) });
    if (mine !== seq.current) return;
    answeredBefore(key, {
      ...NOTHING,
      dashboard: db.ok ? db.data : null,
      audience: ab?.ok ? ab.data : null,
      whole: true,
    });
  }, [locale, query, key, siteWide, compared, answered, answeredBefore]);

  useEffect(() => {
    if (wanted) void load();
  }, [load, wanted]);
  return {
    now: now.data ?? NOTHING,
    before: before.data ?? NOTHING,
    error: now.error,
    loading,
    load,
    // The choice of a city stays while its numbers are on the way.
    cities: now.last?.dashboard?.cities ?? [],
  };
}

/**
 * Admin → Analytics at a glance (spec 08 "Analytics at a glance"; founder 2026-12-25, on a window of 1280 x 575). Under the title: the
 * five tabs, and in the same row as the title the one date control. Then four figures with their change, one chart, and below it
 * what has something to say, in the order of the data. Tabs and presets have an address (`?tab=links`, `?range=today`).
 */
export function AdminAnalyticsGlance() {
  const w = useTranslations('workshopAnalytics');
  const locale = useLocale();
  const panels = useAdminPanels('analytics');
  const siteWide = panels.includes('audience');
  const mayOpen = {
    overview: true,
    workshops: true,
    growth: panels.includes('growth'),
    links: panels.includes('links'),
    whatsapp: panels.includes('whatsapp'),
  };
  const tabs = ANALYTICS_TABS.filter((id) => mayOpen[id]);
  const [chosen, setTab] = useTabParam<AnalyticsTab>(tabs);
  const tab = chosen ?? 'overview';
  const asked = presetFromAddress(useSearchParams().get('range'));
  const [query, setQuery] = useState<RangeDraft>(() => ({
    city: null,
    ...analyticsPreset(asked ?? 30, new Date()),
  }));
  const [rangeError, setRangeError] = useState(false);
  const overview = tab === 'overview';
  const reports = useReports(query, siteWide, TAB_SHOWS[tab].dashboard, overview);

  // The address names another preset while the page is open (the search, a figure on Home): show those days.
  useEffect(() => {
    if (asked === null) return;
    const days = analyticsPreset(asked, new Date());
    setRangeError(false);
    setQuery((q) => (q.from === days.from && q.to === days.to ? q : { ...q, ...days }));
  }, [asked]);

  function apply(next: RangeDraft): boolean {
    const check = resolveAnalyticsRange({ from: next.from, to: next.to }, new Date());
    setRangeError(!check.ok);
    if (!check.ok) return false;
    setQuery(next);
    // A preset stays in the address; own dates have none, so an older one must not come back with the page.
    const preset = matchPreset(next, new Date());
    replaceParam('range', preset === null ? null : String(preset));
    return true;
  }
  const onPreset = (preset: AnalyticsPreset) => {
    apply({ ...query, ...analyticsPreset(preset, new Date()) });
    const viewed = audienceViewed(tab, siteWide, preset);
    if (viewed) track('admin_audience_view', viewed);
  };
  const widen = () => {
    apply({ ...query, ...analyticsPreset(WIDEST_DAYS, new Date()) });
  };
  const cities = reports.cities.map((c) => ({
    code: c.code,
    name: localName(c, locale),
  }));

  return (
    <section aria-labelledby="admin-page-title" className="space-y-4">
      <SectionTabs
        label={w('admin_tabs')}
        items={tabs.map((id) => ({ id, label: w(`admin_tab_${id}`), track: `admin_analytics_tab_${id}` }))}
        active={tab}
        onSelect={(id) => {
          setTab(id);
          track('admin_analytics_tab', { tab: id });
        }}
      />
      <AnalyticsRangeBar
        active={matchPreset(query, new Date())}
        value={query}
        today={istDateString(new Date())}
        cities={TAB_SHOWS[tab].city ? cities : null}
        invalid={rangeError}
        onPreset={onPreset}
        onApply={apply}
      />
      {overview ? (
        <Overview query={query} siteWide={siteWide} reports={reports} onWiden={widen} />
      ) : (
        <>
          <RangeLine query={query} />
          <Suspense fallback={<div className="skeleton h-64 rounded-card" aria-hidden="true" />}>
            {tab === 'growth' ? <GrowthTab range={query} /> : null}
            {tab === 'links' ? <LinksTab from={query.from} to={query.to} onWiden={widen} /> : null}
            {tab === 'whatsapp' ? <WhatsappTab from={query.from} to={query.to} onWiden={widen} /> : null}
            {tab === 'workshops' ? <WorkshopsTab query={query} /> : null}
          </Suspense>
        </>
      )}
    </section>
  );
}

/** Which days the page shows, in words (founder 2026-12-20). */
function RangeLine({ query, children }: { query: RangeDraft; children?: ReactNode }) {
  const locale = useLocale();
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 text-sm leading-5 text-muted">
      <span data-testid="analytics-range-label" className="font-bold text-ink">
        {rangeLabel(query.from, query.to, locale)}
      </span>
      {children}
    </div>
  );
}

const FIGURE_LABEL = {
  orders: 'analytics_api_kpi_orders',
  value: 'analytics_api_kpi_gmv',
  visitors: 'analytics_api_kpi_visitors',
  accounts: 'analytics_api_aud_sign_ups',
  signIns: 'analytics_api_aud_sign_ins',
  pageViews: 'analytics_api_aud_page_views',
  newCustomers: 'analytics_api_kpi_new',
  bookings: 'analytics_api_kpi_requests',
} as const satisfies Record<GlanceFigureId, string>;
/** "3 fewer", but "₹4.2K less"; a range that ends today is not over yet. */
const LESS = {
  count: { soFar: 'lessSoFar', done: 'less' },
  money: { soFar: 'lessMoneySoFar', done: 'lessMoney' },
} as const;
/** Counted for every city: website visits and accounts carry none. */
const SITE_WIDE: readonly GlanceFigureId[] = ['visitors', 'accounts', 'signIns', 'pageViews'];

function Overview({
  query,
  siteWide,
  reports,
  onWiden,
}: {
  query: RangeDraft;
  siteWide: boolean;
  reports: ReturnType<typeof useReports>;
  onWiden: () => void;
}) {
  const t = useTranslations('portal');
  const g = useTranslations('adminGlance');
  const locale = useLocale();
  const { now, before, error, loading, load } = reports;
  const { visitsFailed } = now;
  const today = istDateString(new Date());
  const figures = glanceFigures(
    {
      dashboard: now.dashboard,
      dashboardBefore: before.dashboard,
      audience: now.audience,
      audienceBefore: before.audience,
    },
    siteWide,
  );
  const past = previousRange(query);
  // Visits that could not be read are not "nothing in these days": they are left out of both lists.
  const { shown, empty } = glanceOrder(now.dashboard, now.audience, siteWide && !visitsFailed);
  const city = now.dashboard?.cities.find((c) => c.code === query.city);
  const first = now.dashboard === null || !now.whole;

  if (error)
    return (
      <div role="alert" className={`${adminCard} space-y-3`}>
        <p className="text-sm font-bold text-error">{t(error)}</p>
        <button
          type="button"
          data-track="admin_analytics_retry"
          className={portalPrimary}
          onClick={() => {
            void load();
          }}
        >
          {t('api_common_retry')}
        </button>
      </div>
    );
  const nothing = !first && !visitsFailed && shown.length === 0;

  return (
    <div data-list-whole aria-busy={loading} className="space-y-4">
      <RangeLine query={query}>
        {city ? <span>{localName(city, locale)}</span> : null}
        <span className="hidden tab:inline">
          {g('comparedWith', { range: rangeLabel(past.from, past.to, locale) })}
        </span>
      </RangeLine>
      <ul data-glance-figures className="grid grid-cols-2 gap-3 nav:grid-cols-4">
        {figures.map((f) => (
          <Figure
            key={f.id}
            figure={f}
            query={query}
            today={today}
            loading={first}
            everyCity={query.city !== null && SITE_WIDE.includes(f.id)}
          />
        ))}
      </ul>
      {visitsFailed ? (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <p className="text-sm font-bold text-error">{g('visitsFailed')}</p>
          <button
            type="button"
            data-track="admin_audience_retry"
            className={portalPrimary}
            onClick={() => {
              void load();
            }}
          >
            {t('api_common_retry')}
          </button>
        </div>
      ) : null}
      {first ? (
        <div role="status">
          <span className="sr-only">{t('api_common_loading')}</span>
          <div className="skeleton h-56 rounded-card" aria-hidden="true" />
        </div>
      ) : nothing ? (
        <div className="rounded-card border border-dashed border-line-card bg-surface p-6 text-center">
          <IconTile glyph={TrendingUp} tone="blue" size="md" className="mx-auto" />
          <p className="mt-3 text-sm font-bold text-ink">{g('emptyTitle')}</p>
          <p className="mt-1 text-sm text-muted">{t('analytics_api_empty')}</p>
          {/* As the empty states of Links and WhatsApp: on to more days, as long as there are more to show. */}
          {rangeDays(query) < WIDEST_DAYS ? (
            <button
              type="button"
              data-track="admin_analytics_widen"
              className={`${portalPrimary} mt-3`}
              onClick={onWiden}
            >
              {g('widen')}
            </button>
          ) : null}
        </div>
      ) : (
        <>
          <Charts reports={now} />
          {shown.map((id) => (
            <SectionOf key={id} id={id} reports={now} />
          ))}
          {empty.length > 0 ? (
            // One sentence instead of empty tables and flat charts. No `<p>`: the console folds long ones away.
            <div data-glance-empty className="text-sm text-muted">
              {g('nothingIn', {
                list: new Intl.ListFormat(locale === 'hi' ? 'hi-IN' : 'en-IN').format(
                  empty.map((id) => t(SECTION_TITLE[id])),
                ),
              })}
            </div>
          ) : null}
          {now.readAt === null ? null : (
            <p className="text-xs text-muted">{g('readAt', { time: formatTimeIst(now.readAt, locale) })}</p>
          )}
        </>
      )}
    </div>
  );
}

function Figure({
  figure: f,
  query,
  today,
  loading,
  everyCity,
}: {
  figure: GlanceFigure;
  query: RangeDraft;
  today: string;
  loading: boolean;
  everyCity: boolean;
}) {
  const t = useTranslations('portal');
  const g = useTranslations('adminGlance');
  const locale = useLocale();
  const text = (n: number) => (f.id === 'value' ? compactRupees(n) : formatCount(n, locale));
  const change = changeOf(f);
  const name = beforeName(query, today);
  const period = g(name.key, { days: formatCount(name.days, locale) });
  // Today is not over: being behind says "so far", and is grey, never red (as on Home).
  const open = query.to === today;
  const Arrow = change?.dir === 'down' ? ArrowDown : change?.dir === 'same' ? Equal : ArrowUp;
  const words = !change
    ? ''
    : change.dir === 'same'
      ? g('same', { period })
      : change.dir === 'new'
        ? g('noneBefore')
        : change.dir === 'up'
          ? g('more', { n: text(change.by), period })
          : g(LESS[f.id === 'value' ? 'money' : 'count'][open ? 'soFar' : 'done'], {
              n: text(change.by),
              period,
            });
  return (
    <li
      data-figure={f.id}
      className="flex min-w-0 flex-col rounded-card border border-line-card bg-surface p-3 shadow-card tab:px-4"
    >
      <span className="text-sm text-muted">
        {t(FIGURE_LABEL[f.id])}
        {everyCity ? ` (${g('everyCity')})` : null}
        <span className="sr-only">: </span>
      </span>
      {f.value === null ? (
        loading ? (
          <span className="skeleton mt-1 h-9 w-20 rounded-tile" aria-hidden="true" />
        ) : (
          <span className="font-heading text-3xl leading-10 font-extrabold text-muted">
            <span aria-hidden="true">{t('analytics_api_none')}</span>
            <span className="sr-only">{g('notKnown')}</span>
          </span>
        )
      ) : (
        <span className="font-heading text-3xl leading-10 font-extrabold text-ink tabular-nums">
          {text(f.value)}
          <span className="sr-only">. </span>
        </span>
      )}
      <span
        // Room for two lines from the start: the change comes after the figure and must not push the chart down.
        className={`flex min-h-10 items-start gap-1 text-xs leading-5 font-bold ${
          change?.dir === 'up' || change?.dir === 'new' ? 'text-success' : 'text-muted'
        }`}
      >
        {change ? (
          <>
            <Arrow aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0">{words}</span>
          </>
        ) : null}
      </span>
    </li>
  );
}

function Charts({ reports: { dashboard, audience } }: { reports: Reports }) {
  const t = useTranslations('portal');
  const g = useTranslations('adminGlance');
  const locale = useLocale();
  const { first, more } = glanceCharts(dashboard, audience);
  if (first === null) return null;
  const n = (v: number) => formatCount(v, locale);
  const hourly = audience?.bucket === 'hour';
  const draw = (id: GlanceChart, lead: boolean) => {
    const perDay = (
      title: string,
      pick: (d: AnalyticsDashboard['daily'][number]) => number,
      money = false,
    ) => (
      <DailyBars
        key={id}
        title={title}
        days={(dashboard?.daily ?? []).map((d) => ({ date: d.date, value: pick(d) }))}
        format={money ? formatPrice : n}
        locale={locale}
        low={lead}
        {...(money ? { tone: 'success' as const } : {})}
      />
    );
    const visits = (
      title: string,
      pick: (s: Audience['series'][number]) => number,
      tone: 'accent' | 'info',
    ) => (
      <DailyBars
        key={id}
        title={title}
        days={(audience?.series ?? []).map((s) => ({ date: s.key, value: pick(s) }))}
        format={n}
        locale={locale}
        tone={tone}
        low={lead}
        {...(hourly
          ? { labelOf: (k: string) => t('analytics_api_aud_hour', { h: k.padStart(2, '0') }) }
          : {})}
      />
    );
    switch (id) {
      case 'orders':
        return perDay(t('analytics_api_chart_orders'), (d) => d.orders);
      case 'value':
        return perDay(t('analytics_api_chart_gmv'), (d) => d.gmvPaise, true);
      case 'bookings':
        return perDay(t('analytics_api_chart_bookings'), (d) => d.bookings);
      case 'visitors':
        return visits(
          t(hourly ? 'analytics_api_aud_chart_visitors_hour' : 'analytics_api_aud_chart_visitors_day'),
          (s) => s.visitors,
          'accent',
        );
      case 'signIns':
        return visits(
          t(hourly ? 'analytics_api_aud_chart_signins_hour' : 'analytics_api_aud_chart_signins_day'),
          (s) => s.signIns,
          'info',
        );
    }
  };
  return (
    <div data-glance-chart className="space-y-3">
      {draw(first, true)}
      {more.length > 0 ? (
        <details>
          <summary
            data-track="admin_analytics_more_charts"
            className="press inline-flex min-h-11 cursor-pointer items-center rounded-button text-sm font-bold text-accent-soft-text underline-offset-2 hover:underline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {g('moreCharts')}
          </summary>
          <div className="mt-2 grid gap-4 xl:grid-cols-2">{more.map((id) => draw(id, false))}</div>
        </details>
      ) : null}
    </div>
  );
}

const SECTION_TITLE = {
  sales: 'analytics_api_section_sales',
  traffic: 'analytics_api_aud_title',
  funnel: 'analytics_api_funnel_title',
  products: 'analytics_api_section_products',
  customers: 'analytics_api_section_customers',
  service: 'analytics_api_section_service',
  shops: 'analytics_api_shops',
  areas: 'analytics_api_areas',
} as const satisfies Record<GlanceSection, string>;

function SectionOf({ id, reports: { dashboard, audience } }: { id: GlanceSection; reports: Reports }) {
  const t = useTranslations('portal');
  const o = useTranslations('order');
  const g = useTranslations('adminGlance');
  const gr = useTranslations('growth');
  const locale = useLocale();
  const n = (v: number) => formatCount(v, locale);
  const none = t('analytics_api_none');
  const pct = (v: number | null) => (v === null ? none : t('analytics_api_percent', { n: v }));
  const duration = (s: number | null) => {
    if (s === null) return none;
    const d = durationParts(s);
    return t(`analytics_api_unit_${d.unit}`, { n: d.value });
  };
  const title = t(SECTION_TITLE[id]);
  const nothingYet = t('analytics_api_table_empty');

  if (id === 'traffic') {
    if (!audience) return null;
    const a = audience.totals;
    return (
      // What a visitor is, once for the whole page: the figure, the chart, the funnel and Growth count the same devices.
      <AnalyticsSection title={title} note={g('visitorNote')}>
        <Facts
          items={[
            {
              label: g('newReturning'),
              value:
                a.newVisitors === null || a.returningVisitors === null
                  ? none
                  : g('newReturningValue', { new: n(a.newVisitors), returning: n(a.returningVisitors) }),
            },
            { label: t('analytics_api_aud_page_views'), value: n(a.pageViews) },
            {
              label: t('analytics_api_aud_sign_ins'),
              value: n(a.signIns),
              sub: t('analytics_api_aud_signed_in_people', { n: n(a.signedInUsers) }),
            },
            {
              label: t('analytics_api_aud_active'),
              value: a.activeUsers === null ? none : n(a.activeUsers),
              ...(a.activeUsers === null
                ? {
                    sub: t(
                      audience.range === 'custom'
                        ? 'analytics_api_aud_active_custom'
                        : 'analytics_api_aud_active_pending',
                    ),
                  }
                : {}),
            },
          ]}
        />
        <div className="grid min-w-0 gap-4 xl:grid-cols-2">
          <RankedBars
            title={t('analytics_api_aud_sources')}
            note={t('analytics_api_aud_top_note')}
            tone="accent"
            format={n}
            empty={t('analytics_api_aud_empty')}
            rows={audience.sources.map((s) => ({
              key: `${s.group}|${s.source ?? ''}`,
              label: (
                <>
                  {gr(`source_${s.group}`)}
                  {s.source === null ? null : (
                    <>
                      {': '}
                      <span dir="ltr">{s.source}</span>
                    </>
                  )}
                </>
              ),
              count: s.visitors,
            }))}
          />
          <RankedBars
            title={t('analytics_api_aud_roles_title')}
            format={n}
            empty={t('analytics_api_aud_empty')}
            rows={audience.signInsByRole.map((r) => ({
              key: r.role,
              label: t(`analytics_api_aud_role_${r.role}`),
              count: r.signIns,
              sub: g('people', { n: n(r.users) }),
            }))}
          />
        </div>
        <TableCard title={t('analytics_api_aud_top_pages')}>
          <DataTable
            caption={t('analytics_api_aud_top_pages')}
            columns={[
              { label: t('analytics_api_aud_col_page') },
              { label: t('analytics_api_aud_col_views'), numeric: true },
              { label: gr('col_visitors'), numeric: true },
            ]}
            rows={audience.topPages.map((p) => [
              <span key="p" lang="en" translate="no" dir="ltr" className="break-all">
                {p.path}
              </span>,
              n(p.views),
              n(p.visitors),
            ])}
            empty={t('analytics_api_aud_empty')}
          />
        </TableCard>
      </AnalyticsSection>
    );
  }
  if (!dashboard) return null;
  const k = dashboard.kpis;
  switch (id) {
    case 'sales':
      return (
        <AnalyticsSection title={title}>
          <Facts
            items={[
              {
                label: t('analytics_api_kpi_aov'),
                value: k.aovPaise === null ? none : formatPrice(k.aovPaise),
              },
              {
                label: t('analytics_api_kpi_cod'),
                value: pct(sharePercent(k.codOrders, k.ordersPlaced)),
                sub: t('analytics_api_sub_cod', { cod: n(k.codOrders), online: n(k.onlineOrders) }),
              },
              {
                label: t('analytics_api_kpi_unpaid'),
                value: n(k.paymentsNotCompleted),
                sub: t('analytics_api_sub_unpaid'),
              },
              {
                label: g('cancelledRejected'),
                value: g('cancelledRejectedValue', { cancelled: n(k.cancelled), rejected: n(k.rejected) }),
                sub: t('analytics_api_sub_parts'),
              },
            ]}
          />
          {k.cancelReasons.length + k.rejectReasons.length > 0 ? (
            <div className="grid min-w-0 gap-4 tab:grid-cols-2">
              <RankedBars
                title={t('analytics_api_reasons_cancel')}
                format={n}
                empty={nothingYet}
                tone="muted"
                rows={k.cancelReasons.map((r) => ({
                  key: r.code,
                  label: o(reasonLabelKey('cancelled', r.code)),
                  count: r.count,
                }))}
              />
              <RankedBars
                title={t('analytics_api_reasons_reject')}
                format={n}
                empty={nothingYet}
                tone="muted"
                rows={k.rejectReasons.map((r) => ({
                  key: r.code,
                  label: o(reasonLabelKey('rejected', r.code)),
                  count: r.count,
                }))}
              />
            </div>
          ) : null}
        </AnalyticsSection>
      );
    case 'funnel':
      return (
        <AnalyticsSection title={title}>
          <div className={adminCard}>
            <ol className="space-y-3">
              {funnelRows(dashboard.funnel).map((row) => (
                <li key={row.step}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                    <span className="font-bold text-ink">{t(`analytics_api_step_${row.step}`)}</span>
                    <span className="text-ink tabular-nums">
                      {n(row.count)}
                      {row.ofPrevious === null ? null : (
                        <span className="ml-2 text-muted">
                          {t('analytics_api_funnel_ofPrevious', { n: row.ofPrevious })}
                        </span>
                      )}
                      {row.morePrevious ? (
                        <span className="ml-2 text-muted">{t('analytics_api_funnel_more')}</span>
                      ) : null}
                    </span>
                  </div>
                  <div aria-hidden="true" className="mt-1 h-2 rounded-pill bg-pill">
                    <div className="h-2 rounded-pill bg-info" style={{ width: `${String(row.width)}%` }} />
                  </div>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-xs text-muted">
              {dashboard.traffic ? t('analytics_api_funnel_note') : t('analytics_api_traffic_hidden')}
            </p>
          </div>
        </AnalyticsSection>
      );
    case 'products':
      return (
        <AnalyticsSection title={title}>
          {dashboard.traffic ? (
            <Facts
              items={[
                { label: t('analytics_api_kpi_sessions'), value: n(dashboard.traffic.sessions) },
                { label: t('analytics_api_kpi_productViews'), value: n(dashboard.traffic.productViews) },
                { label: t('analytics_api_kpi_searches'), value: n(dashboard.traffic.searches) },
              ]}
            />
          ) : null}
          <div className="grid min-w-0 gap-4 xl:grid-cols-2">
            {dashboard.topOrdered.length > 0 ? (
              <TableCard title={t('analytics_api_top_ordered')}>
                <DataTable
                  caption={t('analytics_api_top_ordered')}
                  columns={[
                    { label: t('analytics_api_col_product') },
                    { label: t('analytics_api_col_orders'), numeric: true },
                    { label: t('analytics_api_col_units'), numeric: true },
                  ]}
                  rows={dashboard.topOrdered.map((p) => [localName(p, locale), n(p.orders), n(p.units)])}
                  empty={nothingYet}
                />
              </TableCard>
            ) : null}
            {dashboard.topViewed && dashboard.topViewed.length > 0 ? (
              <TableCard title={t('analytics_api_top_viewed')}>
                <DataTable
                  caption={t('analytics_api_top_viewed')}
                  columns={[
                    { label: t('analytics_api_col_product') },
                    { label: t('analytics_api_col_views'), numeric: true },
                  ]}
                  rows={dashboard.topViewed.map((p) => [localName(p, locale), n(p.views)])}
                  empty={nothingYet}
                />
              </TableCard>
            ) : null}
            {dashboard.topSearches && dashboard.topSearches.length > 0 ? (
              <TableCard title={t('analytics_api_searches')} note={t('analytics_api_searches_note')}>
                <DataTable
                  caption={t('analytics_api_searches')}
                  columns={[
                    { label: t('analytics_api_col_query') },
                    { label: t('analytics_api_col_count'), numeric: true },
                    { label: t('analytics_api_col_match') },
                  ]}
                  rows={dashboard.topSearches.map((s) => [
                    // User-typed text (scrubbed of phone numbers and emails, at least three visitors): shown as typed.
                    <span key="q" lang="und">
                      {s.query}
                    </span>,
                    n(s.count),
                    s.matches ? (
                      t('analytics_api_match_yes')
                    ) : (
                      <span key="m" className="font-bold text-error">
                        {t('analytics_api_match_no')}
                      </span>
                    ),
                  ])}
                  empty={nothingYet}
                />
              </TableCard>
            ) : null}
          </div>
        </AnalyticsSection>
      );
    case 'customers':
      return (
        <AnalyticsSection title={title}>
          <Facts
            items={[
              { label: t('analytics_api_kpi_customers'), value: n(k.customers) },
              {
                label: t('analytics_api_kpi_new'),
                value: n(k.newCustomers),
                sub: t('analytics_api_sub_new'),
              },
              {
                label: t('analytics_api_kpi_repeat'),
                value: n(k.repeatCustomers),
                sub: t('analytics_api_sub_repeat'),
              },
            ]}
          />
        </AnalyticsSection>
      );
    case 'service':
      return (
        <AnalyticsSection title={title}>
          <Facts
            items={[
              { label: t('analytics_api_kpi_requests'), value: n(k.serviceRequests) },
              { label: t('analytics_api_kpi_bookings'), value: n(k.bookingsConfirmed) },
              { label: t('analytics_api_kpi_completed'), value: n(k.bookingsCompleted) },
              { label: t('analytics_api_kpi_bookingsCancelled'), value: n(k.bookingsCancelled) },
            ]}
          />
          {dashboard.workshops.length > 0 ? (
            <TableCard title={t('analytics_api_workshops')}>
              <DataTable
                caption={t('analytics_api_workshops')}
                columns={[
                  { label: t('analytics_api_col_workshop') },
                  { label: t('analytics_api_col_requests'), numeric: true },
                  { label: t('analytics_api_col_confirmed'), numeric: true },
                  { label: t('analytics_api_col_completed'), numeric: true },
                  { label: t('analytics_api_col_cancelled'), numeric: true },
                  { label: t('analytics_api_col_timeToPropose'), numeric: true },
                ]}
                rows={dashboard.workshops.map((x) => [
                  localName(x, locale),
                  n(x.requests),
                  n(x.confirmed),
                  n(x.completed),
                  n(x.cancelled),
                  duration(x.medianMinutesToPropose === null ? null : x.medianMinutesToPropose * 60),
                ])}
                empty={nothingYet}
              />
            </TableCard>
          ) : null}
        </AnalyticsSection>
      );
    case 'shops':
      return (
        <AnalyticsSection title={title}>
          <Facts
            items={[
              {
                label: t('analytics_api_kpi_acceptance'),
                value: pct(sharePercent(k.offersAccepted, k.offersAnswered)),
                sub: t('analytics_api_sub_acceptance', {
                  accepted: n(k.offersAccepted),
                  answered: n(k.offersAnswered),
                }),
              },
              { label: t('analytics_api_kpi_timeToAccept'), value: duration(k.medianSecondsToAccept) },
            ]}
          />
          {dashboard.shops.length > 0 ? (
            <div className={`${adminCard} min-w-0`}>
              <DataTable
                caption={t('analytics_api_shops')}
                columns={[
                  { label: t('analytics_api_col_shop') },
                  { label: t('analytics_api_col_offers'), numeric: true },
                  { label: t('analytics_api_col_accepted'), numeric: true },
                  { label: t('analytics_api_col_declined'), numeric: true },
                  { label: t('analytics_api_col_expired'), numeric: true },
                  { label: t('analytics_api_col_timeToAccept'), numeric: true },
                ]}
                rows={dashboard.shops.map((s) => [
                  localName(s, locale),
                  n(s.offers),
                  n(s.accepted),
                  n(s.declined),
                  n(s.expired),
                  duration(s.medianSecondsToAccept),
                ])}
                empty={nothingYet}
              />
            </div>
          ) : null}
        </AnalyticsSection>
      );
    case 'areas':
      return (
        <AnalyticsSection title={title}>
          <div className={`${adminCard} min-w-0`}>
            <DataTable
              caption={t('analytics_api_areas')}
              columns={[
                { label: t('analytics_api_col_pin') },
                { label: t('analytics_api_col_area') },
                { label: t('analytics_api_col_orders'), numeric: true },
                { label: t('analytics_api_col_bookings'), numeric: true },
              ]}
              rows={dashboard.areas.map((a) => [
                a.pincode,
                (locale === 'hi' ? (a.localityHi ?? a.locality) : a.locality) ?? none,
                n(a.orders),
                n(a.bookings),
              ])}
              empty={nothingYet}
            />
          </div>
        </AnalyticsSection>
      );
  }
}
