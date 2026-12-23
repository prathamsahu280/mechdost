import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { PAYMENT_STATES } from '@mechdost/shared/state';
import { orderPaymentKey, orderPlaced, showDeliveryBlock } from '../src/lib/order-payment';

/**
 * Order page summary "Payment: …" (founder, 2026-12-01: a prepaid order cancelled by admin and refunded read
 * "Online payment pending"). Every status the API can return gets an honest label; nothing falls back to "pending".
 */
describe('orderPaymentKey', () => {
  it('names each online payment status honestly', () => {
    expect(orderPaymentKey('online', 'paid')).toBe('api_paidOnline');
    expect(orderPaymentKey('online', 'refunded')).toBe('api_paidOnlineRefunded');
    expect(orderPaymentKey('online', 'partially_refunded')).toBe('api_paidOnlinePartRefunded');
    expect(orderPaymentKey('online', 'failed')).toBe('api_payFailed');
    expect(orderPaymentKey('online', 'expired')).toBe('api_payExpired');
    expect(orderPaymentKey('online', 'created')).toBe('api_payPending');
    expect(orderPaymentKey('online', 'attempted')).toBe('api_payPending');
  });

  it('a refunded or failed payment is never "pending"', () => {
    for (const s of ['refunded', 'partially_refunded', 'failed', 'expired', 'paid'])
      expect(orderPaymentKey('online', s)).not.toBe('api_payPending');
  });

  it('cash on delivery stays "cod"; an unknown status reads plain "Online payment", not pending', () => {
    expect(orderPaymentKey('cod', 'cod_pending')).toBe('cod');
    expect(orderPaymentKey('cod', 'cod_collected')).toBe('cod');
    expect(orderPaymentKey('online', 'something_new')).toBe('api_payOnline');
  });

  it('an online order nobody has paid is never shown as "Order placed" (2026-12-24)', () => {
    for (const status of ['created', 'attempted', 'failed', 'expired'])
      expect(orderPlaced('online', status), status).toBe(false);
    for (const status of ['paid', 'partially_refunded', 'refunded'])
      expect(orderPlaced('online', status), status).toBe(true);
    expect(orderPlaced('cod', 'cod_pending')).toBe(true);
  });

  it('every payment state has an English and a Hindi label', () => {
    const enOrder = en.order as Record<string, string>;
    const hiOrder = hi.order as Record<string, string>;
    for (const s of PAYMENT_STATES) {
      const key = orderPaymentKey('online', s);
      expect(enOrder[key], `en ${key}`).toBeTruthy();
      expect(hiOrder[key], `hi ${key}`).toBeTruthy();
      expect(hiOrder[key]).not.toBe(enOrder[key]);
    }
    expect(hiOrder.api_payOnline).toBeTruthy();
  });
});

describe('showDeliveryBlock', () => {
  it('no delivery progress on a closed part', () => {
    const view = { stage: 'finding_agent' };
    expect(showDeliveryBlock('cancelled', view)).toBe(false);
    expect(showDeliveryBlock('rejected', view)).toBe(false);
    // A returned part keeps its delivery card: it is the one that says the refund is on its way.
    expect(showDeliveryBlock('returned', { stage: 'returned' })).toBe(true);
    expect(showDeliveryBlock('ready_for_pickup', view)).toBe(true);
    expect(showDeliveryBlock('delivered', { stage: 'delivered' })).toBe(true);
    expect(showDeliveryBlock('ready_for_pickup', null)).toBe(false);
  });
});
