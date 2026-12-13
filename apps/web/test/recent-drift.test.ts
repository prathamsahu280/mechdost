import { describe, expect, it } from 'vitest';
import {
  DRIFT_MAX_MS,
  DRIFT_PX_PER_SECOND,
  DRIFT_STOP_EVENTS,
  nextDrift,
  shouldDrift,
  type DriftState,
} from '../src/lib/recent-drift';

const go: DriftState = {
  overflows: true,
  reducedMotion: false,
  finePointer: true,
  inView: true,
  tabVisible: true,
  stopped: false,
  elapsedMs: 0,
};

describe('recently viewed intro drift rules', () => {
  it('drifts when the row overflows, motion is allowed, a mouse is present and the row is in view', () => {
    expect(shouldDrift(go)).toBe(true);
  });
  it.each([
    ['row fits', { overflows: false }],
    ['reduced motion', { reducedMotion: true }],
    ['touch or coarse pointer', { finePointer: false }],
    ['off screen', { inView: false }],
    ['hidden tab', { tabVisible: false }],
    ['the shopper touched the row', { stopped: true }],
  ] as const)('does not drift for %s', (_n, patch) => {
    expect(shouldDrift({ ...go, ...patch })).toBe(false);
  });
  it('never lasts five seconds or longer (WCAG 2.2.2 exemption), so it needs no Pause button', () => {
    expect(DRIFT_MAX_MS).toBeLessThanOrEqual(5000);
    expect(shouldDrift({ ...go, elapsedMs: DRIFT_MAX_MS - 1 })).toBe(true);
    expect(shouldDrift({ ...go, elapsedMs: DRIFT_MAX_MS })).toBe(false);
    expect(shouldDrift({ ...go, elapsedMs: DRIFT_MAX_MS + 3000 })).toBe(false);
  });
  it('is over for good once stopped, however little time has passed', () => {
    expect(shouldDrift({ ...go, stopped: true, elapsedMs: 10 })).toBe(false);
  });
  it('lists every way of touching the row as a stop event', () => {
    for (const e of ['pointerenter', 'pointerdown', 'touchstart', 'click', 'wheel', 'focusin', 'keydown'])
      expect(DRIFT_STOP_EVENTS).toContain(e);
  });
  it('moves gently, caps a long frame gap, and stays inside the row for the whole drift', () => {
    expect(nextDrift(0, 500, 1000).left).toBeCloseTo(DRIFT_PX_PER_SECOND * 0.1);
    expect(nextDrift(0, 500, 16).left).toBeCloseTo((DRIFT_PX_PER_SECOND * 16) / 1000);
    expect((DRIFT_PX_PER_SECOND * DRIFT_MAX_MS) / 1000).toBeLessThan(400);
  });
  it('reports the end of the row', () => {
    expect(nextDrift(499.9, 500, 100)).toEqual({ left: 500, atEnd: true });
  });
});
