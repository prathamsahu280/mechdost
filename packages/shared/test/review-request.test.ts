/**
 * Review request rules (growth item 10, founder 2026-12-21): the schedule in IST calendar days, who is never asked, one bell and at
 * most one email, and the threshold below which no average is shown. Instants are explicit, so the machine's zone never matters.
 */
import { describe, expect, it } from 'vitest';
import {
  askDueAt,
  reviewItemsPhrase,
  reviewRequestDecision,
  reviewRequestEndsAt,
  reviewRequestMachine,
  REVIEW_REQUEST_STATES,
  type ReviewRequestFacts,
  type ReviewRequestInput,
} from '../src/review-request';
import { REVIEWS_MIN_FOR_AVERAGE, reviewRequestSource, shownRating } from '../src/reviews';
import { ReviewRequestOpenedBodySchema } from '../src/reviews-api';

const RULES = { bellOn: true, emailOn: true, bellDays: 1, emailDays: 5 };
const FACTS: ReviewRequestFacts = {
  testAccount: false,
  optedOut: false,
  changed: false,
  refund: false,
  faultyItem: false,
  openTicket: false,
  unreviewed: 2,
  anyReview: false,
  opened: false,
  dismissed: false,
  emailReady: true,
};
/** Delivered on 20 December at 18:00 IST. */
const DELIVERED = new Date('2026-12-20T12:30:00Z');
const at = (iso: string) => new Date(iso);
const decide = (over: Partial<Omit<ReviewRequestInput, 'facts' | 'rules'>> = {}, facts = {}, rules = {}) =>
  reviewRequestDecision({
    now: at('2026-12-21T05:00:00Z'), // 10:30 IST, the day after
    status: 'waiting',
    completedAt: DELIVERED,
    firstSentAt: null,
    ...over,
    rules: { ...RULES, ...rules },
    facts: { ...FACTS, ...facts },
  });

describe('the schedule', () => {
  it('counts IST calendar days and starts at 09:00 IST, also for a delivery just before midnight IST', () => {
    expect(askDueAt(DELIVERED, 1).toISOString()).toBe('2026-12-21T03:30:00.000Z');
    expect(askDueAt(at('2026-12-20T18:29:00Z'), 1).toISOString()).toBe('2026-12-21T03:30:00.000Z'); // 23:59 IST
    expect(askDueAt(at('2026-12-20T18:30:00Z'), 1).toISOString()).toBe('2026-12-22T03:30:00.000Z'); // 00:00 IST
    expect(askDueAt(DELIVERED, 5).toISOString()).toBe('2026-12-25T03:30:00.000Z');
  });

  it('the bell goes the day after, not on the day itself', () => {
    expect(decide({ now: at('2026-12-20T14:00:00Z') })).toEqual({
      do: 'wait',
      until: askDueAt(DELIVERED, 1),
    });
    expect(decide()).toEqual({ do: 'bell' });
  });

  it('the email goes about five days after the delivery, and never sooner than that gap after a late bell', () => {
    const asked = { status: 'asked' as const, firstSentAt: at('2026-12-21T03:35:00Z') };
    expect(decide({ ...asked, now: at('2026-12-24T05:00:00Z') })).toEqual({
      do: 'wait',
      until: askDueAt(DELIVERED, 5),
    });
    expect(decide({ ...asked, now: at('2026-12-25T05:00:00Z') })).toEqual({ do: 'email' });
    const late = { status: 'asked' as const, firstSentAt: at('2026-12-24T05:00:00Z') };
    expect(decide({ ...late, now: at('2026-12-25T05:00:00Z') })).toEqual({
      do: 'wait',
      until: askDueAt(at('2026-12-24T05:00:00Z'), 4),
    });
  });

  it('a request held back too long is let go instead of arriving weeks late', () => {
    const end = reviewRequestEndsAt(DELIVERED, RULES);
    expect(end.toISOString()).toBe('2027-01-01T03:30:00.000Z');
    expect(decide({ now: end })).toEqual({ do: 'bell' });
    expect(decide({ now: new Date(end.getTime() + 1) })).toEqual({ do: 'close', reason: 'expired' });
  });
});

describe('who is never asked', () => {
  it.each([
    ['testAccount', 'test_account'],
    ['optedOut', 'opted_out'],
    ['changed', 'order_changed'],
    ['refund', 'refund'],
    ['faultyItem', 'faulty_item'],
  ] as const)('%s closes the request (%s) at either step', (fact, reason) => {
    expect(decide({}, { [fact]: true })).toEqual({ do: 'close', reason });
    expect(
      decide(
        { status: 'asked', firstSentAt: at('2026-12-21T05:00:00Z'), now: at('2026-12-25T05:00:00Z') },
        { [fact]: true },
      ),
    ).toEqual({ do: 'close', reason });
  });

  it('everything already reviewed closes it; one of two reviewed before the bell still gets the bell', () => {
    expect(decide({}, { unreviewed: 0, anyReview: true })).toEqual({ do: 'close', reason: 'reviewed' });
    expect(decide({}, { unreviewed: 1, anyReview: true })).toEqual({ do: 'bell' });
  });

  it('an open support request holds it for a day at a time, until the request ends', () => {
    const now = at('2026-12-21T05:00:00Z');
    expect(decide({ now }, { openTicket: true })).toEqual({
      do: 'wait',
      until: new Date(now.getTime() + 24 * 3_600_000),
    });
    expect(decide({ now: at('2027-01-02T05:00:00Z') }, { openTicket: true })).toEqual({
      do: 'close',
      reason: 'expired',
    });
  });

  it('no email after any answer to the bell: opened, removed from the bell, or a review written', () => {
    const second = {
      status: 'asked' as const,
      firstSentAt: at('2026-12-21T05:00:00Z'),
      now: at('2026-12-25T05:00:00Z'),
    };
    expect(decide(second, { opened: true })).toEqual({ do: 'close', reason: 'opened' });
    expect(decide(second, { dismissed: true })).toEqual({ do: 'close', reason: 'dismissed' });
    expect(decide(second, { anyReview: true })).toEqual({ do: 'close', reason: 'reviewed' });
    expect(decide(second, { emailReady: false })).toEqual({ do: 'close', reason: 'no_channel' });
  });
});

describe('the admin switches', () => {
  const second = {
    status: 'asked' as const,
    firstSentAt: at('2026-12-21T05:00:00Z'),
    now: at('2026-12-25T05:00:00Z'),
  };
  it('the email step off ends it after the bell; the bell step off leaves one email', () => {
    expect(decide(second, {}, { emailOn: false })).toEqual({ do: 'close', reason: 'switched_off' });
    expect(decide({}, {}, { bellOn: false })).toEqual({ do: 'wait', until: askDueAt(DELIVERED, 5) });
    expect(decide({ now: second.now }, {}, { bellOn: false })).toEqual({ do: 'email' });
    expect(decide({ now: second.now }, { emailReady: false }, { bellOn: false })).toEqual({
      do: 'close',
      reason: 'no_channel',
    });
    expect(decide({}, {}, { bellOn: false, emailOn: false })).toEqual({
      do: 'close',
      reason: 'switched_off',
    });
  });
});

describe('the state machine', () => {
  it('moves forward only: nothing leaves closed, and nothing goes back to waiting', () => {
    const allowed = new Set([
      'waiting>asked',
      'waiting>reminded',
      'waiting>closed',
      'asked>reminded',
      'asked>closed',
      'reminded>closed',
    ]);
    for (const from of REVIEW_REQUEST_STATES)
      for (const to of REVIEW_REQUEST_STATES)
        expect(reviewRequestMachine.can(from, to), `${from}>${to}`).toBe(allowed.has(`${from}>${to}`));
    // After the last message only a review by the customer closes it.
    expect(reviewRequestMachine.canActor('reminded', 'closed', 'system')).toBe(false);
    expect(reviewRequestMachine.canActor('reminded', 'closed', 'customer')).toBe(true);
  });
});

describe('the words', () => {
  it('names the item, and says how many more there are', () => {
    expect(reviewItemsPhrase('en', ['Bosch brake pad'])).toBe('Bosch brake pad');
    expect(reviewItemsPhrase('en', ['Bosch brake pad', 'b', 'c'])).toBe('Bosch brake pad and 2 more');
    expect(reviewItemsPhrase('hi', ['Bosch ब्रेक पैड', 'b'])).toBe('Bosch ब्रेक पैड और 1 और चीज़');
    expect(reviewItemsPhrase('hi', ['Bosch ब्रेक पैड', 'b', 'c'])).toBe('Bosch ब्रेक पैड और 2 और चीज़ें');
  });
});

describe('an average is shown from 3 reviews', () => {
  it('is null at 2 and shown at 3', () => {
    expect(REVIEWS_MIN_FOR_AVERAGE).toBe(3);
    expect(shownRating(4.5, 2)).toBeNull();
    expect(shownRating(4.5, 3)).toEqual({ avg: 4.5, count: 3 });
    expect(shownRating(null, 3)).toBeNull();
    expect(shownRating(null, 0)).toBeNull();
  });
});

describe('opened from the bell or the email', () => {
  it('knows the two sources only, and a body names exactly one purchase', () => {
    expect(reviewRequestSource('bell')).toBe('bell');
    expect(reviewRequestSource('email')).toBe('email');
    expect(reviewRequestSource('1')).toBeNull();
    expect(reviewRequestSource(null)).toBeNull();
    const ok = (body: unknown) => ReviewRequestOpenedBodySchema.safeParse(body).success;
    expect(ok({ orderCode: 'MD-RPR-2026-7K3Q9X', from: 'bell' })).toBe(true);
    expect(ok({ serviceCode: 'SR-RPR-2026-7K3Q9X', from: 'email' })).toBe(true);
    expect(ok({ orderCode: 'MD-RPR-2026-7K3Q9X', serviceCode: 'SR-RPR-2026-7K3Q9X', from: 'bell' })).toBe(
      false,
    );
    expect(ok({ from: 'bell' })).toBe(false);
    expect(ok({ orderCode: 'MD-RPR-2026-7K3Q9X', from: 'whatsapp' })).toBe(false);
    expect(ok({ orderCode: 'MD-RPR-2026-7K3Q9X', from: 'bell', userId: 'x' })).toBe(false);
  });
});
