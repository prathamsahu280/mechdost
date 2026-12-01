import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { QUOTE_STATES, RSA_STATES, quoteMachine, rsaMachine } from '@mechdost/shared/state';
import { describe, expect, it } from 'vitest';
import { quoteIsOpen } from '../src/lib/quote-views';
import { rsaStatusHintKey } from '../src/lib/roadside';

/** Closed-state sweep follow-up (2026-12-01): quotes and roadside ask the machine what is closed. */
describe('quote open or closed comes from the machine', () => {
  it('is open exactly when the quote state is not terminal', () => {
    for (const s of QUOTE_STATES) expect(quoteIsOpen(s)).toBe(!quoteMachine.isTerminal(s));
    expect(quoteIsOpen('declined')).toBe(false);
    expect(quoteIsOpen('expired')).toBe(false);
    expect(quoteIsOpen('withdrawn')).toBe(false);
    expect(quoteIsOpen('accepted')).toBe(false);
    expect(quoteIsOpen('offered')).toBe(true);
  });
});

describe('roadside status hint', () => {
  it('has a hint in English and Hindi for every state, paid or not', () => {
    for (const s of RSA_STATES) {
      for (const paid of [true, false]) {
        const key = rsaStatusHintKey(s, paid);
        expect((en.roadside as Record<string, unknown>)[key]).toBeTruthy();
        expect((hi.roadside as Record<string, unknown>)[key]).toBeTruthy();
      }
    }
  });

  it('never promises a refund for a request that was dropped before the advance was paid', () => {
    expect(rsaStatusHintKey('cancelled', false)).toBe('statusHint_cancelled_unpaid');
    expect(rsaStatusHintKey('cancelled', true)).toBe('statusHint_cancelled');
  });

  it('keeps the terminal states of the machine on their own hints', () => {
    for (const s of RSA_STATES) {
      if (!rsaMachine.isTerminal(s)) expect(rsaStatusHintKey(s, true)).toBe(`statusHint_${s}`);
    }
    expect(rsaStatusHintKey('completed', true)).toBe('statusHint_completed');
  });
});
