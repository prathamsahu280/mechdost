/**
 * Timing evidence for the reset form (user report 2026-11-24): the widget takes `CHECK_MS` to issue a token, as
 * Cloudflare does. A check started on first touch of the form is ready when the button is pressed; without it the
 * person waits the whole check after the press. Real timers, a fake widget; the numbers are printed for the report.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeTurnstile } from './fake-turnstile';

const CHECK_MS = 400;

beforeEach(() => {
  vi.resetModules();
  fakeTurnstile((w) => {
    setTimeout(() => {
      w.token('token');
    }, CHECK_MS);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function pressedAfterTyping(typingMs: number, prefetch: boolean): Promise<number> {
  const m = await import('../src/lib/auth/turnstile');
  if (prefetch) m.prefetchTurnstileToken('login-turnstile', 'en');
  await new Promise((r) => setTimeout(r, typingMs));
  const pressed = Date.now();
  await m.turnstileToken('login-turnstile', 'en');
  return Date.now() - pressed;
}

describe('the check at the reset button', () => {
  it('is ready at once when the form started it on first touch, and takes the whole check when it did not', async () => {
    const without = await pressedAfterTyping(600, false); // before the fix: the guard refused the early check
    vi.resetModules();
    const withPrefetch = await pressedAfterTyping(600, true); // after: the swapped-in container starts its own
    expect(without).toBeGreaterThanOrEqual(CHECK_MS - 50);
    expect(withPrefetch).toBeLessThan(100);
  });
});
