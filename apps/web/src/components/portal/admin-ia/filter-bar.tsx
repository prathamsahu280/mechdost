'use client';

import { Search, X } from 'lucide-react';
import { useLocale } from 'next-intl';
import { useEffect, useState } from 'react';
import { setCalm, setCompact, useCalm, useCompact } from './calm';
import { ui as copy } from './copy';
import { listRows, matchesFilter } from './list-filter';
import { useSubSections } from './sub-sections';

/** Rows at which a list gets a filter bar: shorter lists are read at a glance. */
const MIN_ROWS = 4;
/** Longer lists show this many rows and a "Show all" button (load more instead of an endless page). */
const PAGE_ROWS = 8;

/**
 * The page's filter row (page anatomy, part 2): a text filter over the rows of the shown part, the result count, the
 * active filter as a removable chip with "Clear all", and the "Details" switch of calm mode. The row appears only when
 * the list is long enough to need it. It filters what the page already lists; it adds no query to the API.
 */
export function FilterBar({ toggleOnly = false }: { toggleOnly?: boolean }) {
  const locale = useLocale();
  const calm = useCalm();
  const { active } = useSubSections();
  const [query, setQuery] = useState('');
  const [counts, setCounts] = useState({ total: 0, shown: 0 });
  const [all, setAll] = useState(false);
  const compact = useCompact();

  useEffect(() => {
    setQuery('');
    setAll(false);
  }, [active]);

  useEffect(() => {
    const root = document.querySelector<HTMLElement>('[data-portal-section]');
    if (!root || toggleOnly) return;
    let frame = 0;
    const apply = () => {
      frame = 0;
      const rows = listRows(root);
      let shown = 0;
      const paged = !all && query === '' && rows.length > PAGE_ROWS + 3;
      for (const row of rows) {
        const hit = matchesFilter(row.textContent, query) && !(paged && shown >= PAGE_ROWS);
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
  }, [query, active, toggleOnly, all]);

  const showBar = !toggleOnly && (counts.total >= MIN_ROWS || query !== '');
  return (
    <div className="flex flex-wrap items-center gap-2 pb-2">
      {showBar ? (
        <>
          <label className="relative block min-w-0 flex-1 basis-56 tab:max-w-sm">
            <span className="sr-only">{copy('filterLabel', locale)}</span>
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
              placeholder={copy('filterPlaceholder', locale)}
              className="min-h-11 w-full rounded-input border border-input-border bg-surface pr-3 pl-9 text-[15px] text-ink placeholder:text-muted"
            />
          </label>
          {query ? (
            <>
              <span className="inline-flex min-h-9 items-center gap-1 rounded-pill bg-pill px-3 text-sm font-bold text-ink">
                {query}
                <button
                  type="button"
                  aria-label={copy('clearAll', locale)}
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
                className="press min-h-9 rounded-button px-2 text-sm font-bold text-accent-soft-text underline-offset-2 hover:underline"
              >
                {copy('clearAll', locale)}
              </button>
              <span role="status" className="text-sm text-muted tabular-nums">
                {counts.shown === 0
                  ? copy('noMatch', locale)
                  : `${copy('showing', locale)} ${String(counts.shown)} ${copy('of', locale)} ${String(counts.total)}`}
              </span>
            </>
          ) : (
            <span className="text-sm text-muted tabular-nums">{counts.total}</span>
          )}
        </>
      ) : null}
      {!toggleOnly && !all && query === '' && counts.total > counts.shown ? (
        <button
          type="button"
          onClick={() => {
            setAll(true);
          }}
          className="press ml-auto min-h-9 rounded-button border border-input-border px-3 text-sm font-bold text-ink hover:bg-pill"
        >
          {copy('showMore', locale)} ({counts.total - counts.shown})
        </button>
      ) : null}
      <button
        type="button"
        aria-pressed={compact}
        onClick={() => {
          setCompact(!compact);
        }}
        className={`press inline-flex min-h-9 items-center rounded-button border px-3 text-sm font-bold ${
          compact ? 'border-transparent bg-pill text-ink' : 'border-input-border text-muted hover:bg-pill'
        } ${!toggleOnly && !all && query === '' && counts.total > counts.shown ? '' : 'ml-auto'}`}
      >
        {copy('compact', locale)}
      </button>
      <button
        type="button"
        aria-pressed={!calm}
        onClick={() => {
          setCalm(!calm);
        }}
        className={`press inline-flex min-h-9 items-center rounded-button border px-3 text-sm font-bold focus-visible:outline-3 focus-visible:outline-focus ${
          calm ? 'border-input-border text-muted hover:bg-pill' : 'border-transparent bg-pill text-ink'
        }`}
      >
        {copy('details', locale)}
      </button>
    </div>
  );
}
