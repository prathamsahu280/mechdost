import { analyticsAuthCode } from './auth-errors';

/**
 * Pure rules for sending a phone code (2026-12-01, unit-tested without the SDK or a browser). A first send can fail for no
 * fault of the person, and their own press on "Resend code" then works (founder 2026-12-25), so the site makes that second
 * try itself, with a brand-new verifier, before anybody sees a failure.
 */

/** A warmed verifier rendered while the person typed holds a token that goes stale; older than this it is replaced. */
export const WARM_MAX_AGE_MS = 90_000;

/** True while a verifier rendered at `createdAt` can still be used for the send. */
export function warmVerifierUsable(createdAt: number, now: number): boolean {
  return now >= createdAt && now - createdAt < WARM_MAX_AGE_MS;
}

/** Each of these is known to pass on a second try; a code that is not here is not tried again. */
const PASSING: ReadonlySet<string> = new Set([
  // The reCAPTCHA token was refused (the SDK: "either invalid or expired"): a new verifier gets a new one.
  'auth/invalid-recaptcha-token',
  'auth/captcha-check-failed',
  'auth/invalid-app-credential',
  // No answer, or one that could not be read.
  'auth/network-request-failed',
  // Google's own fault.
  'auth/internal-error',
]);

/**
 * The SDK turns an answer it has no name for into a code made of the answer's own words. Words of a limit or a refusal, and
 * any number, are never tried again: "Error code: 39" is too many tries with one phone number, and is also seen where SMS to
 * a carrier or region is switched off (decision 2026-12-25).
 */
const REFUSED = /\d|limit|quota|exceed|many|block|denied|forbid|region|disabled|allowed|support|valid/;

/** The error a closed challenge produces: it shares the captcha code but is the person's choice, never retried. */
export function captchaTimeoutError(): Error {
  return Object.assign(new Error('captcha timeout'), { code: 'auth/captcha-check-failed', timedOut: true });
}

const codeOf = (err: unknown): string | undefined =>
  typeof err === 'object' && err !== null && 'code' in err && typeof err.code === 'string'
    ? err.code
    : undefined;

const timedOut = (err: unknown): boolean =>
  typeof err === 'object' && err !== null && 'timedOut' in err && err.timedOut === true;

/** No code at all (Google's scripts reject with nothing) counts as a passing fault. */
function mayPass(err: unknown): boolean {
  if (timedOut(err)) return false;
  const code = codeOf(err);
  if (!code || PASSING.has(code)) return true;
  return analyticsAuthCode(code) === 'unknown' && !REFUSED.test(code.toLowerCase());
}

const RETRY_PAUSE_MS = 700;
export const shortPause = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, RETRY_PAUSE_MS);
  });

/**
 * Run `attempt`; when it fails in a way that may pass, run it once more after a short pause with `retry = true` (the caller
 * then builds a new verifier on a fresh host) and report the first code through `onRetry`. Never more than one retry; the
 * second error is thrown as is. Not when `over` says that nobody waits for it any more, or that they asked again themselves.
 */
export async function sendWithOneRetry<T>(
  attempt: (retry: boolean) => Promise<T>,
  onRetry: (firstCode: string | undefined) => void,
  { over = () => false, pause = shortPause }: { over?: () => boolean; pause?: () => Promise<void> } = {},
): Promise<T> {
  try {
    return await attempt(false);
  } catch (err) {
    if (!mayPass(err) || over()) throw err;
    await pause();
    if (over()) throw err;
    onRetry(codeOf(err));
    return attempt(true);
  }
}
