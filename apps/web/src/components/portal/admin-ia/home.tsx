'use client';

import { ArrowRight, Inbox } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import type { AdminSection } from '@/lib/sections';
import { SECTION_ICON } from '../admin-console';
import { adminCard } from '../admin-ui';
import { useNow } from '../use-now';
import { compactRupees } from './compact-number';
import { ageText, useBadges, useQueues, type QueueCount } from './queues';
import { partHref } from './sub-sections';
import { ADMIN_TREE } from './trees';

/**
 * Admin Home (spec 08 "Admin shell"): what needs a person now as ranked rows (oldest first when the source knows the
 * age, else the biggest queue), what is in progress as small counts, the day's order value, and one card per workspace
 * with its waiting count. Every row opens the part of the section that holds the work (`?tab=`). Queues the staff
 * member cannot read are absent from the data, so they never show.
 */
export function AdminHome({ allowed }: { allowed: readonly AdminSection[] }) {
  const t = useTranslations('portal');
  const s = useTranslations('adminShell');
  const locale = useLocale();
  const prefix = locale === 'hi' ? '/hi' : '';
  const now = useNow();
  const { queues, valuePaise, feed } = useQueues();
  const badges = useBadges();
  const label = (q: QueueCount) => (q.labelKey === 'queue_roadside' ? s('queue_roadside') : t(q.labelKey));
  const visible = queues.filter((q) => allowed.includes(q.section));
  const attention = visible
    .filter((q) => q.kind === 'attention' && q.count > 0)
    .sort((a, b) => (a.oldestAt ?? Infinity) - (b.oldestAt ?? Infinity) || b.count - a.count);
  const progress = visible.filter((q) => q.kind === 'progress' && q.count > 0);

  return (
    <section aria-labelledby="admin-page-title" className="space-y-6 pt-4">
      <div>
        <h3 className="mb-2 font-heading text-lg font-extrabold text-ink">{s('needsAttention')}</h3>
        {attention.length === 0 ? (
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
                      href={partHref(prefix, f.section, f.tab)}
                      className="press flex min-h-14 items-center gap-3 py-2 hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus"
                    >
                      <Icon aria-hidden="true" className="size-5 shrink-0 text-muted" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold text-ink">{f.code}</span>
                        <span className="block truncate text-sm text-muted">
                          {t(`nav_${f.section}`)}
                          {f.kind ? ` · ${f.kind}` : ''}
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

      {progress.length > 0 || valuePaise !== null ? (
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
            {valuePaise !== null && allowed.includes('orders') ? (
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
