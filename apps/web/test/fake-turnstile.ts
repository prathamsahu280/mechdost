import { vi } from 'vitest';

/** One widget the code asked Cloudflare for, and the buttons to play Cloudflare with. */
export interface FakeWidget {
  id: string;
  host: FakeEl;
  /** `interaction-only` = hidden unless Cloudflare must ask; `always` = on screen. */
  appearance: string;
  removed: boolean;
  token: (t: string) => void;
  error: () => void;
  expired: () => void;
  timeout: () => void;
  interactive: (on: boolean) => void;
}
export interface FakeEl {
  isConnected: boolean;
  clientWidth: number;
  scrollIntoView: () => void;
  appendChild: (child: FakeEl) => void;
  remove: () => void;
  parent: FakeEl | null;
}
type Options = Record<string, unknown> & { appearance: string };

export const fakeEl = (): FakeEl => {
  const el: FakeEl = {
    isConnected: true,
    clientWidth: 360,
    scrollIntoView: () => undefined,
    appendChild: (child) => {
      child.parent = el;
    },
    remove: () => {
      el.isConnected = false;
    },
    parent: null,
  };
  return el;
};

/** Cloudflare's script and just enough of a page for `lib/auth/turnstile.ts`. `onExecute` answers by itself. */
export function fakeTurnstile(onExecute: (w: FakeWidget) => void = () => undefined) {
  const widgets: FakeWidget[] = [];
  const page = { container: fakeEl() };
  const call = (o: Options, name: string, ...args: unknown[]) => {
    (o[name] as ((...a: unknown[]) => void) | undefined)?.(...args);
  };
  vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'test-key');
  vi.stubGlobal('window', {
    turnstile: {
      render: (host: FakeEl, o: Options) => {
        const w: FakeWidget = {
          id: `w${String(widgets.length + 1)}`,
          host,
          appearance: o.appearance,
          removed: false,
          token: (t) => {
            call(o, 'callback', t);
          },
          error: () => {
            call(o, 'error-callback');
          },
          expired: () => {
            call(o, 'expired-callback');
          },
          timeout: () => {
            call(o, 'timeout-callback');
          },
          interactive: (on) => {
            call(o, on ? 'before-interactive-callback' : 'after-interactive-callback');
          },
        };
        widgets.push(w);
        return w.id;
      },
      execute: (id: string) => {
        const w = widgets.find((x) => x.id === id);
        if (w) onExecute(w);
      },
      reset: () => undefined,
      remove: (id: string) => {
        const w = widgets.find((x) => x.id === id);
        if (w) w.removed = true;
      },
    },
  });
  vi.stubGlobal('document', { getElementById: () => page.container, createElement: fakeEl });
  return {
    widgets,
    page,
    /** The widget asked for as number `n` (from 0). */
    widget: (n: number): FakeWidget => {
      const w = widgets[n];
      if (!w) throw new Error(`no widget ${String(n)}`);
      return w;
    },
  };
}
