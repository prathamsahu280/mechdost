'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { AdminSection } from '@/lib/sections';
import { ACTIONS_SLOT_ID, ADMIN_PAGE_TITLE_ID } from '../admin-page-header';
import { useQueues } from './counts';
import { ui as copy } from './copy';
import type { AdminUi } from './mode';
import { FilterBar } from './filter-bar';
import { useSubSections } from './sub-sections';

/**
 * The one section header of both options (replaces `AdminPageHeader` while a proposal is on): title, one line of
 * purpose, the waiting counts of this section as chips, the single primary action in the same slot as today, and the
 * section's parts as one tab row. Sticky under the top bar so the title, the action and the parts stay in reach on a
 * long page. Same heading id and action slot as today's header, so nothing that points at them breaks.
 */
export function IaSectionHeader({ section, ui }: { section: AdminSection; ui: Exclude<AdminUi, 'off'> }) {
  const t = useTranslations('portal');
  const locale = useLocale();
  const { queues } = useQueues();
  const { items, active, select } = useSubSections();
  const chips = queues.filter((q) => q.section === section && q.count > 0);
  return (
    <header
      data-admin-header
      className={`${ui === 'a' ? 'sticky top-14 z-20' : 'nav:sticky nav:top-14 nav:z-20'} -mx-3 border-b border-line-card bg-bg px-3 pt-1 tab:-mx-5 tab:px-5`}
    >
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2 pb-2">
        <div className="min-w-0 flex-1 basis-64">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2
              id={ADMIN_PAGE_TITLE_ID}
              className="font-heading text-xl leading-tight font-extrabold [overflow-wrap:anywhere] text-ink tab:text-2xl"
            >
              {section === 'overview'
                ? copy(ui === 'a' ? 'todayTitle' : 'commandCentre', locale)
                : t(`nav_${section}`)}
            </h2>
            {chips.map((q) => (
              <span
                key={q.labelKey}
                className={`rounded-pill px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                  q.kind === 'attention' ? 'bg-warning-bg text-warning' : 'bg-info-bg text-info'
                }`}
              >
                {q.count} {t(q.labelKey)}
              </span>
            ))}
          </div>
          <p className="mt-0.5 max-w-2xl text-sm text-muted">{t(`adminHeader_${section}`)}</p>
        </div>
        <div id={ACTIONS_SLOT_ID} className="flex flex-wrap items-center gap-2 empty:hidden" />
      </div>
      {items.length >= 2 ? (
        <nav aria-label={copy('onThisPage', locale)} className={ui === 'b' ? 'nav:hidden' : ''}>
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
                  {i.count !== null ? (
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
      {section === 'overview' ? null : <FilterBar toggleOnly={section === 'settings'} />}
    </header>
  );
}
