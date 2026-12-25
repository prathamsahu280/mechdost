'use client';

import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { AUTH_MODE } from '@/lib/auth/mode';
import type { AdminSection } from '@/lib/sections';
import { ACTIONS_SLOT_ID, ADMIN_PAGE_TITLE_ID } from '../admin-page-header';
import { DetailsSwitch, FilterBar } from './filter-bar';
import { hasListToFilter, hasOwnListFilters } from './list-filter';
import { useQueues } from './queues';
import { queueLabel } from './queues-state';
import { useSubSections } from './sub-sections';

/**
 * The one section header (spec 08 "Admin shell"): title, one line of purpose, the section's waiting counts as chips,
 * the single primary action in the header slot (`AdminHeaderActions` portals into it), the section's declared parts as
 * one tab row, and the list filter row where the screen has a list. Sticky under the top bar so title, action, tabs and filter stay in reach on a
 * long page. Selected tab = fill and underline, never a tick.
 */
export function AdminSectionHeader({ section }: { section: AdminSection }) {
  const t = useTranslations('portal');
  const s = useTranslations('adminShell');
  const { queues } = useQueues();
  const { items, active, select } = useSubSections();
  const chips = queues.filter((q) => q.section === section && q.count > 0);
  // Settings has its own search; a screen without a list has nothing to filter (`hasListToFilter`).
  const ownFilters = section === 'overview' || hasOwnListFilters(section, AUTH_MODE === 'firebase', active);
  // The Mechanic Network names its places itself (`?section=`).
  const place = useSearchParams().get('section');
  const part = section === 'ustaad' ? place : active;
  const list = hasListToFilter(section, part);
  return (
    <header
      data-admin-header
      className="sticky top-14 z-20 -mx-3 border-b border-line-card bg-bg px-3 pt-1 tab:-mx-5 tab:px-5"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 pb-2">
        <div className="min-w-0 flex-1 basis-64">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2
              id={ADMIN_PAGE_TITLE_ID}
              tabIndex={-1}
              className="rounded-button outline-none focus-visible:outline-3 focus-visible:outline-focus font-heading text-xl leading-tight font-extrabold [overflow-wrap:anywhere] text-ink tab:text-2xl"
            >
              {section === 'overview' ? s('homeTitle') : t(`nav_${section}`)}
            </h2>
            {chips.map((q) => (
              <span
                key={q.labelKey}
                className={`rounded-pill px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                  q.kind === 'attention' ? 'bg-warning-bg text-warning' : 'bg-info-bg text-info'
                }`}
              >
                {q.count} {queueLabel(q.labelKey, t, s)}
              </span>
            ))}
          </div>
          <p className="mt-0.5 max-w-2xl text-sm text-muted">{t(`adminHeader_${section}`)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          {ownFilters || list ? null : <DetailsSwitch />}
          <div id={ACTIONS_SLOT_ID} className="flex flex-wrap items-center gap-2 empty:hidden" />
        </div>
      </div>
      {items.length >= 2 ? (
        <nav aria-label={s('onThisPage')} className="nav:hidden">
          <ul className="no-scrollbar -mb-px flex gap-1 overflow-x-auto">
            {items.map((i) => (
              <li key={i.id} className="shrink-0">
                <button
                  type="button"
                  aria-current={i.id === active ? 'true' : undefined}
                  onClick={() => {
                    select(i.id);
                  }}
                  className={`press inline-flex min-h-11 items-center gap-2 border-b-2 px-3 text-sm font-bold whitespace-nowrap focus-visible:outline-3 focus-visible:outline-focus ${
                    i.id === active
                      ? 'border-accent-button text-ink'
                      : 'border-transparent text-muted hover:text-ink'
                  }`}
                >
                  {i.label}
                  {typeof i.count === 'number' ? (
                    <span
                      className={`rounded-pill px-1.5 text-xs tabular-nums ${
                        i.count > 0 ? 'bg-warning-bg text-warning' : 'bg-pill text-muted'
                      }`}
                    >
                      {i.count}
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      {ownFilters || !list ? null : (
        <FilterBar key={section === 'ustaad' ? part : 'list'} toggleOnly={section === 'settings'} />
      )}
    </header>
  );
}
