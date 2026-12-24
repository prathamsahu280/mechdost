import type { ClientEvents } from '@mechdost/shared/analytics';
import { track } from '@/lib/analytics';
import { reportClientError } from '@/lib/error-reporting';
import { analyticsAuthCode } from './auth-errors';

/**
 * Why a sign-in, sign-up or reset step failed (incident 2026-12-24: the exchange failed three times for a new customer and
 * the reason was thrown away). Two places: the `auth_code_failed` event (visitors who allow analytics) and the error
 * reports we already get for everyone (Sentry; an operational error, no consent needed: spec 12, "essential events"). A
 * stage and a code only: no phone, email, name, account or typed text.
 */
export type AuthStage = ClientEvents['auth_code_failed']['stage'];

const field = (of: unknown, key: string): unknown =>
  typeof of === 'object' && of !== null && key in of ? (of as Record<string, unknown>)[key] : undefined;

/** The browser's own storage failed (`store/…`), which Firebase reports as `auth/internal-error`; null for anything else. */
function storageCode(err: unknown): string | null {
  const cause = field(field(err, 'customData'), 'originalError') ?? err;
  if (field(cause, 'message') === 'DB_TIMEOUT') return 'store/timeout';
  if (field(cause, 'name') === 'QuotaExceededError') return 'store/quota';
  return cause === err ? null : 'store/other';
}

/** The code of a Firebase error. */
export function authFailCode(err: unknown): string {
  const code = field(err, 'code');
  return storageCode(err) ?? analyticsAuthCode(typeof code === 'string' ? code : undefined);
}

/** The code of an answer of our API; `null` = no answer came. */
export function apiFailCode(res: { status: number } | null, code: string | undefined): string {
  if (!res) return 'net/lost';
  return code && /^[A-Z0-9_]{1,60}$/.test(code) ? `api/${code}` : `http/${String(res.status)}`;
}

/** The person's own slip or a limit that did its work: counted, not reported as a fault. */
const EXPECTED: ReadonlySet<string> = new Set([
  'auth/invalid-verification-code',
  'auth/code-expired',
  'auth/invalid-phone-number',
  'auth/too-many-requests',
  'auth/email-already-in-use',
  'api/INVALID_CREDENTIALS',
  'api/ACCOUNT_LOCKED',
  'api/ACCOUNT_BLOCKED',
  'api/ACCOUNT_DEACTIVATED',
]);

export function authFailed(stage: AuthStage, code: string): void {
  track('auth_code_failed', { stage, code, path: window.location.pathname });
  if (EXPECTED.has(code)) return;
  const error = new Error(`Sign-in step failed: ${stage} (${code})`);
  // The name keeps the reasons apart: Sentry groups by stack and name, and the stack is always this function.
  error.name = `SignInStepFailed ${stage} ${code}`;
  reportClientError(error);
}
