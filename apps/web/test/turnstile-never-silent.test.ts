/**
 * The founder's own sign-in, 2026-12-24 19:41: "Still checking your browser…" for 44.6 s with nothing to press. The check
 * started while he typed never answered; the button waited for it until its 60 s were over, and a new check then answered
 * at once. Now a check that is silent for a few seconds after the press gets a visible one beside it, and the first answer
 * counts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeTurnstile } from './fake-turnstile';

let cf: ReturnType<typeof fakeTurnstile>;
const load = () => import('../src/lib/auth/turnstile');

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

/** Presses the button; collects what the form hears. */
async function press() {
  const m = await load();
  const heard: string[] = [];
  const result: { token?: string; error?: string } = {};
  void m
    .turnstileToken(
      'login-turnstile',
      'en',
      (on) => heard.push(on ? 'shown' : 'hidden'),
      (on) => heard.push(on ? 'slow' : 'not slow'),
    )
    .then(
      (t) => (result.token = t),
      (e: unknown) => (result.error = (e as Error).message),
    );
  await vi.advanceTimersByTimeAsync(0);
  return { heard, result };
}

describe('a bot check that does not answer', () => {
  it('the check started while typing hangs: 5 s after the press a visible one is there, and its answer signs in', async () => {
    const m = await load();
    m.prefetchTurnstileToken('login-turnstile', 'en');
    await vi.advanceTimersByTimeAsync(15_000); // typing
    const { heard, result } = await press();
    expect(cf.widgets).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(cf.widgets).toHaveLength(2);
    expect(cf.widget(1).appearance).toBe('always');
    expect(heard).toEqual(['shown']); // labelled and announced, and counted as shown in `auth_timing`
    cf.widget(1).token('visible-token');
    await vi.advanceTimersByTimeAsync(0);
    expect(result.token).toBe('visible-token');
    expect(heard).toEqual(['shown', 'hidden']);
    expect(cf.widgets.every((w) => w.removed)).toBe(true);
  });
  it('the slow one is not thrown away: if it answers first, that counts', async () => {
    const { result } = await press();
    await vi.advanceTimersByTimeAsync(7_000);
    expect(cf.widget(0).removed).toBe(false);
    cf.widget(0).token('slow-but-fine');
    await vi.advanceTimersByTimeAsync(0);
    expect(result.token).toBe('slow-but-fine');
    expect(cf.widget(1).removed).toBe(true);
  });
  it('a quick check stays invisible', async () => {
    const { heard, result } = await press();
    await vi.advanceTimersByTimeAsync(1_000);
    cf.widget(0).token('quick');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(result.token).toBe('quick');
    expect(cf.widgets).toHaveLength(1);
    expect(heard).toEqual([]);
  });
  it('Cloudflare is already asking the person: no second box beside it', async () => {
    const { heard } = await press();
    cf.widget(0).interactive(true);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(cf.widgets).toHaveLength(1);
    expect(heard).toEqual(['shown']);
  });
  it('and none appears later when the hidden one wants to ask after all', async () => {
    const { heard } = await press();
    await vi.advanceTimersByTimeAsync(5_000);
    cf.widget(0).interactive(true);
    expect(cf.widget(0).removed).toBe(true);
    expect(heard).toEqual(['shown']);
  });
  it('the visible one reports an error while the hidden one is silent: a new visible one, at once', async () => {
    const { heard, result } = await press();
    await vi.advanceTimersByTimeAsync(5_000);
    cf.widget(1).error();
    await vi.advanceTimersByTimeAsync(0);
    expect(cf.widgets).toHaveLength(3);
    expect(cf.widget(2).appearance).toBe('always');
    expect(cf.widget(0).removed).toBe(false);
    cf.widget(2).token('third');
    await vi.advanceTimersByTimeAsync(0);
    expect(result.token).toBe('third');
    expect(heard).toEqual(['shown', 'hidden']);
  });
  it('no more to show: it says so then, not a minute later', async () => {
    const { result } = await press();
    await vi.advanceTimersByTimeAsync(5_000);
    cf.widget(1).error();
    await vi.advanceTimersByTimeAsync(0);
    cf.widget(2).error();
    await vi.advanceTimersByTimeAsync(0);
    expect(result.error).toBe('turnstile error');
    expect(cf.widgets).toHaveLength(3);
    expect(cf.widgets.every((w) => w.removed)).toBe(true);
  });
  it('a broken visible one never costs the person the box that asks', async () => {
    const { result } = await press();
    await vi.advanceTimersByTimeAsync(5_000);
    cf.widget(1).error();
    cf.widget(0).interactive(true); // before the broken one was replaced
    await vi.advanceTimersByTimeAsync(0);
    const asking = cf.widgets.filter((w) => !w.removed);
    expect(asking.length).toBeGreaterThan(0);
    asking.at(-1)?.token('answered');
    await vi.advanceTimersByTimeAsync(0);
    expect(result.token).toBe('answered');
  });
  it('a question nobody answered in time is asked again, on screen', async () => {
    const { result } = await press();
    cf.widget(0).interactive(true);
    cf.widget(0).timeout();
    await vi.advanceTimersByTimeAsync(0);
    expect(cf.widgets).toHaveLength(2);
    expect(cf.widget(1).appearance).toBe('always');
    cf.widget(1).token('second');
    await vi.advanceTimersByTimeAsync(0);
    expect(result.token).toBe('second');
  });
  it('the script never downloads: an answer after 15 s, and the next press downloads it again', async () => {
    const scripts: { src?: string; onload?: () => void }[] = [];
    const container = cf.page.container;
    vi.stubGlobal('window', {});
    vi.stubGlobal('document', {
      getElementById: () => container,
      createElement: () => {
        const s = {};
        scripts.push(s);
        return s;
      },
      head: { appendChild: () => undefined },
    });
    const first = await press();
    await vi.advanceTimersByTimeAsync(15_000);
    expect(first.result.error).toBe('turnstile script timed out');
    await press();
    expect(scripts).toHaveLength(2);
  });
});
