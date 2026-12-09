import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_MOTION_SWITCHES } from '@mechdost/shared/motion-switches';
import { motionSwitches, saveMotionSwitches } from '../src/demo/motion-switches';
import { DEMO_MOTION_KEY, motionOn, motionSwitchOn } from '../src/lib/motion';

/** Minimal browser stand-in: storage, a reduced-motion answer and the <html data-motion-off> attribute. */
function fakeBrowser(opts: { reduce?: boolean; off?: string | null; failWrites?: boolean } = {}) {
  const data = new Map<string, string>();
  Object.assign(globalThis, {
    window: {
      localStorage: {
        getItem: (k: string) => data.get(k) ?? null,
        setItem: (k: string, v: string) => {
          if (opts.failWrites) throw new Error('QuotaExceededError');
          data.set(k, v);
        },
      },
      matchMedia: (q: string) => ({ matches: q.includes('reduce') && opts.reduce === true }),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    },
    document: {
      documentElement: { getAttribute: (n: string) => (n === 'data-motion-off' ? (opts.off ?? null) : null) },
    },
  });
  return data;
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'window');
  Reflect.deleteProperty(globalThis, 'document');
});

describe('motion switches in the browser (decision 2026-12-04)', () => {
  it('every animation is on by default', () => {
    fakeBrowser();
    expect(motionOn('wrongCodeShake')).toBe(true);
    expect(motionOn('accountMenuGrow')).toBe(true);
    expect(motionSwitches()).toEqual(DEFAULT_MOTION_SWITCHES);
  });

  it('reduced motion stops every animation', () => {
    fakeBrowser({ reduce: true });
    expect(motionOn('wrongCodeShake')).toBe(false);
    expect(motionOn('accountMenuGrow')).toBe(false);
  });

  it('a switch the server listed off on <html> stays off', () => {
    fakeBrowser({ off: 'accountMenuGrow' });
    expect(motionOn('accountMenuGrow')).toBe(false);
    expect(motionOn('wrongCodeShake')).toBe(true);
  });

  it('motionSwitchOn ignores reduced motion (small touches whose reduced form is an instant state)', () => {
    fakeBrowser({ reduce: true });
    expect(motionOn('vehicleAdded')).toBe(false);
    expect(motionSwitchOn('vehicleAdded')).toBe(true);
    fakeBrowser({ off: 'vehicleAdded' });
    expect(motionSwitchOn('vehicleAdded')).toBe(false);
  });

  it('the demo admin turns one off and on again, the other keeps its value', () => {
    const data = fakeBrowser();
    expect(saveMotionSwitches({ wrongCodeShake: false })).toBe(true);
    expect(JSON.parse(data.get(DEMO_MOTION_KEY) ?? '{}')).toEqual({
      ...DEFAULT_MOTION_SWITCHES,
      wrongCodeShake: false,
    });
    expect(motionOn('wrongCodeShake')).toBe(false);
    expect(motionOn('accountMenuGrow')).toBe(true);
    saveMotionSwitches({ wrongCodeShake: true });
    expect(motionOn('wrongCodeShake')).toBe(true);
  });

  it('a broken stored value keeps everything on; a refused write says so', () => {
    const data = fakeBrowser();
    data.set(DEMO_MOTION_KEY, '{not json');
    expect(motionOn('wrongCodeShake')).toBe(true);
    expect(motionSwitches()).toEqual(DEFAULT_MOTION_SWITCHES);
    fakeBrowser({ failWrites: true });
    expect(saveMotionSwitches({ accountMenuGrow: false })).toBe(false);
  });

  it('on the server nothing animates', () => {
    expect(motionOn('wrongCodeShake')).toBe(false);
  });
});
