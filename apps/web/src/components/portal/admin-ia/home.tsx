'use client';

import { ArrowRight, Inbox, TriangleAlert } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { SUPPORT_TICKET_KINDS, type SupportTicketKind } from '@mechdost/shared/support-api';
import type { AdminSection } from '@/lib/sections';
import { useTicketLabels } from '../../support/ticket-thread';
import { SECTION_ICON } from '../admin-console';
import { ADMIN_PAGE_TITLE_ID } from '../admin-page-header';
import { adminCard } from '../admin-ui';
import { portalPrimary } from '../portal-styles';
import { useNow } from '../use-now';
import { compactRupees } from './compact-number';
import { TodayStrip } from './home-today';
import { ageText, useBadges, useQueues, useQueuesRetry, type QueueCount } from './queues';
import { homeMode, queueLabel, recordHref, recordName, type FeedEntry } from './queues-state';
import { partHref } from './sub-sections';
import { ADMIN_TREE } from './trees';

/** The Home before 2026-12-25: loaded only while the admin setting `ui.admin_home_today` is off, and in the demo. */
const HomeBefore = dynamic(() => import('./home-before'), {
  ssr: false,
  loading: () => <div className="skeleton mt-4 h-96 rounded-card" aria-hidden="true" />,
});

export function AdminHome({ allowed }: { allowed: readonly AdminSection[] }) {
  const { homeToday } = useQueues();
  if (homeToday === null) return <HomeUnknown />;
  return homeToday ? <HomeNow allowed={allowed} /> : <HomeBefore allowed={allowed} />;
}

/**
 * Before the first answer nobody knows which Home the admin setting asks for, so neither is drawn, and no report is asked for:
 * grey blocks, or, when the first answer failed, what happened and the one way on.
 */
function HomeUnknown() {
  const s = useTranslations('adminShell');
  const { status } = useQueues();
  const retry = useQueuesRetry();
  if (status === 'failed')
    return (
      <div role="alert" className={`${adminCard} space-y-3`}>
        <p className="flex items-start gap-2 text-sm font-bold text-error">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          {s('homeLoadFailed')}
        </p>
        <button
          type="button"
          className={portalPrimary}
          onClick={() => {
            retry();
            // The button goes with the message: the focus goes to the title of the page, which stays.
            document.getElementById(ADMIN_PAGE_TITLE_ID)?.focus();
          }}
        >
          {s('homeRetry')}
        </button>
      </div>
    );
  return (
    <div role="status" className="space-y-4">
      <span className="sr-only">{s('homeLoading')}</span>
      <div className="skeleton h-48 rounded-card" aria-hidden="true" />
      <div className="grid gap-2 nav:grid-cols-2">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="skeleton h-12 rounded-tile" aria-hidden="true" />
        ))}
      </div>
    </div>
  );
}

const h3 = 'mb-2 font-heading text-lg font-extrabold text-ink';
const FEED_ROWS = 8;

/**
 * Admin Home (spec 08 "Admin shell"; founder 2026-12-25: "finding things; reading the numbers; too many clicks"): today's
 * figures with their seven days, what waits for a person (two columns on a laptop, so the oldest records stand on the same
 * screen), the oldest records, each opening itself, what waits for somebody else, and the workspaces. A queue the staff
 * member cannot read is absent from the data, so it never shows; without analytics there is no strip and no empty space.
 */
function HomeNow({ allowed }: { allowed: readonly AdminSection[] }) {
  const s = useTranslations('adminShell');
  const state = useQueues();
  const visible = state.queues.filter((q) => allowed.includes(q.section));
  // The strip above carries today's orders.
  const progress = visible.filter(
    (q) => q.kind === 'progress' && q.count > 0 && q.labelKey !== 'analytics_api_today_orders',
  );
  const feedGone = state.feedFailed && state.status === 'ok';
  const feed = state.feed.filter((f) => allowed.includes(f.section)).slice(0, FEED_ROWS);
  const waiting = visible.filter((q) => q.kind === 'attention' && q.count > 0);
  return (
    <section aria-labelledby="admin-page-title" className="space-y-4">
      {allowed.includes('analytics') ? <TodayStrip /> : null}
      <Attention allowed={allowed} queues={waiting} />
      <p role="status" className={feedGone ? 'text-sm text-muted' : 'sr-only'}>
        {feedGone ? s('homeFeedFailed') : ''}
      </p>
      {feed.length > 0 ? <Feed rows={feed} /> : null}
      {state.feedPending && waiting.length > 0 ? (
        <div aria-hidden="true" className="skeleton h-28 rounded-card" />
      ) : null}
      {progress.length > 0 ? <Progress queues={progress} /> : null}
      <Workspaces allowed={allowed} />
    </section>
  );
}

function useQueueLabel() {
  const t = useTranslations('portal');
  const s = useTranslations('adminShell');
  return (q: QueueCount) => queueLabel(q.labelKey, t, s);
}
const usePrefix = () => (useLocale() === 'hi' ? '/hi' : '');

/** What needs a person now, in the order of its urgency (`queuesFromOverview`), whatever the numbers are. */
function Attention({ allowed, queues }: { allowed: readonly AdminSection[]; queues: readonly QueueCount[] }) {
  const t = useTranslations('portal');
  const s = useTranslations('adminShell');
  const prefix = usePrefix();
  const label = useQueueLabel();
  const state = useQueues();
  const mode = homeMode(state, allowed);
  return (
    <div>
      <h3 className={h3}>{s('needsAttention')}</h3>
      <p role="status" className={state.stale ? 'mb-2 text-sm font-bold text-warning' : 'sr-only'}>
        {state.stale ? s('homeStale') : ''}
      </p>
      {mode === 'no-queues' ? (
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
        <ul data-home-attention className="grid gap-2 nav:grid-cols-2">
          {queues.map((q) => {
            const Icon = SECTION_ICON[q.section];
            return (
              <li key={q.labelKey} data-queue={q.labelKey} className="min-w-0">
                <Link
                  href={partHref(prefix, q.section, q.tab)}
                  className="press flex h-full min-h-12 items-center gap-3 rounded-tile border border-warning-line bg-warning-bg px-3 py-1.5 hover:shadow-card-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <Icon aria-hidden="true" className="size-5 shrink-0 text-warning" />
                  <span className="min-w-0 flex-1 text-[15px] leading-snug font-bold text-ink [overflow-wrap:anywhere]">
                    {label(q)}
                  </span>
                  <span className="font-heading text-2xl font-extrabold text-warning tabular-nums">
                    {q.count}
                  </span>
                  <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-accent-button" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** The oldest waiting records across the queues; a row opens the record itself. */
function Feed({ rows }: { rows: readonly FeedEntry[] }) {
  const t = useTranslations('portal');
  const s = useTranslations('adminShell');
  const locale = useLocale();
  const prefix = usePrefix();
  const now = useNow();
  const ticketLabels = useTicketLabels();
  /** The row's short fact in words: a PIN code, or a ticket kind. Other codes are shown by their section only. */
  const kindText = (f: FeedEntry): string | null => {
    if (f.kind === null) return null;
    if (f.section === 'orders') return `${t('orders_colPin')} ${f.kind}`;
    if (f.section === 'support' && (SUPPORT_TICKET_KINDS as readonly string[]).includes(f.kind))
      return ticketLabels.kind(f.kind as SupportTicketKind);
    if (f.section === 'partners') return s(f.tab === 'changes' ? 'part_changes' : 'queue_finish');
    return null;
  };
  return (
    <div data-home-feed>
      <h3 className={h3}>{s('workFeed')}</h3>
      <ul className={`${adminCard} divide-y divide-line !py-1`}>
        {rows.map((f) => {
          const Icon = SECTION_ICON[f.section];
          const facts = [
            t(`nav_${f.section}`),
            kindText(f),
            f.amountPaise === null ? null : compactRupees(f.amountPaise),
          ].filter((x) => x !== null);
          return (
            <li key={`${f.section}-${f.code}`}>
              <Link
                href={recordHref(prefix, f)}
                className="press flex min-h-11 items-center gap-3 py-1.5 hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus"
              >
                <Icon aria-hidden="true" className="size-5 shrink-0 text-muted" />
                <span className="min-w-0 flex-1 tab:flex tab:items-baseline tab:gap-3">
                  <span
                    data-user-content={f.section === 'partners' ? true : undefined}
                    className="block font-bold text-ink [overflow-wrap:anywhere] tab:w-56 tab:shrink-0"
                  >
                    {recordName(f) ?? t(`nav_${f.section}`)}
                  </span>
                  <span className="block text-sm text-muted tab:truncate">{facts.join(' · ')}</span>
                  <span className="block text-xs text-muted tab:hidden">{ageText(f.at, now, locale)}</span>
                </span>
                <span className="hidden shrink-0 text-xs text-muted tab:inline">
                  {ageText(f.at, now, locale)}
                </span>
                <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-accent-button" />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** What waits for somebody else (a shop, a rider, a customer): counts to know, each in its own quiet box. */
function Progress({ queues }: { queues: readonly QueueCount[] }) {
  const s = useTranslations('adminShell');
  const prefix = usePrefix();
  const label = useQueueLabel();
  return (
    <div>
      <h3 className={h3}>{s('inProgress')}</h3>
      <ul className="grid gap-2 tab:grid-cols-2 xl:grid-cols-3">
        {queues.map((q) => (
          <li key={q.labelKey} className="min-w-0">
            <Link
              href={partHref(prefix, q.section, q.tab)}
              className="press flex h-full min-h-12 items-center gap-3 rounded-card border border-line-card bg-surface px-3 py-1 hover:shadow-card-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <span className="min-w-8 font-heading text-xl font-extrabold text-ink tabular-nums">
                {q.count}
              </span>
              <span className="min-w-0 flex-1 text-sm text-muted">{label(q)}</span>
              <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-accent-button" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Workspaces({ allowed }: { allowed: readonly AdminSection[] }) {
  const s = useTranslations('adminShell');
  const prefix = usePrefix();
  const badges = useBadges();
  return (
    <div>
      <h3 className={h3}>{s('workspaces')}</h3>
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
                className={`${adminCard} press flex min-h-14 items-center justify-between gap-3 !py-3 hover:shadow-card-hover focus-visible:outline-3 focus-visible:outline-focus`}
              >
                <span className="font-bold text-ink">{s(`group_${g.id}`)}</span>
                {n > 0 ? (
                  <span className="rounded-pill bg-warning-bg px-2 text-xs font-bold text-warning tabular-nums">
                    {n}
                    <span className="sr-only"> {s('waiting')}</span>
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
