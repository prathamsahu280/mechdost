import { describe, expect, it } from 'vitest';
import { pinFromLookup } from '../src/lib/geo/pin-fill';

/** Account → Addresses "Use my location" (simulation B11, 2026-11-29: the pin was placed, the PIN stayed empty). */
describe('pinFromLookup', () => {
  it('fills the exact PIN into an empty field', () => {
    expect(pinFromLookup('', { pincode: '492099', area: 'Sarona', candidates: [] })).toEqual({
      fill: '492099',
      choices: [],
    });
  });

  it('never overwrites a PIN the person typed', () => {
    expect(pinFromLookup('492001', { pincode: '492099', area: null, candidates: [] }).fill).toBeNull();
  });

  it('near a boundary: no fill, the nearest PINs to pick from', () => {
    const choices = [
      { pincode: '492013', area: 'Tatibandh' },
      { pincode: '492099', area: 'Sarona' },
    ];
    expect(pinFromLookup('', { pincode: null, area: null, candidates: choices })).toEqual({
      fill: null,
      choices,
    });
  });

  it('offline or unknown: nothing', () => {
    expect(pinFromLookup('', null)).toEqual({ fill: null, choices: [] });
  });
});
