/**
 * Cloudflare Turnstile in the browser (spec 13): the API refuses password sign-in without a fresh token. The
 * script loads only when a sign-in form needs it. Tokens are single use, so every call runs the check again.
 * Development uses Cloudflare's always-pass test site key (`.env.example`).
 */
import { tokenUsable } from './sign-in-retry';

interface TurnstileApi {
  render(
    el: HTMLElement,
    opts: {
      sitekey: string;
      execution: 'execute';
      appearance: Appearance;
      size: 'flexible' | 'compact';
      language: string;
      callback: (token: string) => void;
      'error-callback': () => void;
      'expired-callback': () => void;
      'timeout-callback': () => void;
      'unsupported-callback': () => void;
      'before-interactive-callback': () => void;
      'after-interactive-callback': () => void;
    },
  ): string;
  execute(widgetId: string): void;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}
/** `interaction-only`: on screen only if Cloudflare must ask. `always`: on screen from the start. */
type Appearance = 'interaction-only' | 'always';

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
/** A hidden check that is silent this long after the press gets a visible one beside it (founder 2026-12-24: 44.6 s of
 *  "Still checking" and nothing to press). The hidden one goes on: on a slow line it may still answer first. */
export const SHOW_AFTER_MS = 5_000;
/** Nothing on screen by then (the script is still downloading): the form says "still checking" (calm status line). */
export const SLOW_AFTER_MS = 8_000;
/** Cloudflare's script did not arrive: fail, and let the next press download it again. */
export const SCRIPT_LIMIT_MS = 15_000;
/** Hard cap from the press. Not applied while a challenge waits for the person. */
export const GIVE_UP_MS = 60_000;
/** Checks one press may start; one that reports an error is replaced silently. */
const MAX_CHECKS = 3;
/** Smaller boxes than this cannot hold Cloudflare's normal widget (300 px). */
const NORMAL_WIDTH = 300;

let loading: Promise<TurnstileApi> | null = null;

/** One check with a widget in a box of its own, so one that hangs never stands in the way of the next. */
interface Check {
  token: Promise<string>;
  at: number;
  el: HTMLElement | null;
  /** Cloudflare's challenge is on screen and waits for the person. */
  asking: boolean;
  /** Who hears of that. */
  hear: (asking: boolean) => void;
  drop: () => void;
}
/** A check started ahead of the submit (first focus in the form): the token is waiting when the button is pressed. */
let warm: Check | null = null;

/** Trying again at once cannot help these. */
const FINAL = new Set([
  'turnstile script timed out',
  'turnstile not configured',
  'turnstile container missing',
]);

/** The early check is only worth waiting for if it runs in the container on screen now (bug 2026-11-24). */
function sameContainer(held: Check, containerId: string): boolean {
  return held.el !== null && held.el.isConnected && held.el === document.getElementById(containerId);
}

/** Fetch the Cloudflare script now (sign-in screen opened), so the check at submit time starts at once. */
export function warmTurnstile(): void {
  load().catch(() => undefined);
}

function load(): Promise<TurnstileApi> {
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    if (window.turnstile) {
      resolve(window.turnstile);
      return;
    }
    const fail = (why: string) => {
      loading = null;
      reject(new Error(why));
    };
    const limit = setTimeout(() => {
      fail('turnstile script timed out');
    }, SCRIPT_LIMIT_MS);
    const s = document.createElement('script');
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => {
      clearTimeout(limit);
      if (window.turnstile) resolve(window.turnstile);
      else fail('turnstile missing');
    };
    s.onerror = () => {
      clearTimeout(limit);
      fail('turnstile failed to load');
    };
    document.head.appendChild(s);
  });
  return loading;
}

function startCheck(containerId: string, locale: string, appearance: Appearance): Check {
  const el = document.getElementById(containerId);
  let remove: (() => void) | null = null;
  let dropped = false;
  const check: Check = {
    at: Date.now(),
    el,
    asking: false,
    hear: () => undefined,
    drop: () => {
      dropped = true;
      remove?.();
      remove = null;
    },
    token: issue(),
  };
  // Whoever waits for the token hears of a failure; a dropped check has nobody left to tell.
  check.token.catch(() => undefined);
  return check;

  async function issue(): Promise<string> {
    const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    if (!siteKey) throw new Error('turnstile not configured');
    if (!el) throw new Error('turnstile container missing');
    const api = await load();
    if (dropped) throw new Error('turnstile check dropped');
    const host = document.createElement('div');
    el.appendChild(host);
    return new Promise<string>((resolve, reject) => {
      const fail = (why: string) => () => {
        reject(new Error(why));
      };
      const ask = (on: boolean) => () => {
        check.asking = on;
        if (on) host.scrollIntoView({ block: 'nearest' });
        check.hear(on);
      };
      const id = api.render(host, {
        sitekey: siteKey,
        execution: 'execute',
        appearance,
        size: el.clientWidth < NORMAL_WIDTH ? 'compact' : 'flexible',
        language: locale,
        callback: resolve,
        'error-callback': fail('turnstile error'),
        'expired-callback': fail('turnstile expired'),
        'timeout-callback': fail('turnstile not answered'),
        'unsupported-callback': fail('turnstile unsupported'),
        'before-interactive-callback': ask(true),
        'after-interactive-callback': ask(false),
      });
      remove = () => {
        // A widget whose container already left the page is gone on Cloudflare's side too; removing it only warns.
        if (host.isConnected && el.isConnected) api.remove(id);
        host.remove();
      };
      api.execute(id);
    });
  }
}

/**
 * Start the check before the person presses the button (they are still typing); `turnstileToken` then returns
 * that token at once while it is fresh. A failure here is silent: the real call just runs its own check.
 */
export function prefetchTurnstileToken(
  containerId: string,
  locale: string,
  onInteractive: (shown: boolean) => void = () => undefined,
): void {
  if (warm && tokenUsable(warm.at, Date.now()) && sameContainer(warm, containerId)) return;
  warm?.drop();
  const mine = startCheck(containerId, locale, 'interaction-only');
  mine.hear = onInteractive;
  warm = mine;
  mine.token.catch(() => {
    mine.drop();
    if (warm === mine) warm = null;
  });
}

/**
 * A fresh token from a widget in `containerId`. `onInteractive(true)` fires when a check is on screen (the form labels it
 * and tells the person), `onInteractive(false)` when it is gone. Uses the check started while typing when there is one;
 * one that is silent for {@link SHOW_AFTER_MS} gets a visible one beside it, and the first token counts.
 */
export function turnstileToken(
  containerId: string,
  locale: string,
  onInteractive: (shown: boolean) => void = () => undefined,
  onSlow: (slow: boolean) => void = () => undefined,
): Promise<string> {
  let held = warm;
  warm = null;
  // A check started in a form that has been replaced (sign-in → "Forgot password") never answers: run a fresh one.
  if (held && !(tokenUsable(held.at, Date.now()) && sameContainer(held, containerId))) {
    held.drop();
    held = null;
  }
  return new Promise<string>((resolve, reject) => {
    const running = new Set<Check>();
    const timers = new Set<ReturnType<typeof setTimeout>>();
    let started = 0;
    let onScreen = false;
    let visible: Check | null = null;
    let slow = false;
    let over = false;

    const tell = (on: boolean) => {
      if (on === onScreen) return;
      onScreen = on;
      onInteractive(on);
    };
    const finish = (settle: () => void) => {
      if (over) return;
      over = true;
      for (const t of timers) clearTimeout(t);
      for (const c of running) c.drop();
      tell(false);
      if (slow) onSlow(false);
      settle();
    };
    const after = (ms: number, run: () => void) => {
      const t = setTimeout(() => {
        timers.delete(t);
        run();
      }, ms);
      timers.add(t);
    };
    const follow = (check: Check) => {
      running.add(check);
      check.hear = (on) => {
        // A visible one is already there for the person: never two boxes.
        if (visible && check !== visible) {
          running.delete(check);
          check.drop();
        } else tell(on);
      };
      if (check.asking) tell(true);
      check.token.then(
        (token) => {
          finish(() => {
            resolve(token);
          });
        },
        (err: unknown) => {
          if (over || !running.delete(check)) return;
          check.drop();
          const lost = check === visible;
          if (lost) visible = null;
          // The person saw a box and it broke: a new one now, or the failure now. A hidden check that is still silent is
          // nothing to wait for with an empty "Security check" on screen.
          if (running.size > 0 && !lost) return;
          const final = err instanceof Error && FINAL.has(err.message);
          if (final || started >= MAX_CHECKS)
            finish(() => {
              reject(err instanceof Error ? err : new Error('turnstile error'));
            });
          else if (lost || onScreen) show();
          else begin();
        },
      );
    };
    const begin = () => {
      started += 1;
      follow(startCheck(containerId, locale, 'interaction-only'));
    };
    const show = () => {
      started += 1;
      visible = startCheck(containerId, locale, 'always');
      follow(visible);
      tell(true);
    };
    const giveUp = (ms: number) => {
      after(ms, () => {
        // A challenge waits for the person: look again later instead of failing under their hands.
        if ([...running].some((c) => c.asking)) giveUp(5_000);
        else
          finish(() => {
            reject(new Error('turnstile timed out'));
          });
      });
    };

    if (held) follow(held);
    else begin();
    after(SHOW_AFTER_MS, () => {
      // Without Cloudflare's script there is nothing to show yet; a script that fails is told by the check itself.
      void load().then(
        () => {
          if (!over && !onScreen && !visible) show();
        },
        () => undefined,
      );
    });
    after(SLOW_AFTER_MS, () => {
      if (onScreen) return;
      slow = true;
      onSlow(true);
    });
    giveUp(GIVE_UP_MS);
  });
}
