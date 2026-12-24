/**
 * Who asked for a sign-in code, and how far they got (founder 2026-12-24: "if a number requested for a code we should be aware of
 * it right??"; spec 01 "Who asked for a code"). The browser sends the SMS through Google, so it reports the steps to us; the server
 * itself sees the last one, the sign-in. Codes only (`docs/conventions/data-for-ml.md`).
 */
export const CODE_ATTEMPT_KINDS = ['signup', 'reset', 'staff'] as const;
export type CodeAttemptKind = (typeof CODE_ATTEMPT_KINDS)[number];

/** What a browser may report. `finished` is never one of them: only our own sign-in knows it. */
export const CODE_ATTEMPT_STEPS = [
  'requested',
  'sent',
  'send_failed',
  'confirm_failed',
  'confirmed',
] as const;
export type CodeAttemptStep = (typeof CODE_ATTEMPT_STEPS)[number];

/** How far a number got: the furthest step known (moves: `state/code-attempt.ts`). */
export const CODE_ATTEMPT_STATES = [...CODE_ATTEMPT_STEPS, 'finished'] as const;
export type CodeAttemptState = (typeof CODE_ATTEMPT_STATES)[number];

/** Steps within this long after the last one belong to the same attempt: one row per number and kind. */
export const CODE_ATTEMPT_WINDOW_MINUTES = 30;
/** Rows are deleted this many days after the number first asked. The privacy text says the same number: change both. */
export const CODE_ATTEMPT_KEEP_DAYS = 30;

/** Staff follow-up, so that two of us do not call the same person. */
export const CODE_ATTEMPT_MARKS = ['called', 'sorted'] as const;
export type CodeAttemptMark = (typeof CODE_ATTEMPT_MARKS)[number];
export const CODE_ATTEMPT_NOTES = [
  'no_answer',
  'call_again',
  'helped',
  'code_never_came',
  'not_wanted',
  'wrong_number',
  'our_test',
  'other',
] as const;
export type CodeAttemptNote = (typeof CODE_ATTEMPT_NOTES)[number];

/** A failure code as `auth_code_failed` has it (spec 12): a code, never a text. */
export const CODE_ATTEMPT_FAIL_PATTERN =
  '^(auth/[a-z0-9-]{1,60}|api/[A-Z0-9_]{1,60}|http/[0-9]{3}|net/lost|store/(timeout|quota|other)|js/[A-Za-z]{1,40}|unknown)$';

export const CODE_ATTEMPT_REASONS = [
  'wrong_code',
  'code_expired',
  'too_many',
  'robot_check',
  'no_connection',
  'bad_number',
  'browser',
  'google',
] as const;
export type CodeAttemptReason = (typeof CODE_ATTEMPT_REASONS)[number];

const REASON_OF: Readonly<Record<string, CodeAttemptReason>> = {
  'auth/invalid-verification-code': 'wrong_code',
  'auth/code-expired': 'code_expired',
  'auth/session-expired': 'code_expired',
  'auth/too-many-requests': 'too_many',
  'auth/quota-exceeded': 'too_many',
  'auth/captcha-check-failed': 'robot_check',
  'auth/invalid-recaptcha-token': 'robot_check',
  'auth/missing-recaptcha-token': 'robot_check',
  'auth/recaptcha-not-enabled': 'robot_check',
  'auth/invalid-app-credential': 'robot_check',
  'auth/missing-app-credential': 'robot_check',
  'auth/network-request-failed': 'no_connection',
  'net/lost': 'no_connection',
  'auth/invalid-phone-number': 'bad_number',
};

/** The plain reason behind a failure code, for the staff list; `google` for every code of Google's without a word of its own. */
export function codeAttemptReason(code: string): CodeAttemptReason {
  const known = REASON_OF[code];
  if (known) return known;
  return code.startsWith('store/') || code.startsWith('js/') ? 'browser' : 'google';
}
