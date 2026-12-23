/**
 * The review request after a delivery or a paid workshop booking (growth item 10, founder 2026-12-21; spec 10 "Review request", spec 02
 * § Reviews): the bell the day after, then at most one email about five days after the delivery if the bell was ignored, then never
 * again for that order. Pure rules shared by the worker, the API and the tests: the state machine, the schedule and the decision for
 * one request. Nothing here reads a clock or a database.
 */
import { ENGAGEMENT_QUIET_TO_HOUR_IST } from './engagement';
import { defineMachine } from './state/machine';
import { istDateString, istStartOfDay } from './time';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** What the request is about: a whole checkout (all its parts) or one workshop booking. */
export const REVIEW_REQUEST_KINDS = ['order', 'service'] as const;
export type ReviewRequestKind = (typeof REVIEW_REQUEST_KINDS)[number];

/**
 * `waiting` = nothing sent yet; `asked` = the bell went; `reminded` = the last message went (nothing more is ever sent);
 * `closed` = no (further) message, with a reason code.
 */
export const REVIEW_REQUEST_STATES = ['waiting', 'asked', 'reminded', 'closed'] as const;
export type ReviewRequestStatus = (typeof REVIEW_REQUEST_STATES)[number];

export const reviewRequestMachine = defineMachine(
  'review_request',
  REVIEW_REQUEST_STATES,
  ['closed'],
  [
    { from: 'waiting', to: 'asked', by: ['system'] },
    // The admin switched the bell step off: the email is the only message.
    { from: 'waiting', to: 'reminded', by: ['system'] },
    { from: 'waiting', to: 'closed', by: ['system', 'customer'] },
    { from: 'asked', to: 'reminded', by: ['system'] },
    { from: 'asked', to: 'closed', by: ['system', 'customer'] },
    { from: 'reminded', to: 'closed', by: ['customer'] },
  ],
);

/** Why no (further) message goes out (codes, hard rule 16). */
export const REVIEW_REQUEST_CLOSE_REASONS = [
  'reviewed',
  'opened',
  'dismissed',
  'opted_out',
  'refund',
  'faulty_item',
  'order_changed',
  'test_account',
  'account_inactive',
  'no_channel',
  'switched_off',
  'expired',
] as const;
export type ReviewRequestCloseReason = (typeof REVIEW_REQUEST_CLOSE_REASONS)[number];

/** Support issue codes that mean the item or the work was wrong: such an order is never asked, even once the request is closed. */
export const REVIEW_REQUEST_FAULT_CODES = [
  'wrong_part',
  'damaged',
  'missing_item',
  'workshop_issue',
] as const;
/** Support request kinds that mean the same (a refund, or work done again under the labour promise). */
export const REVIEW_REQUEST_FAULT_KINDS = ['refund', 'labour_redo'] as const;
/**
 * "A problem with my order" or "with my booking" from Account → Support carries no issue code, so nobody can tell a broken part from a
 * late one: it counts as a fault (independent review 2026-12-23: such a customer was still asked after a replacement).
 */
export const REVIEW_REQUEST_UNCODED_FAULT_KINDS = ['order_issue', 'service_issue'] as const;

/** One person gets a review request for one order at a time: the next order waits this long after the last review message. */
export const REVIEW_REQUEST_REST_DAYS = 7;

/** A message still held back this many days after its last due day is dropped, not sent late. */
export const REVIEW_REQUEST_GRACE_DAYS = 7;

/** 09:00 IST (the end of the quiet hours) on the `days`-th IST calendar day after `from`. */
export function askDueAt(from: Date, days: number): Date {
  return new Date(
    istStartOfDay(istDateString(from)).getTime() + days * DAY_MS + ENGAGEMENT_QUIET_TO_HOUR_IST * HOUR_MS,
  );
}

/** The admin settings, `notifications.review_request_*`. */
export interface ReviewRequestRules {
  bellOn: boolean;
  emailOn: boolean;
  bellDays: number;
  emailDays: number;
}

export function reviewRequestEndsAt(
  completedAt: Date,
  rules: Pick<ReviewRequestRules, 'bellDays' | 'emailDays'>,
): Date {
  return askDueAt(completedAt, Math.max(rules.bellDays, rules.emailDays) + REVIEW_REQUEST_GRACE_DAYS);
}

/** What the database says about the order and the person at this moment (read again before every message). */
export interface ReviewRequestFacts {
  testAccount: boolean;
  /** The person switched review requests off (Account → Alerts). */
  optedOut: boolean;
  /** Not every part is delivered any more, or the booking is no longer paid or completed. */
  changed: boolean;
  /** Any refund was asked for, whatever became of it. */
  refund: boolean;
  /** A support request said the item was wrong, damaged or missing, or the work was bad (a replacement starts there). */
  faultyItem: boolean;
  /** A support request about this order, or one of the person's that names no order at all (WhatsApp, a guest form), is still open. */
  openTicket: boolean;
  /** Items (or the workshop) the person has not reviewed yet. */
  unreviewed: number;
  anyReview: boolean;
  /** The review form was opened from the bell. */
  opened: boolean;
  /** The bell notice was removed by the person. */
  dismissed: boolean;
  /** A verified email address exists. */
  emailReady: boolean;
}

export interface ReviewRequestInput {
  now: Date;
  status: 'waiting' | 'asked';
  completedAt: Date;
  firstSentAt: Date | null;
  rules: ReviewRequestRules;
  facts: ReviewRequestFacts;
}

export type ReviewRequestDecision =
  | { do: 'bell' }
  | { do: 'email' }
  | { do: 'wait'; until: Date }
  | { do: 'close'; reason: ReviewRequestCloseReason };

const close = (reason: ReviewRequestCloseReason): ReviewRequestDecision => ({ do: 'close', reason });

/** What happens to one request now. The weekly budget and the quiet hours are the worker's (they only delay). */
export function reviewRequestDecision(input: ReviewRequestInput): ReviewRequestDecision {
  const { now, status, completedAt, firstSentAt, rules, facts } = input;
  if (facts.testAccount) return close('test_account');
  if (facts.optedOut) return close('opted_out');
  if (facts.changed) return close('order_changed');
  if (facts.refund) return close('refund');
  if (facts.faultyItem) return close('faulty_item');
  if (facts.unreviewed === 0) return close('reviewed');
  if (status === 'asked') {
    // Any answer to the bell is an answer: only an ignored one is followed by the email.
    if (facts.anyReview) return close('reviewed');
    if (facts.opened) return close('opened');
    if (facts.dismissed) return close('dismissed');
  }
  const bellNext = status === 'waiting' && rules.bellOn;
  if (!bellNext && !rules.emailOn) return close('switched_off');
  if (!bellNext && !facts.emailReady) return close('no_channel');
  if (now.getTime() > reviewRequestEndsAt(completedAt, rules).getTime()) return close('expired');
  if (facts.openTicket) return { do: 'wait', until: new Date(now.getTime() + DAY_MS) };

  let due = askDueAt(completedAt, bellNext ? rules.bellDays : rules.emailDays);
  if (status === 'asked' && firstSentAt) {
    // A bell that went late (budget, an open support request) keeps its distance to the email.
    const gap = askDueAt(firstSentAt, Math.max(1, rules.emailDays - rules.bellDays));
    if (gap.getTime() > due.getTime()) due = gap;
  }
  if (now.getTime() < due.getTime()) return { do: 'wait', until: due };
  return { do: bellNext ? 'bell' : 'email' };
}

/** "Bosch brake pad and 2 more" / "Bosch ब्रेक पैड और 2 और चीज़ें": names only, never a price (lock-screen rule). */
export function reviewItemsPhrase(locale: 'en' | 'hi', names: readonly string[]): string {
  const first = names[0] ?? '';
  const others = names.length - 1;
  if (others <= 0) return first;
  if (locale === 'hi') return `${first} और ${String(others)} और ${others === 1 ? 'चीज़' : 'चीज़ें'}`;
  return `${first} and ${String(others)} more`;
}
