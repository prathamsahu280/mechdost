/**
 * Pure rules for sending a phone code (2026-12-01, unit-tested without the SDK or a browser). Production showed
 * `auth/invalid-recaptcha-token` on the send step (iPhone, Safari): a reCAPTCHA token Firebase refuses is cheap to get
 * again, so the send retries once with a brand-new verifier before the person sees a failure.
 */

/** A warmed verifier rendered while the person typed holds a token that goes stale; older than this it is replaced. */
export const WARM_MAX_AGE_MS = 90_000;

/** True while a verifier rendered at `createdAt` can still be used for the send. */
export function warmVerifierUsable(createdAt: number, now: number): boolean {
  return now >= createdAt && now - createdAt < WARM_MAX_AGE_MS;
}

/** Firebase codes that mean "the reCAPTCHA token was refused": a new verifier gets a new token. */
export function isCaptchaRejection(code: string | undefined): boolean {
  return code === 'auth/invalid-recaptcha-token' || code === 'auth/captcha-check-failed';
}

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

/**
 * Run `attempt`; when it throws a refused-token error (not a timeout), run it once more with `retry = true`
 * (the caller then builds a new verifier on a fresh host) and report the first code through `onRetry`.
 * Never more than one retry; the second error is thrown as is.
 */
export async function sendWithCaptchaRetry<T>(
  attempt: (retry: boolean) => Promise<T>,
  onRetry: (firstCode: string) => void,
): Promise<T> {
  try {
    return await attempt(false);
  } catch (err) {
    const code = codeOf(err);
    if (!code || timedOut(err) || !isCaptchaRejection(code)) throw err;
    onRetry(code);
    return attempt(true);
  }
}
