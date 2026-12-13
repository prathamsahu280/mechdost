import { describe, expect, it } from 'vitest';
import {
  DRIFT_PX_PER_SECOND,
  DRIFT_RESUME_AFTER_MS,
  nextDrift,
  shouldDrift,
  type DriftState,
} from '../src/lib/recent-drift';

const go: DriftState = {
  overflows: true,
  reducedMotion: false,
  finePointer: true,
  paused: false,
  hovered: false,
  focusWithin: false,
  pressing: false,
  inView: true,
  tabVisible: true,
  idleMs: Infinity,
};

describe('recently viewed drift rules', () => {
  it('drifts only when every quiet condition holds', () => {
    expect(shouldDrift(go)).toBe(true);
  });
  it.each([
    ['row fits', { overflows: false }],
    ['reduced motion', { reducedMotion: true }],
    ['touch or coarse pointer', { finePointer: false }],
    ['paused', { paused: true }],
    ['hover', { hovered: true }],
    ['focus inside', { focusWithin: true }],
    ['finger down', { pressing: true }],
    ['off screen', { inView: false }],
    ['hidden tab', { tabVisible: false }],
    ['shopper just scrolled', { idleMs: DRIFT_RESUME_AFTER_MS - 1 }],
  ] as const)('stops for %s', (_n, patch) => {
    expect(shouldDrift({ ...go, ...patch })).toBe(false);
  });
  it('resumes after the idle time', () => {
    expect(shouldDrift({ ...go, idleMs: DRIFT_RESUME_AFTER_MS })).toBe(true);
  });
  it('moves slowly and caps a long frame gap', () => {
    expect(nextDrift(0, 500, 1000).left).toBeCloseTo(DRIFT_PX_PER_SECOND * 0.1);
    expect(nextDrift(0, 500, 16).left).toBeCloseTo((DRIFT_PX_PER_SECOND * 16) / 1000);
  });
  it('reports the end', () => {
    expect(nextDrift(499.9, 500, 100)).toEqual({ left: 500, atEnd: true });
  });
});
