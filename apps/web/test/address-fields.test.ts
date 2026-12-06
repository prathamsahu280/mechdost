import { describe, expect, it } from 'vitest';
import {
  composeAddressLine,
  composeAddressWithLandmark,
  partsFromSaved,
  splitAddressLine,
} from '@mechdost/shared/address-parts';
import { acceptPlace, isDemoCityPin, pinToLookUp, placeFromResult, placeView } from '@/lib/geo/pin-place';

/** Address in parts (decision 2026-12-06): the forms' compose/split and the City/State fill from the PIN. */
describe('address forms: compose and split', () => {
  it('checkout and quote send house + street; the demo stores one line with the landmark', () => {
    expect(composeAddressLine('Flat 4B', 'Shankar Nagar')).toBe('Flat 4B, Shankar Nagar');
    expect(composeAddressWithLandmark('Flat 4B', 'Shankar Nagar', 'Near Tatibandh chowk')).toBe(
      'Flat 4B, Shankar Nagar, Near Tatibandh chowk',
    );
    expect(composeAddressWithLandmark('Flat 4B', 'Shankar Nagar', '')).toBe('Flat 4B, Shankar Nagar');
  });

  it('a saved or demo address opens in parts and saves back unchanged', () => {
    // The demo seed's one-line address.
    const demo = splitAddressLine('C-605 Salasar Greens, Sarona');
    expect(demo).toEqual({ house: 'C-605 Salasar Greens', street: 'Sarona' });
    expect(composeAddressLine(demo.house, demo.street)).toBe('C-605 Salasar Greens, Sarona');
    // An API address saved in parts keeps its columns.
    expect(partsFromSaved('42', 'Pandri')).toEqual({ house: '42', street: 'Pandri' });
  });
});

describe('City and State from the PIN', () => {
  it('looks up only six valid digits', () => {
    expect(pinToLookUp(' 492001 ')).toBe('492001');
    expect(pinToLookUp('49200')).toBeNull();
    expect(pinToLookUp('092001')).toBeNull();
  });

  it('known, known without a city, not served, unknown and failed', () => {
    const known = placeFromResult('492001', {
      ok: true,
      data: { city: 'Raipur', state: 'Chhattisgarh', serviceable: true },
    });
    expect(placeView(known)).toEqual({ city: 'Raipur', state: 'Chhattisgarh', note: null });
    const village = placeFromResult('490098', {
      ok: true,
      data: { city: null, state: 'Chhattisgarh', serviceable: false },
    });
    expect(placeView(village)).toEqual({ city: '', state: 'Chhattisgarh', note: 'notServed' });
    const unknown = placeFromResult('400001', { ok: false, status: 404, code: 'NOT_FOUND' });
    expect(placeView(unknown)).toEqual({ city: '', state: '', note: 'unknownPin' });
    // Rate limited, offline or no API: nothing shown and nothing blocked.
    for (const failure of [
      { ok: false as const, status: 429, code: 'RATE_LIMITED' },
      { ok: false as const, status: 0, code: 'NETWORK' },
      { ok: false as const, status: 0, code: 'UNAVAILABLE' },
    ])
      expect(placeView(placeFromResult('492001', failure))).toEqual({ city: '', state: '', note: null });
    expect(placeView({ kind: 'checking', pincode: '492001' }).note).toBe('checking');
    expect(placeView({ kind: 'idle' }).note).toBeNull();
  });

  it('drops an answer for a PIN that is no longer in the field', () => {
    const answer = placeFromResult('492001', {
      ok: true,
      data: { city: 'Raipur', state: 'Chhattisgarh', serviceable: true },
    });
    expect(acceptPlace('492001', answer)).toBe(true);
    expect(acceptPlace('492004', answer)).toBe(false);
    expect(acceptPlace('4920', answer)).toBe(false);
    expect(acceptPlace('492001', { kind: 'idle' })).toBe(false);
  });

  it('the browser demo knows its Raipur PINs only', () => {
    expect(isDemoCityPin('492001')).toBe(true);
    expect(isDemoCityPin('493221')).toBe(true);
    expect(isDemoCityPin('495001')).toBe(false);
  });
});
