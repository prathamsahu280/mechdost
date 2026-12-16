import { describe, expect, it } from 'vitest';
import { forVehicleType } from '../src/assistant/vehicle-type';

const hit = (slug: string, types: string[]) => ({ slug, fitsVehicleTypes: types });
const A = hit('a', ['2W']);
const B = hit('b', ['4W']);
const C = hit('c', []);
const D = hit('d', ['2W', '3W']);

describe('forVehicleType: only products for the vehicle type that is known (founder 2026-12-16)', () => {
  it('keeps the matching products, in their order, and drops every other type', () => {
    expect(forVehicleType([B, A, C, D], '2W').map((h) => h.slug)).toEqual(['a', 'd']);
    expect(forVehicleType([B, A], '4W').map((h) => h.slug)).toEqual(['b']);
  });
  it('products with no type recorded are not shown beside typed ones (they may be a tractor or a generator)', () => {
    expect(forVehicleType([C, A], '2W').map((h) => h.slug)).toEqual(['a']);
  });
  it('when nothing is typed at all there is nothing to filter by: all stay', () => {
    expect(forVehicleType([C, hit('e', [])], '2W')).toHaveLength(2);
  });
  it('nothing matches: no cards rather than wrong ones', () => {
    expect(forVehicleType([B, hit('f', ['3W'])], '2W')).toEqual([]);
  });
  it('no vehicle known: as today', () => {
    expect(forVehicleType([A, B, C], null)).toHaveLength(3);
  });
});
