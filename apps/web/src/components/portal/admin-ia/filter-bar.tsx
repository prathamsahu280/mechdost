'use client';

import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { filterBarStands, LIST_FITS, listRows, matchesFilter } from './list-filter';

/**
 * The interim filter of the screens without one of their own: a text filter over the rows of the shown part, how many match with
 * "Clear all", and "Show all". It stands only while the list has more rows than the founder's window shows (`LIST_FITS`; 2026-12-25:
 * a search box and a bare number stood over five rows), on a laptop in the row of the screen's tabs. It filters what the page
 * already lists; it adds no query to the API. The header gives it a new `key` for every tab, so nothing typed goes with it.
 */
export function FilterBar() {
  const s = useTranslations('adminShell');
  const [query, setQuery] = useState('');
  const [counts, setCounts] = useState({ total: 0, shown: 0 });
  const [all, setAll] = useState(false);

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
  }, [query, all]);

  if (!filterBarStands(counts.total, query)) return null;
  return (
    <div
      data-filter-row
      // Beside tabs the box keeps its place at the right edge while words come and go next to it.
      className="flex flex-wrap items-center gap-2 pb-2 nav:flex-none nav:flex-nowrap nav:pb-0.5 nav:peer-[:not(:empty)]:flex-row-reverse"
    >
      <label className="relative block min-w-0 flex-1 basis-56 tab:max-w-sm nav:w-60 nav:flex-none">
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
          className="min-h-11 w-full rounded-input border border-input-border bg-surface pr-3 pl-9 text-[15px] text-ink placeholder:text-muted nav:pointer-fine:min-h-10"
        />
      </label>
      {query ? (
        <>
          <span role="status" className="text-sm whitespace-nowrap text-muted tabular-nums">
            {counts.shown === 0
              ? s('noMatch')
              : `${s('showing')} ${String(counts.shown)} ${s('of')} ${String(counts.total)}`}
          </span>
          <button
            type="button"
            onClick={() => {
              setQuery('');
            }}
            data-consistency-exempt="list toolbar controls are chips and text links, not action buttons"
            className="press min-h-11 rounded-button px-2 text-sm font-bold whitespace-nowrap text-accent-soft-text underline-offset-2 hover:underline focus-visible:outline-3 focus-visible:outline-focus nav:pointer-fine:min-h-10"
          >
            {s('clearAll')}
          </button>
        </>
      ) : null}
      {!all && query === '' && counts.total > counts.shown ? (
        <button
          type="button"
          data-consistency-exempt="the show-all chip is a view toggle, a different component from the page action buttons"
          onClick={() => {
            setAll(true);
          }}
          className="press min-h-11 rounded-button border border-input-border px-3 text-sm font-bold whitespace-nowrap text-ink hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus nav:pointer-fine:min-h-10"
        >
          {s('showMore')} ({counts.total - counts.shown})
        </button>
      ) : null}
    </div>
  );
}
