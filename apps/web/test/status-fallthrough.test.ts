import { describe, expect, it } from 'vitest';
import { PAYMENT_STATES, SERVICE_REQUEST_STATES } from '@mechdost/shared/state';
import en from '@mechdost/shared/i18n/en.json';
import { orderPaymentKey } from '../src/lib/order-status';
import { requestStatusKey, workshopNextAction } from '../src/lib/service-views';

// Status fallthrough guard (2026-12-01): a default/else branch once labelled closed states as "in progress"
// ("Finding a delivery partner" on a cancelled order, "Online payment pending" on a refunded one).
describe('order payment line', () => {
  it('names every online payment state with a real order.* key', () => {
    const order = en.order as Record<string, string>;
    for (const s of PAYMENT_STATES) {
      const key = orderPaymentKey('online', s);
      expect(key, s).not.toBeNull();
      expect(order[key ?? ''], s).toBeTypeOf('string');
    }
  });

  it('never shows a refunded, failed or expired payment as pending', () => {
    expect(orderPaymentKey('online', 'refunded')).toBe('api_payRefunded');
    expect(orderPaymentKey('online', 'partially_refunded')).toBe('api_payPartRefunded');
    expect(orderPaymentKey('online', 'failed')).toBe('api_payFailed');
    expect(orderPaymentKey('online', 'expired')).toBe('api_payExpired');
    expect(orderPaymentKey('online', 'something_new')).toBeNull();
    expect(orderPaymentKey('cod', 'cod_pending')).toBe('cod');
  });
});

describe('service request views', () => {
  it('gives the workshop no next step on a closed request', () => {
    for (const s of ['paid', 'completed', 'cancelled', 'rejected'] as const)
      expect(workshopNextAction(s)).toBeNull();
  });

  it('labels every service state with an existing request.* key', () => {
    const request = en.request as Record<string, string>;
    for (const s of SERVICE_REQUEST_STATES) expect(request[requestStatusKey(s)], s).toBeTypeOf('string');
  });
});
