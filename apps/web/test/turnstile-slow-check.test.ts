/**
 * Report 2026-11-25 (staff sign-in): "We couldn't finish the security check" appeared while Cloudflare's widget was
 * still "Verifying…" (the 20 s give-up fired on a slow but working widget). A working widget is now waited for up to
 * a hard cap, and only a real widget error fails at once. Since 2026-12-24 a second, visible check stands beside a silent
 * one after 5 s (`turnstile-never-silent.test.ts`), so "still checking" is only said while the script is not there yet.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeTurnstile } from './fake-turnstile';

let cf: ReturnType<typeof fakeTurnstile>;

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  cf = fakeTurnstile();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('a slow but working Cloudflare check', () => {
  it('is still waited for at 38 s and gives the token when it comes', async () => {
    const m = await import('../src/lib/auth/turnstile');
    let token: string | null = null;
    let failed: unknown = null;
    void m
      .turnstileToken('login-turnstile', 'en')
      .then((t) => (token = t))
      .catch((e: unknown) => (failed = e));
    await vi.advanceTimersByTimeAsync(38_000); // the old code had given up at 20 s
    expect(failed).toBeNull();
    expect(token).toBeNull();
    cf.widget(0).token('late-token');
    await vi.advanceTimersByTimeAsync(0);
    expect(token).toBe('late-token');
  });

  it('fails only at the hard cap (60 s), with the hidden and the visible check tried', async () => {
    const m = await import('../src/lib/auth/turnstile');
    let failed: Error | null = null;
    void m.turnstileToken('login-turnstile', 'en').catch((e: unknown) => (failed = e as Error));
    await vi.advanceTimersByTimeAsync(59_000);
    expect(failed).toBeNull();
    await vi.advanceTimersByTimeAsync(2_000);
    expect((failed as Error | null)?.message).toBe('turnstile timed out');
    expect(cf.widgets).toHaveLength(2);
  });

  it('a real widget error fails at once and is retried once with a clean widget', async () => {
    const m = await import('../src/lib/auth/turnstile');
    let token: string | null = null;
    void m.turnstileToken('login-turnstile', 'en').then((t) => (token = t));
    await vi.advanceTimersByTimeAsync(100);
    cf.widget(0).error();
    await vi.advanceTimersByTimeAsync(0);
    expect(cf.widgets).toHaveLength(2); // the silent retry
    expect(cf.widget(1).appearance).toBe('interaction-only');
    cf.widget(1).token('second-try');
    await vi.advanceTimersByTimeAsync(0);
    expect(token).toBe('second-try');
  });

  it('"still checking" is said 8 s after the press, not of a check started while typing, while the script is not there', async () => {
    const container = cf.page.container;
    vi.stubGlobal('window', {});
    vi.stubGlobal('document', {
      getElementById: () => container,
      createElement: () => ({}),
      head: { appendChild: () => undefined },
    });
    const m = await import('../src/lib/auth/turnstile');
    const slow: boolean[] = [];
    m.prefetchTurnstileToken('login-turnstile', 'en');
    await vi.advanceTimersByTimeAsync(4_000); // typing: the form says nothing
    void m.turnstileToken('login-turnstile', 'en', undefined, (on) => slow.push(on)).catch(() => undefined);
    await vi.advanceTimersByTimeAsync(7_900);
    expect(slow).toEqual([]);
    await vi.advanceTimersByTimeAsync(200);
    expect(slow).toEqual([true]);
  });

  it('an expired token before it was used fails the check at once', async () => {
    const m = await import('../src/lib/auth/turnstile');
    let failed: unknown = null;
    void m.turnstileToken('login-turnstile', 'en').catch((e: unknown) => (failed = e));
    for (const n of [0, 1, 2]) {
      await vi.advanceTimersByTimeAsync(100);
      cf.widget(n).expired();
    }
    await vi.advanceTimersByTimeAsync(0);
    expect(failed).not.toBeNull();
  });
});
