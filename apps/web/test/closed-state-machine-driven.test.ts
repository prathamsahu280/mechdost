import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { ORDER_STATES, SERVICE_REQUEST_STATES, serviceRequestMachine } from '@mechdost/shared/state';
import { describe, expect, it } from 'vitest';
import { shopStageKey } from '../src/lib/order-views';
import { requestIsFinished, workshopMayRevise } from '../src/lib/service-views';

/** Closed-state sweep follow-up (2026-12-01): views ask the machine, they never keep their own list of closed states. */
describe('service request closed states come from the machine', () => {
  it('never allows a revised estimate from a terminal state', () => {
    for (const s of SERVICE_REQUEST_STATES) {
      if (serviceRequestMachine.isTerminal(s)) expect(workshopMayRevise(s)).toBe(false);
    }
  });

  it('is finished exactly when the machine says terminal', () => {
    for (const s of SERVICE_REQUEST_STATES) {
      expect(requestIsFinished(s)).toBe(serviceRequestMachine.isTerminal(s));
    }
    expect(requestIsFinished('not_a_state')).toBe(false);
  });
});

describe('shopStageKey is exhaustive', () => {
  it('gives each closed or early status its own honest key', () => {
    expect(shopStageKey('cancelled')).toBe('stage_cancelled');
    expect(shopStageKey('rejected')).toBe('stage_rejected');
    expect(shopStageKey('placed')).toBe('stage_placed');
    expect(shopStageKey('awaiting_shop')).toBe('stage_routing');
    expect(shopStageKey('needs_rerouting')).toBe('stage_routing');
    expect(shopStageKey('confirmed')).toBe('stage_confirmed');
  });

  it('only says "Confirmed" for confirmed', () => {
    for (const s of ORDER_STATES) {
      if (s !== 'confirmed') expect(shopStageKey(s)).not.toBe('stage_confirmed');
    }
    expect(shopStageKey('mystery')).not.toBe('stage_confirmed');
  });

  it('has every key it can return in the order namespace, English and Hindi', () => {
    for (const s of ORDER_STATES) {
      const key = shopStageKey(s);
      expect((en.order as Record<string, unknown>)[key]).toBeTruthy();
      expect((hi.order as Record<string, unknown>)[key]).toBeTruthy();
    }
  });
});
