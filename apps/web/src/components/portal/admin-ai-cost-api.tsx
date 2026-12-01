'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useState } from 'react';
import { AI_FEATURES, AiUsageView, type AiUsageTotals } from '@mechdost/shared/ai-usage';
import { adminApi } from '@/lib/admin-api';
import { AI_PERIODS, featureRows, formatCost, formatCount, type AiPeriod } from '@/lib/admin-ai-view';
import { formatDate } from '@/lib/format';
import { ApiError } from './api-list-state';
import { portalQuiet } from './portal-styles';
import {
  AdminSkeleton,
  EmptyState,
  adminCard,
  adminNum,
  adminTableClass,
  adminTd,
  adminTh,
} from './admin-ui';

type State = { kind: 'loading' } | { kind: 'failed'; code: string } | { kind: 'ready'; data: AiUsageView };

const busyClass = 'aria-disabled:cursor-wait aria-disabled:opacity-60';

/**
 * Admin → AI usage & cost (founder 2026-12-01; spec 08): what the AI features cost today, this week and this month
 * (IST), from `GET /v1/admin/ai-usage`. Three tiles, one table for the chosen period, a 31-day bar chart (inline
 * SVG, with a table of the values beside it) and the assistant's daily caps. Costs are estimates (token counts times
 * the price table). Read-only: no primary action.
 */
export function AdminAiCostApi() {
  const t = useTranslations('adminAiCost');
  const tp = useTranslations('portal');
  const locale = useLocale();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [period, setPeriod] = useState<AiPeriod>('today');
  const [retrying, setRetrying] = useState(false);

  const load = useCallback(async () => {
    const res = await adminApi(locale, '/admin/ai-usage', AiUsageView);
    setState(res.ok ? { kind: 'ready', data: res.data } : { kind: 'failed', code: res.code });
  }, [locale]);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.kind === 'loading') {
    return (
      <div aria-busy="true">
        <AdminSkeleton rows={4} rowClass="h-24" label={t('loading')} />
      </div>
    );
  }

  if (state.kind === 'failed') {
    return (
      <div className={`${adminCard} flex flex-wrap items-center gap-3`}>
        <ApiError code={state.code} />
        <button
          type="button"
          aria-disabled={retrying}
          onClick={() => {
            if (retrying) return;
            setRetrying(true);
            void load().finally(() => {
              setRetrying(false);
            });
          }}
          className={`${portalQuiet} ${busyClass}`}
        >
          {tp('api_retry')}
        </button>
      </div>
    );
  }

  const { data } = state;
  const noCalls = data.month.total.calls === 0;
  const chosen = data[period];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 tab:grid-cols-3">
        {AI_PERIODS.map((p) => (
          <Tile
            key={p}
            title={t(`tile_${p}`)}
            from={
              p === 'today'
                ? t('tile_from_today', { date: formatDate(data[p].from, locale) })
                : t('tile_from_since', { date: formatDate(data[p].from, locale) })
            }
            total={data[p].total}
          />
        ))}
      </div>

      {noCalls ? (
        <EmptyState title={t('empty_title')} hint={t('empty_body')} />
      ) : (
        <FeatureTable period={period} onPeriod={setPeriod} totals={chosen} locale={locale} />
      )}

      <Chart daily={data.daily} locale={locale} />

      <div className="grid gap-4 desk:grid-cols-2">
        <section className={adminCard} aria-labelledby="ai-caps-h">
          <h3 id="ai-caps-h" className="font-heading text-base font-extrabold text-ink">
            {t('caps_title')}
          </h3>
          <dl className="mt-2 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-muted">{t('caps_cost')}</dt>
              <dd className="font-heading text-lg font-extrabold text-ink tabular-nums">
                {formatCost(data.caps.assistantDailyCostCapPaise)}
              </dd>
            </div>
            <div>
              <dt className="text-muted">{t('caps_messages')}</dt>
              <dd className="font-heading text-lg font-extrabold text-ink tabular-nums">
                {formatCount(data.caps.assistantDailyMessages, locale)}
              </dd>
            </div>
          </dl>
          <p className="mt-2 text-sm text-muted">{t('caps_hint')}</p>
          <Link
            href={`${locale === 'hi' ? '/hi' : ''}/admin/settings`}
            data-track="admin_ai_cost_caps_edit"
            className={`${portalQuiet} mt-3`}
          >
            {t('caps_edit')}
          </Link>
        </section>
      </div>

      <p className="text-xs text-muted">{t('footnote', { rate: data.inrPerUsd })}</p>
    </div>
  );
}

function Tile({ title, from, total }: { title: string; from: string; total: AiUsageTotals }) {
  const t = useTranslations('adminAiCost');
  return (
    <div className={adminCard}>
      <p className="text-sm font-bold text-muted">{title}</p>
      <p className="mt-1 font-heading text-2xl font-extrabold text-ink tabular-nums">
        {formatCost(total.costPaise)}
      </p>
      <p className="mt-1 text-sm text-ink tabular-nums">{t('tile_calls', { count: total.calls })}</p>
      <p className="text-xs text-muted">{from}</p>
    </div>
  );
}

function FeatureTable({
  period,
  onPeriod,
  totals,
  locale,
}: {
  period: AiPeriod;
  onPeriod: (p: AiPeriod) => void;
  totals: { total: AiUsageTotals; byFeature: (AiUsageTotals & { feature: (typeof AI_FEATURES)[number] })[] };
  locale: string;
}) {
  const t = useTranslations('adminAiCost');
  const id = useId();
  const rows = featureRows(AI_FEATURES, totals.byFeature);
  const n = (v: number) => formatCount(v, locale);
  return (
    <section className={`${adminCard} min-w-0`} aria-labelledby={`${id}-h`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id={`${id}-h`} className="font-heading text-base font-extrabold text-ink">
          {t('by_feature_title', { period: t(`tile_${period}`) })}
        </h3>
        <div role="group" aria-label={t('period_label')} className="flex gap-2">
          {AI_PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={p === period}
              data-track="admin_ai_cost_period"
              onClick={() => {
                onPeriod(p);
              }}
              className={`${portalQuiet} aria-pressed:border-accent-button aria-pressed:bg-accent-soft aria-pressed:text-accent-soft-text`}
            >
              {t(`tile_${p}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-labelledby={`${id}-h`}>
        <table className={adminTableClass}>
          <thead>
            <tr>
              <th scope="col" className={adminTh}>
                {t('col_feature')}
              </th>
              <th scope="col" className={`${adminTh} ${adminNum}`}>
                {t('col_calls')}
              </th>
              <th scope="col" className={`${adminTh} ${adminNum}`}>
                {t('col_input')}
              </th>
              <th scope="col" className={`${adminTh} ${adminNum}`}>
                {t('col_cache_read')}
              </th>
              <th scope="col" className={`${adminTh} ${adminNum}`}>
                {t('col_cache_write')}
              </th>
              <th scope="col" className={`${adminTh} ${adminNum}`}>
                {t('col_output')}
              </th>
              <th scope="col" className={`${adminTh} ${adminNum}`}>
                {t('col_cost')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ feature, row }) => (
              <tr key={feature}>
                <th scope="row" className={`${adminTd} font-bold`}>
                  {t(`feature_${feature}`)}
                </th>
                <td className={`${adminTd} ${adminNum}`}>{n(row?.calls ?? 0)}</td>
                <td className={`${adminTd} ${adminNum}`}>{n(row?.inputTokens ?? 0)}</td>
                <td className={`${adminTd} ${adminNum}`}>{n(row?.cacheReadTokens ?? 0)}</td>
                <td className={`${adminTd} ${adminNum}`}>{n(row?.cacheWriteTokens ?? 0)}</td>
                <td className={`${adminTd} ${adminNum}`}>{n(row?.outputTokens ?? 0)}</td>
                <td className={`${adminTd} ${adminNum}`}>{formatCost(row?.costPaise ?? 0)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" className={`${adminTd} font-extrabold`}>
                {t('row_total')}
              </th>
              <td className={`${adminTd} ${adminNum} font-extrabold`}>{n(totals.total.calls)}</td>
              <td className={`${adminTd} ${adminNum} font-extrabold`}>{n(totals.total.inputTokens)}</td>
              <td className={`${adminTd} ${adminNum} font-extrabold`}>{n(totals.total.cacheReadTokens)}</td>
              <td className={`${adminTd} ${adminNum} font-extrabold`}>{n(totals.total.cacheWriteTokens)}</td>
              <td className={`${adminTd} ${adminNum} font-extrabold`}>{n(totals.total.outputTokens)}</td>
              <td className={`${adminTd} ${adminNum} font-extrabold`}>
                {formatCost(totals.total.costPaise)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

/** Bars of the 31 days, one series, so the heading names it (no legend); the numbers are in the table below. */
function Chart({ daily, locale }: { daily: AiUsageView['daily']; locale: string }) {
  const t = useTranslations('adminAiCost');
  const id = useId();
  const first = daily[0];
  const last = daily.at(-1);
  const max = daily.reduce(
    (m, d) => (d.costPaise > m.costPaise ? d : m),
    daily[0] ?? { day: '', costPaise: 0, calls: 0 },
  );
  const total = daily.reduce((s, d) => s + d.costPaise, 0);
  if (!first || !last) return null;
  const W = 620;
  const H = 120;
  const slot = W / daily.length;
  const barW = Math.max(2, slot - 4);
  const top = Math.max(max.costPaise, 1);
  return (
    <section className={`${adminCard} min-w-0`} aria-labelledby={`${id}-h`}>
      <h3 id={`${id}-h`} className="font-heading text-base font-extrabold text-ink">
        {t('chart_title')}
      </h3>
      {total === 0 ? (
        <p className="mt-2 text-sm text-muted">{t('chart_none')}</p>
      ) : (
        <svg
          role="img"
          aria-label={t('chart_label', {
            from: formatDate(first.day, locale),
            to: formatDate(last.day, locale),
            maxDay: formatDate(max.day, locale),
            max: formatCost(max.costPaise),
            total: formatCost(total),
          })}
          viewBox={`0 0 ${String(W)} ${String(H)}`}
          className="mt-3 h-32 w-full text-info"
          preserveAspectRatio="none"
        >
          <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} stroke="currentColor" strokeOpacity="0.4" />
          {daily.map((d, i) => {
            const h = d.costPaise === 0 ? 0 : Math.max(2, Math.round((d.costPaise / top) * (H - 6)));
            return (
              <rect
                key={d.day}
                x={Math.round(i * slot + 2)}
                y={H - 1 - h}
                width={barW}
                height={h}
                rx="2"
                fill="currentColor"
              >
                <title>{`${formatDate(d.day, locale)}: ${formatCost(d.costPaise)}`}</title>
              </rect>
            );
          })}
        </svg>
      )}
      <details className="mt-2 text-sm">
        <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-button font-bold text-ink focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus">
          {t('chart_table')}
        </summary>
        <div className="max-h-72 overflow-auto" tabIndex={0} role="region" aria-label={t('chart_table')}>
          <table className={adminTableClass}>
            <thead>
              <tr>
                <th scope="col" className={adminTh}>
                  {t('day_col')}
                </th>
                <th scope="col" className={`${adminTh} ${adminNum}`}>
                  {t('calls_col')}
                </th>
                <th scope="col" className={`${adminTh} ${adminNum}`}>
                  {t('cost_col')}
                </th>
              </tr>
            </thead>
            <tbody>
              {[...daily].reverse().map((d) => (
                <tr key={d.day}>
                  <td className={adminTd}>{formatDate(d.day, locale)}</td>
                  <td className={`${adminTd} ${adminNum}`}>{formatCount(d.calls, locale)}</td>
                  <td className={`${adminTd} ${adminNum}`}>{formatCost(d.costPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
