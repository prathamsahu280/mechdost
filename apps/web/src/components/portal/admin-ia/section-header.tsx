'use client';

import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { AUTH_MODE } from '@/lib/auth/mode';
import type { AdminSection } from '@/lib/sections';
import { ACTIONS_SLOT_ID, ADMIN_PAGE_TITLE_ID } from '../admin-page-header';
import { FilterBar } from './filter-bar';
import { HeaderMenu, useHeaderMenuClaimed } from './header-menu';
import { useFolded } from './side-fold';
import { TitleSwitch } from './title-switch';
import { HEADER_PANEL_SLOT_ID, HEADER_TABS_SLOT_ID, HeaderTabs } from './header-tabs';
import { hasListToFilter, hasOwnListFilters } from './list-filter';
import { useQueues } from './queues';
import { queueLabel } from './queues-state';
import { useSubSections } from './sub-sections';

/**
 * The one section header (spec 08 "Admin shell" and "Admin usability, stage 2"). On a laptop ONE row: the title, the
 * section's waiting counts as chips, one line of purpose, and on the right the single primary action
 * (`AdminHeaderActions` portals into the slot) with the one "…" menu. Under it the screen's tabs, and a filter row only over a
 * list that is longer than the screen. Made for the founder's window of 1280 x 575 (2026-12-25): the content is to start at
 * 200 px or higher, which `e2e/real/admin-laptop.api.ts` measures. Sticky under the top bar, so title, action and tabs stay in reach.
 */
export function AdminSectionHeader({ section }: { section: AdminSection }) {
  const t = useTranslations('portal');
  const s = useTranslations('adminShell');
  const { queues } = useQueues();
  const { items, active, select } = useSubSections();
  const menuClaimed = useHeaderMenuClaimed();
  const folded = useFolded();
  // Analytics says today's orders itself, in its figures and on Home.
  const chips = queues.filter(
    (q) => q.section === section && q.count > 0 && (q.kind === 'attention' || section !== 'analytics'),
  );
  // The Mechanic Network names its places itself (`?section=`).
  const address = useSearchParams();
  const part = section === 'ustaad' ? address.get('section') : active;
  const list =
    section !== 'overview' &&
    !hasOwnListFilters(section, AUTH_MODE === 'firebase', active) &&
    hasListToFilter(section, part);
  return (
    <header
      data-admin-header
      className="sticky top-14 z-20 -mx-3 border-b border-line-card bg-bg px-3 pt-1 tab:-mx-5 tab:px-5 nav:pt-0"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pb-2 nav:pb-1">
        <div className="flex min-w-0 flex-1 basis-64 flex-wrap items-center gap-x-3 gap-y-1 nav:min-h-11">
          <h2
            id={ADMIN_PAGE_TITLE_ID}
            tabIndex={-1}
            className="rounded-button outline-none focus-visible:outline-3 focus-visible:outline-focus font-heading text-xl leading-tight font-extrabold [overflow-wrap:anywhere] text-ink tab:text-2xl"
          >
            {section === 'overview' ? s('homeTitle') : t(`nav_${section}`)}
          </h2>
          {/* The parts of a section stand in the side tree; with the menu folded the open one is named here, with the others behind it. */}
          {folded && items.length >= 2 ? (
            <div className="hidden nav:block">
              <TitleSwitch
                label={s('onThisPage')}
                current={items.find((i) => i.id === active)?.label ?? s('onThisPage')}
                actions={items
                  .filter((i) => i.id !== active)
                  .map((i) => ({
                    id: i.id,
                    label: i.count ? `${i.label} (${String(i.count)})` : i.label,
                    onSelect: () => {
                      select(i.id);
                    },
                  }))}
              />
            </div>
          ) : null}
          {chips.map((q) => (
            <span
              key={q.labelKey}
              className={`rounded-pill px-2.5 py-0.5 text-xs font-bold whitespace-nowrap tabular-nums ${
                q.kind === 'attention' ? 'bg-warning-bg text-warning' : 'bg-info-bg text-info'
              }`}
            >
              {q.count} {queueLabel(q.labelKey, t, s)}
            </span>
          ))}
          <p
            data-admin-purpose
            className="max-w-2xl min-w-0 basis-full text-sm text-muted nav:line-clamp-2 nav:flex-1 nav:basis-32 nav:text-[13px] nav:leading-[18px]"
          >
            {t(`adminHeader_${section}`)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          <div id={ACTIONS_SLOT_ID} className="flex flex-wrap items-center gap-2 empty:hidden" />
          {menuClaimed || section === 'overview' ? null : <HeaderMenu />}
        </div>
      </div>
      {/* From 1024 px the side tree lists the parts of a section (decision 2026-12-13). */}
      {items.length >= 2 ? (
        <HeaderTabs items={items} active={active} onSelect={select} className="nav:hidden" />
      ) : null}
      {/* The filter of a long list stands in the row of the tabs, not under it: two rows pushed the list out of the window. */}
      <div className="nav:flex nav:items-end nav:gap-4">
        <div id={HEADER_TABS_SLOT_ID} className="peer empty:hidden nav:min-w-0 nav:flex-1" />
        {/* What is typed belongs to the open tab: another tab, another list, an empty box. */}
        {list ? <FilterBar key={[part, address.get('tab'), address.get('view')].join('|')} /> : null}
      </div>
      {/* What a control of the header opens in place (own dates of Analytics); never a window over the page. */}
      <div id={HEADER_PANEL_SLOT_ID} className="empty:hidden" />
    </header>
  );
}
