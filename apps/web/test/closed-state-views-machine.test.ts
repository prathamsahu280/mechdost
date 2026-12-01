import {
  DELIVERY_JOB_STATES,
  deliveryJobMachine,
  ORDER_STATES,
  orderMachine,
  RSA_STATES,
  rsaMachine,
  SERVICE_REQUEST_STATES,
  serviceRequestMachine,
} from '@mechdost/shared/state';
import { describe, expect, it } from 'vitest';
import { jobIsFinished } from '../src/lib/delivery/view';
import { isClosedStatus } from '../src/lib/order-status';
import { closedGroup } from '../src/lib/order-views';

/**
 * Closed-state sweep follow-up (2026-12-01): the views' notion of "closed" must follow the machines, so a state added
 * later is either handled or fails here, never silently rendered as live.
 */
describe('order closed helpers follow the order machine', () => {
  it('closedGroup names every terminal order state and nothing else', () => {
    for (const s of ORDER_STATES) {
      expect(closedGroup(s) !== null).toBe(orderMachine.isTerminal(s));
    }
    expect(closedGroup('mystery')).toBeNull();
  });

  it('isClosedStatus is every terminal order state except delivered', () => {
    for (const s of ORDER_STATES) {
      expect(isClosedStatus(s)).toBe(orderMachine.isTerminal(s) && s !== 'delivered');
    }
    expect(isClosedStatus('mystery')).toBe(false);
  });
});

describe('screens that keep a short closed list stay in step with their machine', () => {
  it('roadside tracker: closed = completed or cancelled (the "Ask again" link)', () => {
    expect(RSA_STATES.filter((s) => rsaMachine.isTerminal(s))).toEqual(['completed', 'cancelled']);
  });

  it('home-visit fee: a request closed without the work (cancelled, rejected) charges nothing', () => {
    expect(SERVICE_REQUEST_STATES.filter((s) => serviceRequestMachine.isTerminal(s))).toEqual([
      'completed',
      'cancelled',
      'rejected',
    ]);
  });
});

describe('delivery job finished follows the delivery machine', () => {
  it('is finished exactly when the machine says terminal', () => {
    for (const s of DELIVERY_JOB_STATES) expect(jobIsFinished(s)).toBe(deliveryJobMachine.isTerminal(s));
    expect(jobIsFinished('mystery')).toBe(false);
  });
});
