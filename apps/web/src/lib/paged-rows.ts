'use client';

import { useCallback, useEffect, useState } from 'react';

/** One page of an account list from the API (orders, service requests, quotes). */
export interface RowsPage<R> {
  rows: R[];
  status: 'ready' | 'loading' | 'error';
  /** Cursor of the next page; null on the last page (and in demo mode). */
  nextCursor: string | null;
}

/** "Load more" for a cursor-paged list (hard rule 7: cursor pagination, never "first 20 only"). */
export interface MoreRows {
  hasMore: boolean;
  busy: boolean;
  failed: boolean;
  load: () => void;
}

export const NO_MORE: MoreRows = { hasMore: false, busy: false, failed: false, load: () => undefined };

/** Appends a page, skipping codes already shown (a row that moved between pages while the person read). */
export function appendRows<R extends { code: string }>(prev: readonly R[], next: readonly R[]): R[] {
  const seen = new Set(prev.map((r) => r.code));
  return [...prev, ...next.filter((r) => !seen.has(r.code))];
}

/** First-page cache shared by every reader on one page (navigation, overview, list) for a few seconds. */
export function sharedFirstPage<R>(
  load: (locale: string) => Promise<RowsPage<R>>,
): (locale: string) => Promise<RowsPage<R>> {
  let shared: { locale: string; at: number; promise: Promise<RowsPage<R>> } | null = null;
  return (locale) => {
    if (shared?.locale !== locale || Date.now() - shared.at > 5_000)
      shared = { locale, at: Date.now(), promise: load(locale) };
    return shared.promise;
  };
}

/**
 * The API list with "Load more": the first page comes from `first` (shared), later pages from `page(locale, cursor)`.
 * `enabled` is false in demo data mode (the browser store has every row).
 */
export function usePagedApiRows<R extends { code: string }>(
  enabled: boolean,
  locale: string,
  first: (locale: string) => Promise<RowsPage<R>>,
  page: (locale: string, cursor: string) => Promise<RowsPage<R>>,
): RowsPage<R> & { more: MoreRows } {
  const [state, setState] = useState<RowsPage<R>>({ rows: [], status: 'loading', nextCursor: null });
  const [more, setMore] = useState<'idle' | 'busy' | 'error'>('idle');

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void first(locale)
      .catch((): RowsPage<R> => ({ rows: [], status: 'error', nextCursor: null }))
      .then((r) => {
        if (live) setState(r);
      });
    return () => {
      live = false;
    };
  }, [enabled, first, locale]);

  const cursor = state.nextCursor;
  const load = useCallback(() => {
    if (!cursor || more === 'busy') return;
    setMore('busy');
    void page(locale, cursor)
      .catch((): RowsPage<R> => ({ rows: [], status: 'error', nextCursor: cursor }))
      .then((r) => {
        if (r.status !== 'ready') {
          setMore('error');
          return;
        }
        setState((prev) => ({ ...prev, rows: appendRows(prev.rows, r.rows), nextCursor: r.nextCursor }));
        setMore('idle');
      });
  }, [cursor, locale, more, page]);

  return {
    ...state,
    more: { hasMore: cursor !== null, busy: more === 'busy', failed: more === 'error', load },
  };
}
