/**
 * Pure helpers that make the usual transient sign-in failures heal themselves (2026-11-23 sign-in speed pass).
 * Unit-tested without the SDK or a browser.
 */

/** Cloudflare tokens live 300 s and work once; one held back from earlier is used only while younger than this. */
export const TOKEN_MAX_AGE_MS = 240_000;

/** True while a pre-fetched Turnstile token is still safe to send. */
export function tokenUsable(issuedAt: number, now: number): boolean {
  return now >= issuedAt && now - issuedAt < TOKEN_MAX_AGE_MS;
}

/** How long an early check started in one form stays worth keeping before a touch starts another. */
export const PREFETCH_REUSE_MS = 60_000;

/**
 * Whether touching a form should start the early Cloudflare check. Keyed by the container element, not by time
 * alone: a form swapped in ("Forgot password?") has a new container that never had a check, however recently the
 * previous form started one (user report 2026-11-24: the reset button felt slow because its check only began on
 * submit). The same, still-mounted container is not started twice inside the reuse window.
 */
export function shouldPrefetch(
  last: { el: unknown; at: number } | null,
  container: { isConnected: boolean } | null,
  now: number,
): boolean {
  if (!container) return false;
  if (last?.el !== container) return true;
  return now - last.at >= PREFETCH_REUSE_MS;
}

/**
 * The staff code step finishes with a password sign-in of its own (a second single-use Cloudflare token), so it starts the
 * check as it opens and the token is waiting when the code arrives (user report 2026-11-25: the staff code took over 30 s
 * because the check only began after the code was confirmed).
 */
export const startsEarlyCheck = (step: string): boolean => step === 'staff';

/**
 * Steps that follow a confirmed SMS code: the end of sign-up and of a reset by phone. The code vouches for the person
 * (founder 2026-12-24, spec 01 "A confirmed SMS code is the proof"), so no Cloudflare check is started or waited for there.
 */
const AFTER_CODE_STEPS: ReadonlySet<string> = new Set(['signup-profile', 'forgot-password']);
export const vouchedByCode = (step: string): boolean => AFTER_CODE_STEPS.has(step);

/** Run `attempt`; when `shouldRetry` says its result was a transient failure, run it once more and use that. */
export async function retryOnce<T>(
  attempt: () => Promise<T>,
  shouldRetry: (result: T) => boolean,
): Promise<T> {
  const first = await attempt();
  return shouldRetry(first) ? attempt() : first;
}

/**
 * Holds the staff challenge between the password step and the code step (2026-11-25). It is only taken once the phone
 * code is confirmed: a mistyped code must not spend it, or the next try would run a cold Cloudflare check.
 */
export function createChallengeSlot() {
  let held = '';
  return {
    set(value: string | undefined) {
      held = value ?? '';
    },
    has: () => held !== '',
    /** The challenge, once; empty after. */
    take() {
      const value = held;
      held = '';
      return value;
    },
    clear() {
      held = '';
    },
  };
}

/**
 * One sign-in call that may carry earlier proof of the bot check (the staff challenge, a confirmed SMS code): the proof is used for the
 * first attempt only, and when the API refuses it as a failed bot check (`refused`) the call is made again with a
 * real check (`withCheck`, which may return null when that check itself failed).
 */
export async function attemptWithProof<R>(opts: {
  proof: string | undefined;
  withProof: (proof: string) => Promise<R>;
  withCheck: () => Promise<R | null>;
  refused: (result: R) => boolean;
}): Promise<R | null> {
  let left = opts.proof;
  return retryOnce(
    async () => {
      if (left) {
        const proof = left;
        left = undefined;
        return opts.withProof(proof);
      }
      return opts.withCheck();
    },
    (result) => result !== null && opts.refused(result),
  );
}

/** No try begins later than this after the first one began: a connection that hangs is not waited for five times. */
const LAST_TRY_AFTER_MS = 12_000;

/** Run `attempt` again after each wait for as long as `again` says so; the last result is the answer. */
export async function retryWithWaits<T>(
  attempt: () => Promise<T>,
  again: (result: T) => boolean,
  waitsMs: readonly number[],
  clock: { sleep: (ms: number) => Promise<void>; now: () => number } = {
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => performance.now(),
  },
): Promise<T> {
  const began = clock.now();
  let result = await attempt();
  for (const ms of waitsMs) {
    if (!again(result) || clock.now() - began + ms > LAST_TRY_AFTER_MS) break;
    await clock.sleep(ms);
    result = await attempt();
  }
  return result;
}

/**
 * The token exchange after the API accepted the password: the same token stays good for an hour, so a slow or broken
 * connection gets about ten seconds before the person is asked to do anything (incident 2026-12-24).
 */
export const EXCHANGE_WAITS_MS: readonly number[] = [500, 1500, 3000, 5000];

/** Refusals another try cannot change. */
const FINAL_EXCHANGE_CODES: ReadonlySet<string> = new Set([
  'auth/user-disabled',
  'auth/invalid-custom-token',
  'auth/custom-token-mismatch',
  'auth/too-many-requests',
  'auth/quota-exceeded',
]);

/** `failCode`: the exchange's error code, or null when it worked. */
export const exchangeAgain = (failCode: string | null): boolean =>
  failCode !== null && !FINAL_EXCHANGE_CODES.has(failCode);
