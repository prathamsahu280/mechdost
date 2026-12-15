import type { AdminSection } from '@/lib/sections';

/**
 * Part codes (`?tab=`) that other places link to: Home rows, the command palette and shared links. The section
 * itself declares the same ids with `useSectionParts`; this table only lists the ones worth a direct link. Ids are
 * codes, never translated. `labelKey` is a `portal` message key.
 */
export const ORDER_PARTS = [
  'needs',
  'awaiting',
  'done',
  'delivered',
  'rejected',
  'cancelled',
  'returned',
] as const;
export type OrderPart = (typeof ORDER_PARTS)[number];

export const PARTNER_PARTS = ['list', 'invites', 'prices', 'agreement', 'history'] as const;
export type PartnerPart = (typeof PARTNER_PARTS)[number];

export const NOTIFICATION_PARTS = ['customer', 'shop', 'staff', 'budget', 'history'] as const;
export type NotificationPart = (typeof NOTIFICATION_PARTS)[number];

export const PALETTE_PARTS: readonly {
  section: AdminSection;
  tab: string;
  labelKey: 'queue_needs' | 'queue_awaiting' | 'queue_done' | 'kpi_priceRequests';
}[] = [
  { section: 'orders', tab: 'needs', labelKey: 'queue_needs' },
  { section: 'orders', tab: 'awaiting', labelKey: 'queue_awaiting' },
  { section: 'orders', tab: 'done', labelKey: 'queue_done' },
  { section: 'partners', tab: 'prices', labelKey: 'kpi_priceRequests' },
];
