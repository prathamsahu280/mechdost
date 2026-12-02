'use client';

import { useLocale } from 'next-intl';
import { useEffect, useState } from 'react';
import { useQuotes } from '@/demo/quote-store';
import { DATA_MODE } from './data-mode';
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
  /** The next API page (cursor), null on the last one and in demo mode: "Show more" on the account list. */
  nextCursor: string | null;
}

// Navigation, overview and list all read it on one page: one request serves them for a few seconds.
let shared: { locale: string; at: number; promise: Promise<QuoteRows> } | null = null;

/** One API page (pages of 20); the account list loads the next ones with `cursor` ("Show more", hard rule 7). */
export async function loadQuotePage(locale: string, cursor?: string): Promise<QuoteRows> {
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

/**
 * The signed-in customer's bulk quotes, newest first. Demo data mode: the browser store. Real data mode
 * (`NEXT_PUBLIC_DATA_MODE=api`, spec 19): `GET /v1/quotes` (first page of 20).
 */
export function useQuoteRows(): QuoteRows {
  const locale = useLocale();
  const demo = useQuotes();
  const [api, setApi] = useState<QuoteRows>({ rows: [], status: 'loading', nextCursor: null });

  useEffect(() => {
    if (DATA_MODE !== 'api') return;
    let live = true;
    if (shared?.locale !== locale || Date.now() - shared.at > 5_000)
      shared = { locale, at: Date.now(), promise: loadQuotePage(locale) };
    void shared.promise.then((r) => {
      if (live) setApi(r);
    });
    return () => {
      live = false;
    };
  }, [locale]);

  if (DATA_MODE === 'api') return api;
  return {
    status: 'ready',
    nextCursor: null,
    rows: demo.map((q) => ({
      code: q.code,
      createdAt: q.createdAt,
      statusKey: quoteStatusKey(q.status),
      waiting: q.status === 'offered',
    })),
  };
}
