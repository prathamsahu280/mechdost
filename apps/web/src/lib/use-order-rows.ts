'use client';

import { useLocale } from 'next-intl';
import { ORDER_STAGES, useOrders } from '@/demo/store';
import { DATA_MODE } from './data-mode';
import { NO_MORE, sharedFirstPage, usePagedApiRows, type MoreRows, type RowsPage } from './paged-rows';
import { isClosedStatus, orderStatusKey } from './order-status';
import { orderListTotalPaise } from './order-totals';

/** One line of the customer's order list, the same whether it comes from the demo or the API. */
export interface OrderRow {
  code: string;
  placedAt: string;
  totalPaise: number;
  /** Item count (demo only; the API list does not carry it). */
  items: number | null;
  /** `order` locale key for the status. */
  statusKey: ReturnType<typeof orderStatusKey>;
  /** Every part is delivered, cancelled or rejected: "Order again" is offered (audience entry 2026-11-22). */
  reorderable: boolean;
}

export interface OrderRows {
  rows: OrderRow[];
  status: 'ready' | 'loading' | 'error';
  /** "Load more" (API pages of 20; demo mode has every row). */
  more: MoreRows;
}

async function loadApiRows(locale: string, cursor?: string): Promise<RowsPage<OrderRow>> {
  const { fetchMyOrders } = await import('./orders-api');
  const res = await fetchMyOrders(locale, cursor);
  if (!res.ok) return { rows: [], status: 'error', nextCursor: null };
  return {
    status: 'ready',
    nextCursor: res.data.nextCursor,
    rows: res.data.orders.map((o) => {
      // A split order shows the first part still moving, else the first part.
      const part = o.orders.find((p) => !isClosedStatus(p.status)) ?? o.orders[0];
      return {
        code: o.code,
        placedAt: o.placedAt,
        totalPaise: orderListTotalPaise(o),
        items: null,
        statusKey: orderStatusKey(part?.status ?? 'placed'),
        reorderable: o.orders.every((p) => p.status === 'delivered' || isClosedStatus(p.status)),
      };
    }),
  };
}

// Account overview shows the count and the latest three; one request serves both for a few seconds.
const firstPage = sharedFirstPage((locale) => loadApiRows(locale));
const nextPage = (locale: string, cursor: string) => loadApiRows(locale, cursor);

/**
 * The signed-in customer's orders, newest first. Demo data mode: the browser store. Real data mode
 * (`NEXT_PUBLIC_DATA_MODE=api`): `GET /v1/orders`, pages of 20 with "Load more" (cursor).
 */
export function useOrderRows(): OrderRows {
  const locale = useLocale();
  const demo = useOrders();
  const api = usePagedApiRows(DATA_MODE === 'api', locale, firstPage, nextPage);

  if (DATA_MODE === 'api') return { rows: api.rows, status: api.status, more: api.more };
  return {
    status: 'ready',
    more: NO_MORE,
    rows: demo.map((o) => ({
      code: o.code,
      placedAt: o.createdAt,
      totalPaise: o.totalPaise,
      items: o.lines.length,
      statusKey: `stage_${ORDER_STAGES[o.stage] ?? 'placed'}`,
      reorderable: o.stage === ORDER_STAGES.length - 1 || Boolean(o.cancellation ?? o.rejection),
    })),
  };
}
