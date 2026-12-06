import { describe, expect, it } from 'vitest';
import { AddressCreateDto } from '../src/account-api';
import {
  addressPartErrors,
  composeAddressLine,
  partsFromSaved,
  splitAddressLine,
} from '../src/address-parts';

describe('address in parts (decision 2026-12-06)', () => {
  it('composes "house, street", dropping empty parts and tidying spaces', () => {
    expect(composeAddressLine(' 42 ', ' Shankar  Nagar ')).toBe('42, Shankar Nagar');
    expect(composeAddressLine('42', '')).toBe('42');
    expect(composeAddressLine('', 'Pandri')).toBe('Pandri');
    expect(composeAddressLine('फ्लैट 3', 'शंकर नगर')).toBe('फ्लैट 3, शंकर नगर');
  });

  it('splits at the first comma; no comma = all house; nothing is ever lost', () => {
    expect(splitAddressLine('B-12, Vidhan Sabha Road, Saddu')).toEqual({
      house: 'B-12',
      street: 'Vidhan Sabha Road, Saddu',
    });
    expect(splitAddressLine('12 Shankar Nagar')).toEqual({ house: '12 Shankar Nagar', street: '' });
    expect(splitAddressLine(null)).toEqual({ house: '', street: '' });
    expect(splitAddressLine(',, Pandri')).toEqual({ house: '', street: 'Pandri' });
    for (const line of [
      'House 12, Pandri',
      'B-12, Vidhan Sabha Road, Saddu',
      'no comma at all',
      'a,b,c',
      ' spaced ,  out ',
      '१२, शंकर नगर',
    ]) {
      const parts = splitAddressLine(line);
      const words = (v: string) => v.replace(/[,\s]+/g, ' ').trim();
      expect(words(composeAddressLine(parts.house, parts.street))).toBe(words(line));
    }
  });

  it('a saved address: line1 + line2 as they are, an older single line1 split', () => {
    expect(partsFromSaved('Flat 3, Sunrise Apts', 'Shankar Nagar')).toEqual({
      house: 'Flat 3, Sunrise Apts',
      street: 'Shankar Nagar',
    });
    expect(partsFromSaved('12, Shankar Nagar', null)).toEqual({ house: '12', street: 'Shankar Nagar' });
    expect(partsFromSaved('12 Shankar Nagar', '  ')).toEqual({ house: '12 Shankar Nagar', street: '' });
  });

  it('names the missing parts; the street may stay empty only for an older one-box address', () => {
    expect(addressPartErrors({ house: '42', street: 'Pandri', pincode: '492001' })).toEqual([]);
    expect(addressPartErrors({ house: '', street: 'ab', pincode: '49200' })).toEqual([
      'house',
      'street',
      'pincode',
    ]);
    expect(addressPartErrors({ house: '12 Shankar Nagar', street: '', pincode: '492001' })).toEqual([
      'street',
    ]);
    expect(
      addressPartErrors(
        { house: '12 Shankar Nagar', street: '', pincode: '492001' },
        { streetOptional: true },
      ),
    ).toEqual([]);
    expect(
      addressPartErrors({ house: '12', street: 'ab', pincode: '492001' }, { streetOptional: true }),
    ).toEqual(['street']);
  });

  it('a saved address accepts a short house number on its own line', () => {
    const ok = {
      contactName: 'Ravi',
      contactPhone: '+919811100001',
      line1: '42',
      line2: 'Pandri',
      pincode: '492001',
    };
    expect(AddressCreateDto.safeParse(ok).success).toBe(true);
    expect(AddressCreateDto.safeParse({ ...ok, line1: ' ' }).success).toBe(false);
  });
});
