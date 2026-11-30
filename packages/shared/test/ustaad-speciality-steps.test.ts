import { describe, expect, it } from 'vitest';
import { specialityStepFor, SPECIALITY_DEFAULTS } from '../src/ustaad/badges';

// Spec 23 § 9.3: shuru (declared) → pakka (10 best answers in that code) → mahir (40 best answers from ≥ 20 distinct
// askers). Thresholds come from settings; a step never goes down.
describe('speciality steps', () => {
  const t = SPECIALITY_DEFAULTS;

  it('stays shuru below the pakka threshold', () => {
    expect(specialityStepFor('shuru', { best: 9, askers: 9 }, t)).toBe('shuru');
  });

  it('reaches pakka at 10 best answers', () => {
    expect(specialityStepFor('shuru', { best: 10, askers: 1 }, t)).toBe('pakka');
  });

  it('needs both 40 best answers and 20 distinct askers for mahir', () => {
    expect(specialityStepFor('pakka', { best: 40, askers: 19 }, t)).toBe('pakka');
    expect(specialityStepFor('pakka', { best: 39, askers: 25 }, t)).toBe('pakka');
    expect(specialityStepFor('pakka', { best: 40, askers: 20 }, t)).toBe('mahir');
  });

  it('can jump shuru straight to mahir', () => {
    expect(specialityStepFor('shuru', { best: 50, askers: 30 }, t)).toBe('mahir');
  });

  it('never moves a step down (a removed answer does not take a step away)', () => {
    expect(specialityStepFor('mahir', { best: 0, askers: 0 }, t)).toBe('mahir');
    expect(specialityStepFor('pakka', { best: 3, askers: 1 }, t)).toBe('pakka');
  });

  it('uses the thresholds it is given (admin settings)', () => {
    expect(specialityStepFor('shuru', { best: 5, askers: 1 }, { ...t, pakkaBest: 5 })).toBe('pakka');
  });
});
