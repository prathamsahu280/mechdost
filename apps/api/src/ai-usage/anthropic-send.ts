import Anthropic from '@anthropic-ai/sdk';

/**
 * Sending one paid call to Anthropic (review 2026-12-22). Since SDK 1.17 the client sends a request again when the
 * connection drops while the reply is being read: a reply that is already billed, so one call would be paid twice and
 * metered once. Our clients therefore run with `maxRetries: 0`, and the one resend lives here, where the rule is ours:
 * **a call that may already have been billed is never sent again**. The exception is a 5xx (often "overloaded"): we
 * assume an error reply is not billed (our assumption, not something Anthropic states), so it is sent once more, but its
 * reservation still counts as unknown. A gateway timeout (504, `timeout_error`) is a timeout: the model may have run.
 */
export type Billing = 'none' | 'unknown';
export type Sent<T> = { ok: true; reply: T } | { ok: false; error: unknown; billing: Billing };

/** The first wait before the resend, and the longest wait we accept from `retry-after` (someone is waiting). */
const RESEND_AFTER_MS = 400;
const LONGEST_WAIT_MS = 5_000;

/**
 * Whether a failed `fetch` failed while connecting (DNS, refused, unreachable), so the request never left. Anything
 * else, a reset socket above all, may have been answered.
 */
export function neverOpened(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  // Both address families were tried (IPv6 and IPv4): every attempt must have failed to connect.
  if (error instanceof AggregateError) return error.errors.length > 0 && error.errors.every(neverOpened);
  const { syscall } = error as NodeJS.ErrnoException;
  return syscall === 'connect' || syscall === 'getaddrinfo' || neverOpened(error.cause);
}

const statusOf = (error: unknown): number | undefined => {
  const status: unknown = error instanceof Anthropic.APIError ? error.status : undefined;
  return typeof status === 'number' ? status : undefined;
};

/** `none` only when nothing can have run: no connection, or a 4xx other than a request timeout. */
function billingOf(error: unknown): Billing {
  if (error instanceof Anthropic.APIConnectionError) return neverOpened(error) ? 'none' : 'unknown';
  const status = statusOf(error);
  return status !== undefined && status >= 400 && status < 500 && status !== 408 ? 'none' : 'unknown';
}

/** The provider gave up waiting for its own model: it may have run to the end. */
const timedOutUpstream = (error: unknown): boolean =>
  error instanceof Anthropic.APIError && (error.status === 504 || error.type === 'timeout_error');

/** How long to wait before the one resend, or null when the call must not be sent again. */
function resendDelay(error: unknown): number | null {
  if (timedOutUpstream(error)) return null;
  const status = statusOf(error);
  const again = status === undefined ? neverOpened(error) : status === 409 || status === 429 || status >= 500;
  if (!again) return null;
  const headers = error instanceof Anthropic.APIError ? (error.headers as Headers | undefined) : undefined;
  if (headers?.get('x-should-retry') === 'false') return null;
  const asked =
    Number(headers?.get('retry-after-ms') ?? NaN) || Number(headers?.get('retry-after') ?? NaN) * 1000;
  const delay = asked > 0 ? asked : RESEND_AFTER_MS;
  return delay <= LONGEST_WAIT_MS ? delay : null;
}

/** `send` runs once, or twice when the first failure allows it. `billing` covers both: one unknown makes it unknown. */
export async function sendToAnthropic<T>(send: () => Promise<T>): Promise<Sent<T>> {
  let billing: Billing = 'none';
  for (let resent = false; ; resent = true) {
    try {
      return { ok: true, reply: await send() };
    } catch (error) {
      if (billingOf(error) === 'unknown') billing = 'unknown';
      const delay = resent ? null : resendDelay(error);
      if (delay === null) return { ok: false, error, billing };
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}
