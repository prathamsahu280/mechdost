/**
 * The vehicle paint is kept on the account (founder 2026-11-30): the server's paint wins, a paint saved on this device
 * is moved to the account once when the account has none, and the drawing keeps a steady default otherwise.
 */
import { describe, expect, it } from 'vitest';
import { GARAGE_PAINTS } from '@mechdost/shared/garage';
import { PAINTS, paintIndex, paintsToMove } from '../src/lib/garage/page-model';

describe('vehicle paint on the account', () => {
  it('has one drawing per paint id, in the same order', () => {
    expect(PAINTS).toHaveLength(GARAGE_PAINTS.length);
  });

  it('uses the account paint first, then the one saved on this device, then a steady default', () => {
    expect(paintIndex('v1', 'red', 1)).toBe(GARAGE_PAINTS.indexOf('red'));
    expect(paintIndex('v1', null, 1)).toBe(1);
    const steady = paintIndex('v1', null, undefined);
    expect(paintIndex('v1', null, undefined)).toBe(steady);
    expect(steady).toBeGreaterThanOrEqual(0);
    expect(steady).toBeLessThan(PAINTS.length);
  });

  it('moves a device paint only for vehicles the account has no paint for', () => {
    const moves = paintsToMove(
      [
        { id: 'a', colour: null },
        { id: 'b', colour: 'blue' },
        { id: 'c', colour: null },
      ],
      { a: 4, b: 0, z: 2 },
    );
    expect(moves).toEqual([{ id: 'a', colour: 'red' }]);
  });

  it('ignores a device value that is not a paint', () => {
    expect(paintsToMove([{ id: 'a', colour: null }], { a: 99 })).toEqual([]);
  });
});
