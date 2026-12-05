/**
 * Pull cord (founder pick 8A, 2026-12-04; My Garage bay lamp): the cord's maths, the tap / drag / keyboard decision,
 * and the bay-light preference kept on this device. The DOM side runs against a tiny fake element (no jsdom here).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CORD_ARM_PX,
  CORD_SPRING_MS,
  CORD_TAP_MS,
  attachPullCord,
  cordPull,
  springFrames,
} from '../src/lib/pull-cord';
import { BAY_LIGHT_KEY, readBayLight, saveBayLight } from '../src/lib/garage/bay-light';

describe('cord maths', () => {
  it('follows the finger for the first 40 px, then stretches at 0.3 and stops at 90', () => {
    expect(cordPull(-20)).toBe(0);
    expect(cordPull(0)).toBe(0);
    expect(cordPull(25)).toBe(25);
    expect(cordPull(40)).toBe(40);
    expect(cordPull(50)).toBeCloseTo(43);
    expect(cordPull(140)).toBe(70);
    expect(cordPull(1000)).toBe(90);
  });

  it('springs back past the rest point and settles at 0 (demo keyframes)', () => {
    expect(springFrames(60)).toEqual([60, -6, 3, -1, 0]);
  });

  it('uses the demo timings', () => {
    expect([CORD_ARM_PX, CORD_TAP_MS, CORD_SPRING_MS]).toEqual([28, 120, 420]);
  });
});

type Handler = (e: Record<string, unknown>) => void;
function fakeEl() {
  const handlers = new Map<string, Handler>();
  const animations: { kf: unknown; cancel: () => void }[] = [];
  const el = {
    style: { transform: '' },
    addEventListener: (type: string, h: Handler) => handlers.set(type, h),
    removeEventListener: (type: string) => handlers.delete(type),
    setPointerCapture: () => undefined,
    getAnimations: () => [],
    animate: (kf: unknown) => {
      const a = { kf, cancel: () => undefined, finished: Promise.resolve() };
      animations.push(a);
      return a;
    },
  };
  const fire = (type: string, e: Record<string, unknown> = {}) => {
    handlers.get(type)?.({ stopPropagation: () => undefined, preventDefault: () => undefined, ...e });
  };
  return { el: el as unknown as HTMLElement, handlers, animations, fire };
}

function setup(reduced = false) {
  const btn = fakeEl();
  const line = fakeEl();
  const knob = fakeEl();
  const pulls: { via: string; delay: number }[] = [];
  const detach = attachPullCord({
    handle: btn.el,
    line: line.el,
    knob: knob.el,
    restPx: 34,
    reduced: () => reduced,
    onPull: (via, delay) => pulls.push({ via, delay }),
  });
  return { btn, line, knob, pulls, detach };
}

describe('attachPullCord', () => {
  it('a click (mouse, touch tap, Enter, Space or a screen reader) pulls once, after the 120 ms tug', () => {
    const { btn, line, pulls } = setup();
    btn.fire('click', { detail: 0 });
    btn.fire('click', { detail: 1 });
    expect(pulls).toEqual([
      { via: 'tap', delay: CORD_TAP_MS },
      { via: 'tap', delay: CORD_TAP_MS },
    ]);
    expect(line.animations.length).toBeGreaterThan(0);
  });

  it('a drag past the arm point pulls on release, and the click that follows the drag is ignored', () => {
    const { btn, pulls } = setup();
    btn.fire('pointerdown', { button: 0, clientY: 100, pointerId: 1 });
    btn.fire('pointermove', { clientY: 100 + CORD_ARM_PX + 6 });
    expect(pulls).toEqual([]);
    btn.fire('pointerup', { clientY: 100 + CORD_ARM_PX + 6 });
    expect(pulls).toEqual([{ via: 'drag', delay: 0 }]);
    btn.fire('click', { detail: 1 });
    expect(pulls).toHaveLength(1);
  });

  it('a short drag that never reaches the arm point springs back and counts as a tap (shaky hands still switch)', () => {
    const { btn, line, pulls } = setup();
    btn.fire('pointerdown', { button: 0, clientY: 100, pointerId: 1 });
    btn.fire('pointermove', { clientY: 115 });
    btn.fire('pointerup', { clientY: 115 });
    // Pulled on release, not on the click: a touch browser sends no click after a 15 px slide.
    expect(pulls).toEqual([{ via: 'tap', delay: 0 }]);
    expect(line.animations.length).toBe(1); // the spring back
    btn.fire('click', { detail: 1 });
    expect(pulls).toHaveLength(1);
  });

  it('a press without movement is a tap with the tug, pulled on release; its click is not counted again', () => {
    const { btn, pulls } = setup();
    btn.fire('pointerdown', { button: 0, clientY: 100, pointerId: 1 });
    btn.fire('pointerup', { clientY: 101 });
    expect(pulls).toEqual([{ via: 'tap', delay: CORD_TAP_MS }]);
    btn.fire('click', { detail: 1 });
    expect(pulls).toHaveLength(1);
  });

  it('a click long after a pointer press still pulls (keyboard after mouse)', () => {
    vi.useFakeTimers();
    const { btn, pulls } = setup();
    btn.fire('pointerdown', { button: 0, clientY: 100, pointerId: 1 });
    btn.fire('pointerup', { clientY: 100 });
    btn.fire('click', { detail: 1 });
    vi.advanceTimersByTime(2000);
    btn.fire('click', { detail: 0 });
    expect(pulls).toHaveLength(2);
    vi.useRealTimers();
  });

  it('reduced motion: the pull is instant and nothing animates', () => {
    const { btn, line, knob, pulls } = setup(true);
    btn.fire('click', { detail: 0 });
    btn.fire('pointerdown', { button: 0, clientY: 0, pointerId: 1 });
    btn.fire('pointermove', { clientY: 80 });
    btn.fire('pointerup', { clientY: 80 });
    expect(pulls).toEqual([
      { via: 'tap', delay: 0 },
      { via: 'drag', delay: 0 },
    ]);
    expect(line.animations).toHaveLength(0);
    expect(knob.animations).toHaveLength(0);
    expect(line.el.style.transform).toBe('scaleY(1)');
  });

  it('detach removes every listener', () => {
    const { btn, detach } = setup();
    expect(btn.handlers.size).toBeGreaterThan(0);
    detach();
    expect(btn.handlers.size).toBe(0);
  });
});

describe('bay light preference (this device only, not account data)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const store = (init: Record<string, string> = {}) => {
    const m = new Map(Object.entries(init));
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => m.get(k) ?? null,
        setItem: (k: string, v: string) => m.set(k, v),
      },
    });
    return m;
  };

  it('is on unless this device saved "off"', () => {
    store();
    expect(readBayLight()).toBe(true);
    store({ [BAY_LIGHT_KEY]: 'off' });
    expect(readBayLight()).toBe(false);
    store({ [BAY_LIGHT_KEY]: 'garbage' });
    expect(readBayLight()).toBe(true);
  });

  it('saves on and off', () => {
    const m = store();
    saveBayLight(false);
    expect(m.get(BAY_LIGHT_KEY)).toBe('off');
    saveBayLight(true);
    expect(m.get(BAY_LIGHT_KEY)).toBe('on');
  });

  it('a browser that refuses storage reads as on and never throws', () => {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => {
          throw new Error('denied');
        },
        setItem: () => {
          throw new Error('denied');
        },
      },
    });
    expect(readBayLight()).toBe(true);
    expect(() => {
      saveBayLight(false);
    }).not.toThrow();
  });
});
