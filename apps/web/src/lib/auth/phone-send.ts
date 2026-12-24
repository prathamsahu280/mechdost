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

export const timedOut = (err: unknown): boolean =>
  typeof err === 'object' && err !== null && 'timedOut' in err && err.timedOut === true;

/** No code at all (Google's scripts reject with nothing) counts as a passing fault. */
function mayPass(err: unknown): boolean {
  if (timedOut(err)) return false;
  const code = codeOf(err);
  if (!code || PASSING.has(code)) return true;
  return analyticsAuthCode(code) === 'unknown' && !REFUSED.test(code.toLowerCase());
}

/** A closed reCAPTCHA challenge never settles a send: give up after this long (a11y review 2026-11-09). Both tries share it. */
export const SEND_LIMIT_MS = 60_000;
/** A send takes up to ten seconds (staff, measured 2026-12-02): with less than that left, a second try is no real one. */
const SHORTEST_TRY_MS = 10_000;
const RETRY_PAUSE_MS = 700;
export const shortPause = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, RETRY_PAUSE_MS);
  });

/** Both reasons, so that what the second try met (often a limit) does not hide what went wrong before it. */
export class BothTriesFailed extends Error {
  constructor(
    readonly first: unknown,
    readonly last: unknown,
  ) {
    super('both tries of a send failed');
    this.name = 'BothTriesFailed';
  }
}

export interface RetryOptions {
  /** Nobody waits for this send any more, or the person asked again themselves: no second try. */
  over?: () => boolean;
  pause?: () => Promise<void>;
  now?: () => number;
}

/**
 * Run `attempt`; when it fails in a way that may pass, run it once more after a short pause with `retry = true` (the caller
 * then builds a new verifier on a fresh host) and report the first error through `onRetry`. Never more than one retry.
 * `limitMs` is what a try may take: the second one gets what the first has left, so a dead connection is told after a minute,
 * not two.
 */
export async function sendWithOneRetry<T>(
  attempt: (retry: boolean, limitMs: number) => Promise<T>,
  onRetry: (firstCode: string | undefined) => void,
  { over = () => false, pause = shortPause, now = Date.now }: RetryOptions = {},
): Promise<T> {
  const started = now();
  let first: unknown;
  let left: number;
  try {
    return await attempt(false, SEND_LIMIT_MS);
  } catch (err) {
    left = started + SEND_LIMIT_MS - now();
    if (!mayPass(err) || left < SHORTEST_TRY_MS || over()) throw err;
    first = err;
  }
  await pause();
  if (over()) throw first;
  onRetry(codeOf(first));
  try {
    return await attempt(true, left);
  } catch (last) {
    throw new BothTriesFailed(first, last);
  }
}
