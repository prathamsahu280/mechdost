'use client';

import { useState } from 'react';

/** "Show more" for a cursor-paged account list (hard rule 7: cursor pagination, never "first 20 only"). */
export interface MoreRows {
  hasMore: boolean;
  busy: boolean;
  failed: boolean;
  load: () => void;
}

interface Page<R> {
  rows: R[];
  status: 'ready' | 'loading' | 'error';
  nextCursor: string | null;
}

/** Appends a page, skipping codes already shown (a row that moved between pages while the person read). */
export function appendRows<R extends { code: string }>(prev: readonly R[], next: readonly R[]): R[] {
  const seen = new Set(prev.map((r) => r.code));
  return [...prev, ...next.filter((r) => !seen.has(r.code))];
}

/**
 * The full account list: the first page from the shared hook (`useOrderRows` and co., which the header and overview
 * read too) plus the pages loaded with "Show more". Lives here, imported by the account lists only, so the pages every
 * visitor loads first do not carry it (JS budget).
 */
export function useMoreRows<R extends { code: string }>(
  first: Page<R>,
  locale: string,
  loadPage: (locale: string, cursor: string) => Promise<Page<R>>,
): { rows: R[]; more: MoreRows } {
  // Pages loaded after `from` (the first page's cursor); a new first page (navigation, locale) starts over.
  const [extra, setExtra] = useState<{ from: string; rows: R[]; next: string | null } | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle');
  const own = extra !== null && extra.from === first.nextCursor ? extra : null;
  const cursor = own ? own.next : first.nextCursor;
  const load = () => {
    const from = first.nextCursor;
    if (!cursor || !from || state === 'busy') return;
    setState('busy');
    void loadPage(locale, cursor)
      .catch((): Page<R> => ({ rows: [], status: 'error', nextCursor: cursor }))
      .then((page) => {
        if (page.status !== 'ready') {
          setState('error');
          return;
        }
        setExtra({ from, rows: appendRows(own?.rows ?? [], page.rows), next: page.nextCursor });
        setState('idle');
      });
  };
  return {
    rows: own ? appendRows(first.rows, own.rows) : first.rows,
    more: { hasMore: cursor !== null, busy: state === 'busy', failed: state === 'error', load },
  };
}
