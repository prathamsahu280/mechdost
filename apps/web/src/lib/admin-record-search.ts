import type { AdminSearchKind } from '@mechdost/shared/admin-search-api';
import { recordHref } from '@/components/portal/admin-ia/queues-state';
import type { AdminSection } from './sections';

/** Where each kind of record opens (usability stage 3): its screen, and the address that opens that one record. */
export const RECORD_SECTION: Record<AdminSearchKind, AdminSection> = {
  orders: 'orders',
  requests: 'services',
  tickets: 'support',
  customers: 'customers',
  products: 'catalogue',
  shops: 'partners',
  workshops: 'partners',
};

const PART: Partial<Record<AdminSearchKind, string>> = {
  customers: 'accounts',
  shops: 'list',
  workshops: 'list',
};

/**
 * The address of one record, without the language prefix. A product opens its price form for somebody who may change
 * prices (`?price=`), else its editor (`?product=`).
 */
export function recordPath(kind: AdminSearchKind, ref: string, mayPrice: boolean): string {
  // A product has no `?open=`: its address names the price form or the editor.
  if (kind === 'products')
    return `/admin/catalogue?${mayPrice ? 'price' : 'product'}=${encodeURIComponent(ref)}`;
  const tab = PART[kind];
  return recordHref('', { section: RECORD_SECTION[kind], code: ref, ...(tab ? { tab } : {}) });
}
