'use client';

import { useLocale } from 'next-intl';
import { useQuotes } from '@/demo/quote-store';
import { DATA_MODE } from './data-mode';
import { NO_MORE, sharedFirstPage, usePagedApiRows, type MoreRows, type RowsPage } from './paged-rows';
import { quoteStatusKey, quoteWaitsForCustomer, type QuoteStatusKey } from './quote-views';

/** One line of the customer's bulk quotes, the same whether it comes from the demo or the API. */
export interface QuoteRow {
  code: string;
  createdAt: string;
  /** `quote` locale key for the status. */
  statusKey: QuoteStatusKey;
  /** An offer waits for the customer's decision (account badge). */
  waiting: boolean;
}

export interface QuoteRows {
  rows: QuoteRow[];
  status: 'ready' | 'loading' | 'error';
  /** "Load more" (API pages of 20; demo mode has every row). */
  more: MoreRows;
}

async function loadApiRows(locale: string, cursor?: string): Promise<RowsPage<QuoteRow>> {
  const { fetchMyQuotes } = await import('./quote-api');
  const res = await fetchMyQuotes(locale, cursor);
  // Signed out: nothing to list (the account page shows the sign-in card), not an error.
  if (!res.ok)
    return { rows: [], status: res.code === 'AUTH_REQUIRED' ? 'ready' : 'error', nextCursor: null };
  return {
    status: 'ready',
    nextCursor: res.data.nextCursor,
    rows: res.data.items.map((q) => ({
      code: q.code,
      createdAt: q.createdAt,
      statusKey: quoteStatusKey(q.status),
      waiting: quoteWaitsForCustomer(q),
    })),
  };
}

// Navigation, overview and list all read it on one page: one request serves them for a few seconds.
const firstPage = sharedFirstPage((locale) => loadApiRows(locale));
const nextPage = (locale: string, cursor: string) => loadApiRows(locale, cursor);

/**
 * The signed-in customer's bulk quotes, newest first. Demo data mode: the browser store. Real data mode
 * (`NEXT_PUBLIC_DATA_MODE=api`, spec 19): `GET /v1/quotes` pages of 20 with "Load more" (cursor).
 */
export function useQuoteRows(): QuoteRows {
  const locale = useLocale();
  const demo = useQuotes();
  const api = usePagedApiRows(DATA_MODE === 'api', locale, firstPage, nextPage);

  if (DATA_MODE === 'api') return { rows: api.rows, status: api.status, more: api.more };
  return {
    status: 'ready',
    more: NO_MORE,
    rows: demo.map((q) => ({
      code: q.code,
      createdAt: q.createdAt,
      statusKey: quoteStatusKey(q.status),
      waiting: q.status === 'offered',
    })),
  };
}
