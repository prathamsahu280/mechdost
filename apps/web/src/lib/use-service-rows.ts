'use client';

import { useLocale } from 'next-intl';
import { workshopNameFor } from '@/demo/i18n/localize';
import { REQUEST_STAGES, requestStage, useRequests } from '@/demo/store';
import { DATA_MODE } from './data-mode';
import { NO_MORE, sharedFirstPage, usePagedApiRows, type MoreRows, type RowsPage } from './paged-rows';
import { requestStatusKey } from './service-views';

/** One line of the customer's service requests, the same whether it comes from the demo or the API. */
export interface ServiceRow {
  code: string;
  /** Workshop name in the page language; null while MechDost is choosing one (API only). */
  workshop: string | null;
  /** `request` locale key for the status. */
  statusKey: string;
  /** A proposal or an estimate waits for the customer (account badge). */
  waiting: boolean;
}

export interface ServiceRows {
  rows: ServiceRow[];
  status: 'ready' | 'loading' | 'error';
  /** "Load more" (API pages of 20; demo mode has every row). */
  more: MoreRows;
}

async function loadApiRows(locale: string, cursor?: string): Promise<RowsPage<ServiceRow>> {
  const { fetchMyServiceRequests } = await import('./service-api');
  const res = await fetchMyServiceRequests(locale, cursor);
  if (!res.ok) return { rows: [], status: 'error', nextCursor: null };
  return {
    status: 'ready',
    nextCursor: res.data.nextCursor,
    rows: res.data.items.map((r) => ({
      code: r.code,
      workshop: r.workshop?.name ?? null,
      statusKey: requestStatusKey(r.status),
      waiting: r.waitingForCustomer,
    })),
  };
}

// Navigation, overview and list all read it on one page: one request serves them for a few seconds.
const firstPage = sharedFirstPage((locale) => loadApiRows(locale));
const nextPage = (locale: string, cursor: string) => loadApiRows(locale, cursor);

/**
 * The signed-in customer's service requests, newest first. Demo data mode: the browser store. Real data mode
 * (`NEXT_PUBLIC_DATA_MODE=api`, Stream E): `GET /v1/service-requests` pages of 20 with "Load more" (cursor).
 */
export function useServiceRows(): ServiceRows {
  const locale = useLocale();
  const demo = useRequests();
  const api = usePagedApiRows(DATA_MODE === 'api', locale, firstPage, nextPage);

  if (DATA_MODE === 'api') return { rows: api.rows, status: api.status, more: api.more };
  return {
    status: 'ready',
    more: NO_MORE,
    rows: demo.map((x) => {
      const stage = requestStage(x);
      return {
        code: x.code,
        workshop: workshopNameFor(x.workshopSlug, x.workshopName, locale),
        statusKey: `stage_${REQUEST_STAGES[x.stage] ?? 'requested'}`,
        waiting: !x.cancellation && (stage === 'proposed' || stage === 'estimate_sent'),
      };
    }),
  };
}
