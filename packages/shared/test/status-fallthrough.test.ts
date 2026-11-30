import { describe, expect, it } from 'vitest';
import { contactStage } from '../src/delivery/codes';
import { DELIVERY_JOB_STATES } from '../src/state/delivery';
import { PAYMENT_STATES, holdsOnlineMoney, onlinePaymentView } from '../src/state';

// Status fallthrough guard (2026-12-01): closed states get their own answer, never the "in progress" default.
describe('status fallthrough: payments', () => {
  it('labels every payment state, and never calls a refunded or failed payment pending', () => {
    for (const s of PAYMENT_STATES) expect(onlinePaymentView(s)).not.toBeNull();
    expect(onlinePaymentView('refunded')).toBe('refunded');
    expect(onlinePaymentView('partially_refunded')).toBe('part_refunded');
    expect(onlinePaymentView('failed')).toBe('failed');
    expect(onlinePaymentView('expired')).toBe('expired');
    expect(onlinePaymentView('created')).toBe('pending');
    expect(onlinePaymentView('cod_pending')).toBeNull();
  });

  it('a part rejected after another part was refunded still refunds paid money', () => {
    expect(holdsOnlineMoney('paid')).toBe(true);
    expect(holdsOnlineMoney('partially_refunded')).toBe(true);
    for (const s of ['created', 'attempted', 'failed', 'expired', 'refunded', 'cod_pending']) {
      expect(holdsOnlineMoney(s)).toBe(false);
    }
  });
});

describe('status fallthrough: delivery agent contact', () => {
  it('shows no contact details for a closed or unassigned job', () => {
    for (const s of DELIVERY_JOB_STATES) expect(contactStage(s)).toBeTypeOf('string');
    for (const s of ['needs_agent', 'delivered', 'returned', 'cancelled'] as const) {
      expect(contactStage(s)).toBe('none');
    }
  });
});
