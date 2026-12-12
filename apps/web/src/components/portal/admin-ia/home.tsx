'use client';

import { ArrowRight, Inbox } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useApplications } from '@/demo/partner-store';
import { useQuotes } from '@/demo/quote-store';
import { routingState, useOrders, APPLICATION_STAGES } from '@/demo/store';
import { useTickets } from '@/demo/support';
import { compactRupees } from './compact-number';
import type { AdminSection } from '@/lib/sections';
import { SECTION_ICON } from '../admin-console';
import { adminCard } from '../admin-ui';
import { useNow } from '../use-now';
import { ageText, useQueues } from './counts';
import { groupLabel, ui as copy } from './copy';
import { TREE_B } from './trees';
import { useBadges } from './counts';

const secHref = (prefix: string, s: AdminSection) => `${prefix}/admin${s === 'overview' ? '' : `/${s}`}`;

/**
 * Option A home, "Today": the existing queues (the same ten numbers as today's tiles, nothing added) as a ranked list,
 * the ones that need a person first with how long the oldest has waited, then what is in progress. One action per row.
 */
export function HomeA({ allowed }: { allowed: readonly AdminSection[] }) {
  const t = useTranslations('portal');
  const locale = useLocale();
  const prefix = locale === 'hi' ? '/hi' : '';
  const now = useNow();
  const { queues, valuePaise } = useQueues();
  const visible = queues.filter((q) => allowed.includes(q.section));
  const attention = visible
    .filter((q) => q.kind === 'attention' && q.count > 0)
    .sort((a, b) => (a.oldestAt ?? Infinity) - (b.oldestAt ?? Infinity));
  const progress = visible.filter((q) => q.kind === 'progress' && q.count > 0);
  return (
    <section aria-labelledby="admin-page-title" className="space-y-6 pt-4">
      <div>
        <h3 className="mb-2 font-heading text-lg font-extrabold text-ink">
          {copy('needsAttention', locale)}
        </h3>
        {attention.length === 0 ? (
          <div className={`${adminCard} flex flex-wrap items-center gap-4`}>
            <span className="grid size-11 place-items-center rounded-tile bg-success-bg text-success">
              <Inbox aria-hidden="true" className="size-6" />
            </span>
            <div className="min-w-0 flex-1 basis-60">
              <p className="font-bold text-ink">{copy('allClear', locale)}</p>
              <p className="text-sm text-muted">{copy('allClearBody', locale)}</p>
            </div>
            <Link
              href={secHref(prefix, 'orders')}
              className="press inline-flex min-h-11 items-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover"
            >
              {t('nav_orders')}
            </Link>
          </div>
        ) : (
          <ul className="space-y-2">
            {attention.map((q) => {
              const Icon = SECTION_ICON[q.section];
              return (
                <li key={q.labelKey}>
                  <Link
                    href={secHref(prefix, q.section)}
                    className="press group flex min-h-16 items-center gap-4 rounded-card border border-warning-line bg-warning-bg p-3 tab:p-4 hover:shadow-card-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-tile bg-surface text-warning">
                      <Icon aria-hidden="true" className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold text-ink [overflow-wrap:anywhere]">
                        {t(q.labelKey)}
                      </span>
                      {q.oldestAt ? (
                        <span className="block text-sm text-muted">
                          {copy('oldest', locale)}: {ageText(q.oldestAt, now, locale)}
                        </span>
                      ) : null}
                    </span>
                    <span className="font-heading text-2xl font-extrabold text-warning tabular-nums">
                      {q.count}
                    </span>
                    <ArrowRight aria-hidden="true" className="size-5 shrink-0 text-accent-button" />
                    <span className="sr-only">{copy('open', locale)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div>
        <h3 className="mb-2 font-heading text-lg font-extrabold text-ink">{copy('inProgress', locale)}</h3>
        <ul className="grid grid-cols-2 gap-3 tab:grid-cols-3 xl:grid-cols-5">
          {progress.map((q) => (
            <li key={q.labelKey}>
              <Link
                href={secHref(prefix, q.section)}
                className={`${adminCard} press block h-full hover:shadow-card-hover focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus`}
              >
                <span className="block font-heading text-2xl font-extrabold text-ink tabular-nums">
                  {q.count}
                </span>
                <span className="block text-sm text-muted">{t(q.labelKey)}</span>
              </Link>
            </li>
          ))}
          <li>
            <Link
              href={secHref(prefix, 'orders')}
              className={`${adminCard} press block h-full bg-success-bg hover:shadow-card-hover`}
            >
              <span className="block font-heading text-2xl font-extrabold text-success tabular-nums">
                {compactRupees(valuePaise)}
              </span>
              <span className="block text-sm text-muted">{t('kpi_value')}</span>
            </Link>
          </li>
        </ul>
      </div>
    </section>
  );
}

interface FeedItem {
  key: string;
  section: AdminSection;
  title: string;
  detail: string;
  at: number;
}

/**
 * Option B home, "Command centre": a feed of the actual waiting items (an order, a ticket, an application), oldest
 * first, so the admin can see what is waiting and for whom without opening each queue; beside it, the six workspaces
 * with their own counts. The counts and items are the ones the queues already hold.
 */
export function HomeB({ allowed }: { allowed: readonly AdminSection[] }) {
  const t = useTranslations('portal');
  const locale = useLocale();
  const prefix = locale === 'hi' ? '/hi' : '';
  const now = useNow();
  const orders = useOrders();
  const tickets = useTickets();
  const applications = useApplications();
  const quotes = useQuotes();
  const badges = useBadges();
  const { queues, valuePaise } = useQueues();

  const feed: FeedItem[] = [
    ...orders
      .filter((o) => ['needs_routing', 'expired'].includes(routingState(o, now)))
      .map((o) => ({
        key: o.code,
        section: 'orders' as const,
        title: o.code,
        detail: `${o.customer.name} · ${compactRupees(o.totalPaise)} · ${t('kpi_needsRouting')}`,
        at: Date.parse(o.createdAt),
      })),
    ...tickets
      .filter((x) => x.status === 'open' || x.status === 'in_review')
      .map((x) => ({
        key: x.code,
        section: 'support' as const,
        title: x.code,
        detail: `${x.customerName} · ${t('nav_support')}`,
        at: Date.parse(x.createdAt),
      })),
    ...applications
      .filter((a) => !a.rejected && a.stage < APPLICATION_STAGES.length - 1)
      .map((a) => ({
        key: a.code,
        section: 'applications' as const,
        title: a.business || a.name,
        detail: `${a.name} · ${t('nav_applications')}`,
        at: Date.parse(a.createdAt),
      })),
    ...quotes
      .filter((q) => q.status === 'open' || q.status === 'offered')
      .map((q) => ({
        key: q.code,
        section: 'quotes' as const,
        title: q.code,
        detail: `${q.customer.name} · ${t('nav_quotes')}`,
        at: Date.parse(q.createdAt),
      })),
  ]
    .filter((i) => allowed.includes(i.section))
    .sort((a, b) => a.at - b.at)
    .slice(0, 6);

  const stats = queues.filter(
    (q) =>
      q.labelKey === 'kpi_needsRouting' ||
      q.labelKey === 'kpi_awaitingShop' ||
      q.labelKey === 'kpi_confirmed',
  );

  return (
    <section aria-labelledby="admin-page-title" className="space-y-5 pt-4">
      <ul className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {stats.map((q) => (
          <li key={q.labelKey} className={adminCard}>
            <span
              className={`block font-heading text-3xl font-extrabold tabular-nums ${q.kind === 'attention' && q.count > 0 ? 'text-warning' : 'text-ink'}`}
            >
              {q.count}
            </span>
            <span className="block text-sm text-muted">{t(q.labelKey)}</span>
          </li>
        ))}
        <li className={`${adminCard} bg-success-bg`}>
          <span className="block font-heading text-3xl font-extrabold text-success tabular-nums">
            {compactRupees(valuePaise)}
          </span>
          <span className="block text-sm text-muted">{t('kpi_value')}</span>
        </li>
      </ul>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className={adminCard}>
          <h3 className="font-heading text-lg font-extrabold text-ink">{copy('workFeed', locale)}</h3>
          {feed.length === 0 ? (
            <p className="mt-3 text-sm text-muted">{copy('allClearBody', locale)}</p>
          ) : (
            <ul className="mt-2 divide-y divide-line-card">
              {feed.map((i) => {
                const Icon = SECTION_ICON[i.section];
                return (
                  <li key={i.key}>
                    <Link
                      href={secHref(prefix, i.section)}
                      className="press flex min-h-14 items-center gap-3 py-2 hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus"
                    >
                      <Icon aria-hidden="true" className="size-5 shrink-0 text-muted" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold text-ink">{i.title}</span>
                        <span className="block truncate text-sm text-muted">{i.detail}</span>
                      </span>
                      <span className="shrink-0 text-xs text-muted">{ageText(i.at, now, locale)}</span>
                      <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-accent-button" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="space-y-3">
          <h3 className="font-heading text-lg font-extrabold text-ink">{copy('workspaces', locale)}</h3>
          <ul className="grid gap-3 tab:grid-cols-2 xl:grid-cols-1">
            {TREE_B.filter((g) => g.id !== 'b_home').map((g) => {
              const secs = g.sections.filter((s) => allowed.includes(s));
              if (secs.length === 0) return null;
              return (
                <li key={g.id}>
                  <Link
                    href={secHref(prefix, secs[0] ?? 'overview')}
                    className={`${adminCard} press flex min-h-14 items-center justify-between gap-3 hover:shadow-card-hover focus-visible:outline-3 focus-visible:outline-focus`}
                  >
                    <span className="font-bold text-ink">{groupLabel(g.id, locale)}</span>
                    {secs.reduce((n, x) => n + (badges[x] ?? 0), 0) > 0 ? (
                      <span className="rounded-pill bg-warning-bg px-2 text-xs font-bold text-warning tabular-nums">
                        {secs.reduce((n, x) => n + (badges[x] ?? 0), 0)}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}
