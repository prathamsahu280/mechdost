import { afterEach, describe, expect, it } from 'vitest';
import { DEMO_MOTION_KEY } from '../src/lib/motion';
import { paymentNoteShakes } from '../src/lib/payment-note-shake';
import { SHAKE_MS, SHAKE_OFFSETS_PX, shake } from '../src/lib/shake';

/** Pick 5B (founder 2026-12-04): only the field shakes; reduced motion and the admin switch stop it. */
function fakeBrowser(opts: { reduce?: boolean; off?: string | null; stored?: string } = {}) {
  const data = new Map<string, string>(opts.stored ? [[DEMO_MOTION_KEY, opts.stored]] : []);
  Object.assign(globalThis, {
    window: {
      localStorage: { getItem: (k: string) => data.get(k) ?? null },
      matchMedia: (q: string) => ({ matches: q.includes('reduce') && opts.reduce === true }),
    },
    document: {
      documentElement: { getAttribute: (n: string) => (n === 'data-motion-off' ? (opts.off ?? null) : null) },
    },
  });
}

interface FakeAnim {
  id: string;
  cancelled: boolean;
  cancel: () => void;
}
function fakeEl() {
  const calls: { frames: Keyframe[]; options: KeyframeAnimationOptions }[] = [];
  const running: FakeAnim[] = [];
  const el = {
    animate(frames: Keyframe[], options: KeyframeAnimationOptions) {
      calls.push({ frames, options });
      const a: FakeAnim = {
        id: '',
        cancelled: false,
        cancel() {
          a.cancelled = true;
        },
      };
      running.push(a);
      return a;
    },
    getAnimations: () => running.filter((a) => !a.cancelled),
  };
  return { el: el as unknown as Element, calls, running };
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'window');
  Reflect.deleteProperty(globalThis, 'document');
});

describe('shake (pick 5B)', () => {
  it('moves the element sideways once: 0, −10, 10, −6, 6, −3, 0 px in 360 ms, transform only', () => {
    fakeBrowser();
    const { el, calls } = fakeEl();
    expect(shake(el)).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.options.duration).toBe(SHAKE_MS);
    expect(calls[0]?.frames.map((f) => f.transform)).toEqual(
      SHAKE_OFFSETS_PX.map((x) => `translateX(${String(x)}px)`),
    );
    expect(calls[0]?.frames.every((f) => Object.keys(f).join() === 'transform')).toBe(true);
  });

  it('a second wrong try restarts the shake instead of stacking two', () => {
    fakeBrowser();
    const { el, running } = fakeEl();
    shake(el);
    shake(el);
    expect(running).toHaveLength(2);
    expect(running[0]?.cancelled).toBe(true);
    expect(running[1]?.cancelled).toBe(false);
  });

  it('does nothing under reduced motion', () => {
    fakeBrowser({ reduce: true });
    const { el, calls } = fakeEl();
    expect(shake(el)).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('does nothing when the admin switch is off (server attribute or demo copy)', () => {
    fakeBrowser({ off: 'wrongCodeShake' });
    expect(shake(fakeEl().el)).toBe(false);
    fakeBrowser({ stored: JSON.stringify({ wrongCodeShake: false }) });
    expect(shake(fakeEl().el)).toBe(false);
    fakeBrowser({ stored: JSON.stringify({ accountMenuGrow: false }) });
    expect(shake(fakeEl().el)).toBe(true);
  });

  it('a missing element or a browser without WAAPI is a no-op', () => {
    fakeBrowser();
    expect(shake(null)).toBe(false);
    expect(shake({} as Element)).toBe(false);
  });
});

describe('payment note shake (pick 5B)', () => {
  it('shakes after a failed payment and after the customer closes the payment window (founder 2026-12-05)', () => {
    expect(paymentNoteShakes('failed')).toBe(true);
    expect(paymentNoteShakes('cancelled')).toBe(true);
  });

  it('stays still for notes that are not a payment the customer tried', () => {
    for (const reason of ['sign_in', 'verify_email', 'unavailable', 'cart_changed', 'not_confirmed', 'api'])
      expect(paymentNoteShakes(reason)).toBe(false);
  });
});
