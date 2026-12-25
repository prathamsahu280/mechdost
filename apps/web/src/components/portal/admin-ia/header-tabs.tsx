'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PartInfo } from './sub-sections';

/** Where a screen's own tabs stand: in the header, right under the title (`section-header.tsx`). */
export const HEADER_TABS_SLOT_ID = 'admin-header-tabs';
/** Under the tabs: a panel that a control of the header opens in place. */
export const HEADER_PANEL_SLOT_ID = 'admin-header-panel';

export interface TabInfo extends PartInfo {
  /** Click id (`data-track`), when the screen counts its tabs. */
  track?: string;
}

/**
 * The one tab row of the admin (founder 2026-12-25: every screen had its own): a line of names under the title, the open one
 * underlined and dark, never a tick. It scrolls sideways when it is wider than the screen, and the open tab is brought into
 * view. Buttons in a named landmark with `aria-current`, the same as the parts of a section on a phone.
 */
export function HeaderTabs({
  items,
  active,
  onSelect,
  label,
  className = '',
}: {
  items: readonly TabInfo[];
  active: string | null;
  onSelect: (id: string) => void;
  /** Name of the landmark; default "On this page". */
  label?: string;
  className?: string;
}) {
  const s = useTranslations('adminShell');
  const row = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const list = row.current;
    const on = list?.querySelector<HTMLElement>('[aria-current]');
    if (!list || !on) return;
    // Only the row moves, never the page (`scrollIntoView` would scroll both).
    const left = on.offsetLeft - list.offsetLeft;
    if (left < list.scrollLeft || left + on.offsetWidth > list.scrollLeft + list.clientWidth)
      list.scrollLeft = Math.max(0, left - 16);
  }, [active, items.length]);
  return (
    <nav aria-label={label ?? s('onThisPage')} className={className}>
      <ul ref={row} className="no-scrollbar -mb-px flex gap-1 overflow-x-auto">
        {items.map((i) => (
          <li key={i.id} className="shrink-0">
            <button
              type="button"
              data-tab={i.id}
              data-track={i.track}
              aria-current={i.id === active ? 'true' : undefined}
              onClick={() => {
                onSelect(i.id);
              }}
              className={`press inline-flex min-h-11 items-center gap-2 border-b-2 px-3 text-sm font-bold whitespace-nowrap focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus ${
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
  );
}

/**
 * A screen's own tabs (Analytics, Delivery, Bulk quotes, Reviews ...; `useTabParam`), put under the title of the header: seen
 * without scrolling and in reach on a long page. One tab is no choice and gets no row. The tabs stay the screen's: they are
 * not in the side tree (decision 2026-12-25 "Admin: names, search, Home").
 */
export function SectionTabs<T extends string>(props: {
  items: readonly (TabInfo & { id: T })[];
  active: T | null;
  onSelect: (id: T) => void;
  label?: string;
}) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setSlot(document.getElementById(HEADER_TABS_SLOT_ID));
  }, []);
  if (!slot || props.items.length < 2) return null;
  const { items, active, onSelect, label } = props;
  return createPortal(
    <HeaderTabs
      items={items}
      active={active}
      onSelect={(id) => {
        const chosen = items.find((i) => i.id === id);
        if (chosen) onSelect(chosen.id);
      }}
      {...(label ? { label } : {})}
    />,
    slot,
  );
}
