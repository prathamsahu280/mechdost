'use client';

import { ArrowRight, Inbox, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import type { Audience } from '@mechdost/shared/admin-audience-api';
import { SUPPORT_TICKET_KINDS, type SupportTicketKind } from '@mechdost/shared/support-api';
import { panelsFor } from '@/lib/admin-nav-permissions';
import { track } from '@/lib/analytics';
import { AUTH_MODE } from '@/lib/auth/mode';
import type { AdminSection } from '@/lib/sections';
import { useAdminAccess } from '@/lib/use-admin-permissions';
import { useTicketLabels } from '../../support/ticket-thread';
import { SECTION_ICON } from '../admin-console';
import { adminCard } from '../admin-ui';
import { portalPrimary } from '../portal-styles';
import { useNow } from '../use-now';
import { compactRupees } from './compact-number';
import { ageText, useBadges, useQueues, useQueuesRetry, type QueueCount } from './queues';
import { homeMode, queueLabel, recordHref, recordName } from './queues-state';
import { partHref } from './sub-sections';
import { ADMIN_TREE } from './trees';

/**
 * Today's visitors, sign-ins and new accounts (founder 2026-12-03), real sign-in only and only for staff whose analytics
 * grant covers every city (the shared access table decides; nobody else fires a 403). Read once per page open.
 */
function useAudienceToday(locale: string): Audience | null {
  const access = useAdminAccess();
  const enabled = AUTH_MODE === 'firebase' && panelsFor('analytics', access).includes('audience');
  const [audience, setAudience] = useState<Audience | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void import('@/lib/admin-analytics-api')
      .then(({ fetchAudience }) => fetchAudience(locale, { range: 'today' }))
      .then((res) => {
        if (live && res.ok) setAudience(res.data);
      });
    track('admin_audience_view', { range: 'today', from: 'overview' });
    return () => {
      live = false;
    };
  }, [locale, enabled]);
  return audience;
}

/** The two queues this Home counts under "In progress"; since 2026-12-25 they wait for a person everywhere else. */
const IN_PROGRESS_HERE: ReadonlySet<string> = new Set(['kpi_applications', 'kpi_reviews', 'kpi_quotes']);
function asBefore(queues: readonly QueueCount[]): QueueCount[] {
  return queues.map((q) => (IN_PROGRESS_HERE.has(q.labelKey) ? { ...q, kind: 'progress' } : q));
}

/**
 * The Home before 2026-12-25, shown while the admin setting `ui.admin_home_today` is off (and in the browser demo). Kept as
 * it was; `home.tsx` chooses.
 *
 * Admin Home (spec 08 "Admin shell"): what needs a person now as ranked rows (oldest first when the source knows the
 * age, else the biggest queue), what is in progress as small counts, the day's order value, and one card per workspace
 * with its waiting count. Every row opens the part of the section that holds the work (`?tab=`). Queues the staff
 * member cannot read are absent from the data, so they never show.
 */
export default function HomeBefore({ allowed }: { allowed: readonly AdminSection[] }) {
  const t = useTranslations('portal');
  const s = useTranslations('adminShell');
  const locale = useLocale();
  const prefix = locale === 'hi' ? '/hi' : '';
  const now = useNow();
  const live = useQueues();
  const state = { ...live, queues: asBefore(live.queues) };
  const { queues, valuePaise, feed } = state;
  const retry = useQueuesRetry();
  const mode = homeMode(state, allowed);
  const audience = useAudienceToday(locale);
  const ticketLabels = useTicketLabels();
  /** The feed's short fact in words: a PIN code, or a ticket kind. Other codes are shown by their section only. */
  const kindText = (f: { section: AdminSection; tab?: string; kind: string | null }): string | null => {
    if (f.kind === null) return null;
    if (f.section === 'orders') return `${t('orders_colPin')} ${f.kind}`;
    if (f.section === 'support' && (SUPPORT_TICKET_KINDS as readonly string[]).includes(f.kind))
      return ticketLabels.kind(f.kind as SupportTicketKind);
    if (f.section === 'partners') return s(f.tab === 'changes' ? 'part_changes' : 'queue_finish');
    return null;
  };
  const badges = useBadges();
  const label = (q: QueueCount) => queueLabel(q.labelKey, t, s);
  const visible = queues.filter((q) => allowed.includes(q.section));
  const attention = visible
    .filter((q) => q.kind === 'attention' && q.count > 0)
    .sort((a, b) => (a.oldestAt ?? Infinity) - (b.oldestAt ?? Infinity) || b.count - a.count);
  const progress = visible.filter((q) => q.kind === 'progress' && q.count > 0);

  return (
    <section aria-labelledby="admin-page-title" className="space-y-6 pt-4">
      <div>
        <h3 className="mb-2 font-heading text-lg font-extrabold text-ink">{s('needsAttention')}</h3>
        {state.stale ? (
          <p role="status" className="mb-2 text-sm font-bold text-warning">
            {s('homeStale')}
          </p>
        ) : null}
        {mode === 'loading' ? (
          <div role="status" className="space-y-2">
            <span className="sr-only">{s('homeLoading')}</span>
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton h-16 rounded-card" aria-hidden="true" />
            ))}
          </div>
        ) : mode === 'failed' ? (
          <div role="alert" className={`${adminCard} space-y-3`}>
            <p className="flex items-start gap-2 text-sm font-bold text-error">
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
              {s('homeLoadFailed')}
            </p>
            <button type="button" className={portalPrimary} onClick={retry}>
              {s('homeRetry')}
            </button>
          </div>
        ) : mode === 'no-queues' ? (
          <div className={`${adminCard} space-y-1`}>
            <p className="font-bold text-ink">{s('noQueuesTitle')}</p>
            <p className="text-sm text-muted">{s('noQueuesBody')}</p>
          </div>
        ) : mode === 'all-clear' ? (
          <div className={`${adminCard} flex flex-wrap items-center gap-4`}>
            <span className="grid size-11 place-items-center rounded-tile bg-success-bg text-success">
              <Inbox aria-hidden="true" className="size-6" />
            </span>
            <div className="min-w-0 flex-1 basis-60">
              <p className="font-bold text-ink">{s('allClear')}</p>
              <p className="text-sm text-muted">{s('allClearBody')}</p>
            </div>
            {allowed.includes('orders') ? (
              <Link
                href={partHref(prefix, 'orders')}
                className="press inline-flex min-h-11 items-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover"
              >
                {t('nav_orders')}
              </Link>
            ) : null}
          </div>
        ) : (
          <ul className="space-y-2">
            {attention.map((q) => {
              const Icon = SECTION_ICON[q.section];
              return (
                <li key={q.labelKey}>
                  <Link
                    href={partHref(prefix, q.section, q.tab)}
                    className="press group flex min-h-16 items-center gap-4 rounded-card border border-warning-line bg-warning-bg p-3 tab:p-4 hover:shadow-card-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-tile bg-surface text-warning">
                      <Icon aria-hidden="true" className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold text-ink [overflow-wrap:anywhere]">{label(q)}</span>
                      {q.oldestAt ? (
                        <span className="block text-sm text-muted">
                          {s('oldest')}: {ageText(q.oldestAt, now, locale)}
                        </span>
                      ) : null}
                    </span>
                    <span className="font-heading text-2xl font-extrabold text-warning tabular-nums">
                      {q.count}
                    </span>
                    <ArrowRight aria-hidden="true" className="size-5 shrink-0 text-accent-button" />
                    <span className="sr-only">{s('open')}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {state.feedFailed && state.status === 'ok' ? (
        <p role="status" className="text-sm text-muted">
          {s('homeFeedFailed')}
        </p>
      ) : null}

      {feed.length > 0 ? (
        <div>
          <h3 className="mb-2 font-heading text-lg font-extrabold text-ink">{s('workFeed')}</h3>
          <ul className={`${adminCard} divide-y divide-line !py-1`}>
            {feed
              .filter((f) => allowed.includes(f.section))
              .slice(0, 8)
              .map((f) => {
                const Icon = SECTION_ICON[f.section];
                return (
                  <li key={`${f.section}-${f.code}`}>
                    <Link
                      href={recordHref(prefix, f)}
                      className="press flex min-h-14 items-center gap-3 py-2 hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus"
                    >
                      <Icon aria-hidden="true" className="size-5 shrink-0 text-muted" />
                      <span className="min-w-0 flex-1">
                        <span
                          data-user-content={f.section === 'partners' ? true : undefined}
                          className="block font-bold text-ink [overflow-wrap:anywhere]"
                        >
                          {recordName(f) ?? t(`nav_${f.section}`)}
                        </span>
                        <span className="block text-sm text-muted">
                          {t(`nav_${f.section}`)}
                          {kindText(f) ? ` · ${kindText(f)}` : ''}
                          {f.amountPaise !== null ? ` · ${compactRupees(f.amountPaise)}` : ''}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs text-muted">{ageText(f.at, now, locale)}</span>
                      <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-accent-button" />
                    </Link>
                  </li>
                );
              })}
          </ul>
        </div>
      ) : null}

      {progress.length > 0 || valuePaise !== null || audience !== null ? (
        <div>
          <h3 className="mb-2 font-heading text-lg font-extrabold text-ink">{s('inProgress')}</h3>
          <ul className="grid grid-cols-2 gap-3 tab:grid-cols-3 xl:grid-cols-5">
            {progress.map((q) => (
              <li key={q.labelKey}>
                <Link
                  href={partHref(prefix, q.section, q.tab)}
                  className={`${adminCard} press block h-full hover:shadow-card-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus`}
                >
                  <span className="block font-heading text-2xl font-extrabold text-ink tabular-nums">
                    {q.count}
                  </span>
                  <span className="block text-sm text-muted">{label(q)}</span>
                </Link>
              </li>
            ))}
            {valuePaise !== null && (allowed.includes('orders') || allowed.includes('analytics')) ? (
              <li>
                <Link
                  href={partHref(prefix, allowed.includes('analytics') ? 'analytics' : 'orders')}
                  className={`${adminCard} press block h-full bg-success-bg hover:shadow-card-hover`}
                >
                  <span className="block font-heading text-2xl font-extrabold text-success tabular-nums">
                    {compactRupees(valuePaise)}
                  </span>
                  <span className="block text-sm text-muted">{t('kpi_value')}</span>
                </Link>
              </li>
            ) : null}
            {audience
              ? (
                  [
                    ['analytics_api_aud_today_visitors', audience.totals.visitors],
                    ['analytics_api_aud_today_sign_ins', audience.totals.signIns],
                    ['analytics_api_aud_today_sign_ups', audience.totals.signUps],
                  ] as const
                ).map(([key, n]) => (
                  <li key={key}>
                    <Link
                      href={partHref(prefix, 'analytics')}
                      className={`${adminCard} press block h-full hover:shadow-card-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus`}
                    >
                      <span className="block font-heading text-2xl font-extrabold text-ink tabular-nums">
                        {n}
                      </span>
                      <span className="block text-sm text-muted">{t(key)}</span>
                    </Link>
                  </li>
                ))
              : null}
          </ul>
        </div>
      ) : null}

      <div>
        <h3 className="mb-2 font-heading text-lg font-extrabold text-ink">{s('workspaces')}</h3>
        <ul className="grid gap-3 tab:grid-cols-2 xl:grid-cols-3">
          {ADMIN_TREE.filter((g) => g.id !== 'b_home').map((g) => {
            const secs = g.sections.filter((x) => allowed.includes(x));
            const first = secs[0];
            if (!first) return null;
            const n = secs.reduce((sum, x) => sum + (badges[x] ?? 0), 0);
            return (
              <li key={g.id}>
                <Link
                  href={partHref(prefix, first)}
                  className={`${adminCard} press flex min-h-14 items-center justify-between gap-3 hover:shadow-card-hover focus-visible:outline-3 focus-visible:outline-focus`}
                >
                  <span className="font-bold text-ink">{s(`group_${g.id}`)}</span>
                  {n > 0 ? (
                    <span className="rounded-pill bg-warning-bg px-2 text-xs font-bold text-warning tabular-nums">
                      {n}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
