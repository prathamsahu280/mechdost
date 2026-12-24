/**
 * Bug 2026-11-24 (user): "Forgot password" → "Email me a reset link" stuck on "Sending…", then "We couldn't finish the
 * security check". Console: "[Cloudflare Turnstile] Cannot find Widget …". Cause: typing in the sign-in form starts the
 * check early (prefetch) in that form's container; opening the reset form replaces the container, the early check
 * never answers, and the reset submit waited on it. A prefetched check is only reused for the same, still-mounted
 * container; otherwise a fresh check runs in the container on screen.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeEl, fakeTurnstile } from './fake-turnstile';

let cf: ReturnType<typeof fakeTurnstile>;

beforeEach(() => {
  vi.resetModules();
  cf = fakeTurnstile();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('Turnstile across forms', () => {
  it('a check started in a form that has since been replaced is not waited on', async () => {
    vi.useFakeTimers();
    const m = await import('../src/lib/auth/turnstile');
    m.prefetchTurnstileToken('login-turnstile', 'en');
    await vi.advanceTimersByTimeAsync(0);
    expect(cf.widgets).toHaveLength(1);

    // "Forgot password?" swaps the form: the old container leaves the page, a new one with the same id appears.
    cf.page.container.isConnected = false;
    cf.page.container = fakeEl();

    let token: string | null = null;
    void m.turnstileToken('login-turnstile', 'en').then((t) => (token = t));
    await vi.advanceTimersByTimeAsync(0);
    expect(cf.widgets).toHaveLength(2);
    expect(cf.widget(1).host.parent).toBe(cf.page.container);

    cf.widget(1).token('fresh-token');
    await vi.advanceTimersByTimeAsync(0);
    expect(token).toBe('fresh-token');
  });

  it('a check started in the same form is reused (no second widget)', async () => {
    vi.useFakeTimers();
    const m = await import('../src/lib/auth/turnstile');
    m.prefetchTurnstileToken('login-turnstile', 'en');
    await vi.advanceTimersByTimeAsync(0);
    let token: string | null = null;
    void m.turnstileToken('login-turnstile', 'en').then((t) => (token = t));
    cf.widget(0).token('early-token');
    await vi.advanceTimersByTimeAsync(0);
    expect(token).toBe('early-token');
    expect(cf.widgets).toHaveLength(1);
  });
});
