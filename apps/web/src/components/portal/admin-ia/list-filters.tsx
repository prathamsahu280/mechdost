'use client';

import { Search, SlidersHorizontal, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { track } from '@/lib/analytics';
import { FILTER_STORAGE_PREFIX, matchesFilter, parseStoredFilters, storedFilters } from './list-filter';

/**
 * Real list filters (spec 08 "Admin shell", page anatomy part 2). A page passes the filter dimensions it really has
 * (today: yes/no switches such as "outside the delivery area"), the first few show as chips, the rest sit in a closable
 * "More filters" panel; the typed search matches the text the page gives each row. The chip flags are remembered per page
 * in localStorage (`md-admin-filters:<pageKey>`, removed at sign-out); the typed search stays in memory for the visit,
 * never in storage or the URL (it can be a customer's name). Shown as removable chips with Clear all and a result count.
 */
export interface FlagFilter {
  id: string;
  label: string;
}

export interface ListFilterState {
  query: string;
  flags: readonly string[];
}

const EMPTY: ListFilterState = { query: '', flags: [] };
const VISIBLE = 3;

export function useListFilters(pageKey: string, filters: readonly FlagFilter[]) {
  const [state, setState] = useState<ListFilterState>(EMPTY);
  const ids = useMemo(() => filters.map((f) => f.id), [filters]);
  const ready = useRef(false);
  useEffect(() => {
    const saved = parseStoredFilters(window.localStorage.getItem(`${FILTER_STORAGE_PREFIX}${pageKey}`), ids);
    setState((s) => ({ query: s.query, flags: saved.flags }));
    ready.current = true;
  }, [pageKey, ids]);
  useEffect(() => {
    if (!ready.current) return;
    window.localStorage.setItem(`${FILTER_STORAGE_PREFIX}${pageKey}`, storedFilters(state));
  }, [pageKey, state]);
  const setQuery = useCallback((query: string) => {
    setState((s) => ({ ...s, query }));
  }, []);
  const toggle = useCallback(
    (id: string) => {
      track('click', { id: `admin_filter_${pageKey}_${id}`, path: window.location.pathname });
      setState((s) => ({
        ...s,
        flags: s.flags.includes(id) ? s.flags.filter((f) => f !== id) : [...s.flags, id],
      }));
    },
    [pageKey],
  );
  const clear = useCallback(() => {
    setState(EMPTY);
  }, []);
  return { state, setQuery, toggle, clear, active: state.flags.length + (state.query ? 1 : 0) };
}

/** True when the row's text matches the typed search (every word, any order). */
export const rowMatches = (text: string, state: ListFilterState) => matchesFilter(text, state.query);

export function ListFilterBar({
  filters,
  state,
  onQuery,
  onToggle,
  onClear,
  shown,
  total,
  searchId,
  searchLabel,
  searchPlaceholder,
  describedBy,
  hideCount = false,
  note = null,
}: {
  filters: readonly FlagFilter[];
  state: ListFilterState;
  onQuery: (q: string) => void;
  onToggle: (id: string) => void;
  onClear: () => void;
  shown: number;
  total: number;
  /** A section whose search asks the server (Customers) names its own box; the default filters the loaded rows. */
  searchId?: string;
  searchLabel?: string;
  searchPlaceholder?: string;
  /** Ids of help or error text tied to the search box (aria-describedby). */
  describedBy?: string;
  /** The page announces its own result text (a server search): the bar keeps no count of its own. */
  hideCount?: boolean;
  /** What is known about the whole list ("3 waiting, 1 overdue"), at the end of the row while nothing is filtered. */
  note?: string | null;
}) {
  const s = useTranslations('adminShell');
  const panel = useId();
  const [open, setOpen] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const visible = filters.slice(0, VISIBLE);
  const more = filters.slice(VISIBLE);
  const active = filters.filter((f) => state.flags.includes(f.id));
  const folded = active.filter((f) => !visible.includes(f));
  const used = active.length > 0 || state.query !== '';
  const chip = (on: boolean) =>
    `press inline-flex min-h-11 shrink-0 items-center rounded-pill border px-3 whitespace-nowrap text-sm font-bold focus-visible:outline-3 focus-visible:outline-focus ${
      on
        ? 'border-accent-button bg-accent-soft text-accent-soft-text'
        : 'border-input-border text-ink hover:bg-pill'
    }`;
  return (
    <div role="search" aria-label={s('filtersLabel')} className="space-y-2 nav:mb-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative block min-w-0 flex-1 basis-full tab:basis-56 tab:max-w-sm nav:basis-36">
          <span className="sr-only">{searchLabel ?? s('filterLabel')}</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
          />
          <input
            ref={search}
            id={searchId}
            name="q"
            autoComplete="off"
            spellCheck={false}
            aria-describedby={describedBy}
            type="search"
            value={state.query}
            onChange={(e) => {
              onQuery(e.target.value);
            }}
            placeholder={searchPlaceholder ?? s('filterPlaceholder')}
            className="min-h-11 w-full rounded-input border border-input-border bg-surface pr-3 pl-9 text-[15px] text-ink placeholder:text-muted"
          />
        </label>
        {/* Phones: the chips are one sideways row, so the first card stays in view (founder: minimal scrolling). */}
        <div className="no-scrollbar -m-1 flex max-w-full min-w-0 gap-2 overflow-x-auto p-1 tab:flex-wrap tab:overflow-visible">
          {visible.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={state.flags.includes(f.id)}
              data-consistency-exempt="filter chips are toggles, not action buttons"
              onClick={() => {
                onToggle(f.id);
              }}
              className={chip(state.flags.includes(f.id))}
            >
              {f.label}
            </button>
          ))}
          {more.length > 0 ? (
            <button
              ref={moreButton}
              data-consistency-exempt="filter chips are toggles, not action buttons"
              type="button"
              aria-expanded={open}
              aria-controls={panel}
              onClick={() => {
                setOpen((o) => !o);
              }}
              className={`${chip(false)} gap-1.5`}
            >
              <SlidersHorizontal aria-hidden="true" className="size-4" />
              {s('moreFilters')}
            </button>
          ) : null}
        </div>
        {used ? (
          <button
            type="button"
            onClick={() => {
              onClear();
              search.current?.focus();
            }}
            data-consistency-exempt="list toolbar controls are chips and text links, not action buttons"
            className="press min-h-11 rounded-button px-2 text-sm font-bold text-accent-soft-text underline-offset-2 hover:underline focus-visible:outline-3 focus-visible:outline-focus"
          >
            {s('clearAll')}
          </button>
        ) : null}
        {hideCount ? null : (
          <span
            role="status"
            className={used ? 'text-sm whitespace-nowrap text-muted tabular-nums' : 'sr-only'}
          >
            {used
              ? shown === 0
                ? s('noMatch')
                : `${s('showing')} ${String(shown)} ${s('of')} ${String(total)}`
              : ''}
          </span>
        )}
        {note && !used ? <p className="ml-auto text-sm text-muted">{note}</p> : null}
      </div>
      {open && more.length > 0 ? (
        <div
          id={panel}
          role="group"
          aria-label={s('moreFilters')}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
              moreButton.current?.focus();
            }
          }}
          className="flex flex-wrap items-center gap-2 rounded-tile border border-line-card bg-surface p-3"
        >
          {more.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={state.flags.includes(f.id)}
              data-consistency-exempt="filter chips are toggles, not action buttons"
              onClick={() => {
                onToggle(f.id);
              }}
              className={chip(state.flags.includes(f.id))}
            >
              {f.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              moreButton.current?.focus();
            }}
            data-consistency-exempt="list toolbar controls are chips and text links, not action buttons"
            className="press ml-auto min-h-11 rounded-button px-3 text-sm font-bold text-muted hover:bg-pill focus-visible:outline-3 focus-visible:outline-focus"
          >
            {s('close')}
          </button>
        </div>
      ) : null}
      {/* A chip in the row above shows by itself that it is on; only the ones of the folded group are named here. */}
      {folded.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          {folded.map((f) => (
            <span
              key={f.id}
              className="inline-flex min-h-11 items-center gap-1 rounded-pill bg-pill px-3 text-sm font-bold text-ink"
            >
              {f.label}
              <button
                type="button"
                aria-label={`${s('filterRemove')}: ${f.label}`}
                onClick={() => {
                  onToggle(f.id);
                  search.current?.focus();
                }}
                className="inline-grid size-11 place-items-center rounded-full hover:bg-surface focus-visible:outline-3 focus-visible:outline-focus"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
