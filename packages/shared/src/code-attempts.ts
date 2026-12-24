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
  'other',
] as const;
export type CodeAttemptReason = (typeof CODE_ATTEMPT_REASONS)[number];

/**
 * Every code our own page can report for asking for and typing a code, with the plain reason staff read. Anybody can send a report,
 * so only these are kept: a made-up code (`auth/call-…-for-your-refund`) would put a stranger's words beside a number that staff are
 * asked to call. A new code of Google's still reaches us in `auth_code_failed` and Sentry; add it here to give it its reason.
 */
const REASON_OF: ReadonlyMap<string, CodeAttemptReason> = new Map(
  Object.entries({
    wrong_code: ['auth/invalid-verification-code', 'auth/missing-verification-code'],
    code_expired: [
      'auth/code-expired',
      'auth/session-expired',
      'auth/invalid-verification-id',
      'auth/missing-verification-id',
    ],
    too_many: ['auth/too-many-requests', 'auth/quota-exceeded'],
    robot_check: [
      'auth/captcha-check-failed',
      'auth/invalid-recaptcha-token',
      'auth/missing-recaptcha-token',
      'auth/recaptcha-not-enabled',
      'auth/invalid-recaptcha-action',
      'auth/invalid-recaptcha-version',
      'auth/missing-recaptcha-version',
      'auth/invalid-app-credential',
      'auth/missing-app-credential',
    ],
    no_connection: ['auth/network-request-failed', 'auth/timeout', 'net/lost'],
    bad_number: ['auth/invalid-phone-number', 'auth/missing-phone-number'],
    browser: [
      'auth/web-storage-unsupported',
      'store/timeout',
      'store/quota',
      'store/other',
      'js/Error',
      'js/TypeError',
      'js/RangeError',
      'js/ReferenceError',
      'js/SyntaxError',
      'js/DOMException',
      'js/AbortError',
      'js/InvalidStateError',
      'js/NotAllowedError',
      'js/SecurityError',
      'js/UnknownError',
    ],
    google: [
      'auth/internal-error',
      'auth/error-code-39',
      'auth/operation-not-allowed',
      'auth/admin-restricted-operation',
      'auth/billing-not-enabled',
      'auth/app-not-authorized',
      'auth/unauthorized-domain',
      'auth/invalid-api-key',
      'auth/argument-error',
      'auth/invalid-req-type',
      'auth/missing-client-type',
      'auth/user-disabled',
      'auth/user-token-expired',
    ],
  } satisfies Record<Exclude<CodeAttemptReason, 'other'>, string[]>).flatMap(([reason, codes]) =>
    codes.map((code) => [code, reason as CodeAttemptReason] as const),
  ),
);

/** The code when it is on our list, else `auth/other`. */
export const knownFailCode = (code: string): string => (REASON_OF.has(code) ? code : 'auth/other');

/** The plain reason behind a failure code, for the staff list; one for all the codes that are not on it. */
export const codeAttemptReason = (code: string): CodeAttemptReason => REASON_OF.get(code) ?? 'other';
