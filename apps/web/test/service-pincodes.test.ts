import { describe, expect, it } from 'vitest';
import {
  addPins,
  isChhattisgarhPin,
  isPinListPaste,
  removePin,
  splitPins,
} from '../src/lib/service-pincodes';

describe('service pincode chips (founder 2026-12-21)', () => {
  it('adds one PIN, as the Add button or Enter does', () => {
    const r = addPins([], '492001');
    expect(r).toMatchObject({ list: ['492001'], added: ['492001'], outside: [], invalid: [], full: false });
  });

  it('ignores a duplicate without an error', () => {
    const r = addPins(['492001'], '492001');
    expect(r.list).toEqual(['492001']);
    expect(r.added).toEqual([]);
    expect(r.outside).toEqual([]);
  });

  it('a paste with commas and spaces adds every valid PIN at once', () => {
    const r = addPins([], '492001, 492004 492007');
    expect(r.list).toEqual(['492001', '492004', '492007']);
    expect(isPinListPaste('492001, 492004 492007')).toBe(true);
    expect(isPinListPaste('492001')).toBe(false);
  });

  it('refuses a PIN outside Chhattisgarh and keeps the rest', () => {
    const r = addPins([], '110001 492001');
    expect(r.list).toEqual(['492001']);
    expect(r.outside).toEqual(['110001']);
    expect(isChhattisgarhPin('497999')).toBe(true);
    expect(isChhattisgarhPin('498001')).toBe(false);
  });

  it('reports pieces that are not 6-digit PINs', () => {
    expect(splitPins('49200 abc 492001')).toEqual({ pins: ['492001'], bad: ['49200', 'abc'] });
    expect(addPins([], '49200').invalid).toEqual(['49200']);
  });

  it('stops at 30 and says so', () => {
    const thirty = Array.from({ length: 30 }, (_, i) => String(490000 + i));
    const r = addPins(thirty, '492001');
    expect(r.list).toHaveLength(30);
    expect(r.full).toBe(true);
  });

  it('removes one chip', () => {
    expect(removePin(['492001', '492004'], '492001')).toEqual(['492004']);
  });
});
