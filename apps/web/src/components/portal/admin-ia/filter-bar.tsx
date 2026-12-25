'use client';

import { Search, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { filterBarStands, LIST_FITS, listRows, matchesFilter } from './list-filter';
import { useSubSections } from './sub-sections';

/**
 * The interim filter row of the screens without a filter of their own: a text filter over the rows of the shown part, the
 * active filter as a removable chip with "Clear all", how many match, and "Show all". It stands only while the list has more
 * rows than the founder's window shows (`LIST_FITS`; 2026-12-25: a search box and a bare number stood over five rows). It filters
 * what the page already lists; it adds no query to the API.
 */
export function FilterBar() {
  const s = useTranslations('adminShell');
  const { active } = useSubSections();
  const [query, setQuery] = useState('');
  const [counts, setCounts] = useState({ total: 0, shown: 0 });
  const [all, setAll] = useState(false);

  useEffect(() => {
    setQuery('');
    setAll(false);
  }, [active]);

  useEffect(() => {
    const root = document.querySelector<HTMLElement>('[data-portal-section]');
    if (!root) return;
    let frame = 0;
    const apply = () => {
      frame = 0;
      const rows = listRows(root);
      let shown = 0;
      const paged = !all && query === '' && rows.length > LIST_FITS + 3;
      // The row the address leads to (`#application-…` from Home) is shown wherever it stands.
      const wanted = document.getElementById(window.location.hash.slice(1));
      for (const row of rows) {
        const hit =
          matchesFilter(row.textContent, query) &&
          (!(paged && shown >= LIST_FITS) || (wanted !== null && row.contains(wanted)));
        row.style.display = hit ? '' : 'none';
        if (hit) shown += 1;
      }
      setCounts((c) => (c.total === rows.length && c.shown === shown ? c : { total: rows.length, shown }));
    };
    const observer = new MutationObserver(() => {
      if (frame === 0) frame = requestAnimationFrame(apply);
    });
    observer.observe(root, { childList: true, subtree: true });
    apply();
    return () => {
      observer.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
      for (const row of listRows(root)) row.style.display = '';
    };
  }, [query, active, all]);

  if (!filterBarStands(counts.total, query)) return null;
  return (
    <div data-filter-row className="flex flex-wrap items-center gap-2 pb-2">
      <label className="relative block min-w-0 flex-1 basis-56 tab:max-w-sm">
        <span className="sr-only">{s('filterLabel')}</span>
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
          }}
          placeholder={s('filterPlaceholder')}
          className="min-h-11 w-full rounded-input border border-input-border bg-surface pr-3 pl-9 text-[15px] text-ink placeholder:text-muted"
        />
      </label>
      {query ? (
        <>
          <span className="inline-flex min-h-11 items-center gap-1 rounded-pill bg-pill px-3 text-sm font-bold text-ink">
            {query}
            <button
              type="button"
              aria-label={s('clearAll')}
              onClick={() => {
                setQuery('');
              }}
              className="inline-grid size-6 place-items-center rounded-full hover:bg-surface"
            >
              <X aria-hidden="true" className="size-3.5" />
            </button>
          </span>
          <button
            type="button"
            onClick={() => {
              setQuery('');
            }}
            data-consistency-exempt="list toolbar controls are chips and text links, not action buttons"
            className="press min-h-11 rounded-button px-2 text-sm font-bold text-accent-soft-text underline-offset-2 hover:underline"
          >
            {s('clearAll')}
          </button>
          <span role="status" className="text-sm text-muted tabular-nums">
            {counts.shown === 0
              ? s('noMatch')
              : `${s('showing')} ${String(counts.shown)} ${s('of')} ${String(counts.total)}`}
          </span>
        </>
      ) : null}
      {!all && query === '' && counts.total > counts.shown ? (
        <button
          type="button"
          data-consistency-exempt="the show-all chip is a view toggle, a different component from the page action buttons"
          onClick={() => {
            setAll(true);
          }}
          className="press ml-auto min-h-11 rounded-button border border-input-border px-3 text-sm font-bold text-ink hover:bg-pill"
        >
          {s('showMore')} ({counts.total - counts.shown})
        </button>
      ) : null}
    </div>
  );
}
