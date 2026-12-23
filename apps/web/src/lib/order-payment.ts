import type { PaymentStatus } from '@mechdost/shared/state';
import { isClosedStatus } from './order-status';

/** The `order` locale keys that name how an order was paid. */
export type OrderPaymentKey =
  | 'cod'
  | 'api_paidOnline'
  | 'api_paidOnlineRefunded'
  | 'api_paidOnlinePartRefunded'
  | 'api_payFailed'
  | 'api_payExpired'
  | 'api_payPending'
  | 'api_payOnline';

/** Every online payment state has its own honest label; a new state is a type error here (founder, 2026-12-01). */
const ONLINE_KEY = {
  created: 'api_payPending',
  attempted: 'api_payPending',
  paid: 'api_paidOnline',
  partially_refunded: 'api_paidOnlinePartRefunded',
  refunded: 'api_paidOnlineRefunded',
  failed: 'api_payFailed',
  expired: 'api_payExpired',
} as const satisfies Record<PaymentStatus, OrderPaymentKey>;

/**
 * The order summary's "Payment: …" label (spec 04/05). The API sends the group's payment status as a string; one this
 * build does not know reads plain "Online payment", never "pending" (a refunded order once read "pending").
 */
export function orderPaymentKey(method: string, status: string): OrderPaymentKey {
  if (method === 'cod') return 'cod';
  return Object.hasOwn(ONLINE_KEY, status) ? ONLINE_KEY[status as PaymentStatus] : 'api_payOnline';
}

/**
 * May the page say "Order placed"? Cash on delivery at once, an online order once the money has arrived. An unpaid one is
 * only saved for a short time and closes itself (2026-12-24).
 */
export function orderPlaced(method: string, status: string): boolean {
  return method === 'cod' || ['paid', 'partially_refunded', 'refunded'].includes(status);
}

/**
 * Delivery progress shows only on an open part: a cancelled or rejected part has its closed banner instead. A returned
 * part keeps its card, which says the refund is on its way.
 */
export function showDeliveryBlock(status: string, delivery: { stage: string } | null): boolean {
  return delivery !== null && (!isClosedStatus(status) || status === 'returned');
}
