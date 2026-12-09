import { describe, expect, it } from 'vitest';
import { canBeMrpExempt } from '../src/product-attributes';

describe('MRP-exempt bulk size rule (2026-12-09)', () => {
  it('allows ml and g packs of 25 000 or more only', () => {
    expect(canBeMrpExempt({ qty: 25_000, unit: 'ml' })).toBe(true);
    expect(canBeMrpExempt({ qty: 210_000, unit: 'ml' })).toBe(true);
    expect(canBeMrpExempt({ qty: 180_000, unit: 'g' })).toBe(true);
    expect(canBeMrpExempt({ qty: 24_999, unit: 'g' })).toBe(false);
    expect(canBeMrpExempt({ qty: 50_000, unit: 'piece' })).toBe(false);
    expect(canBeMrpExempt({ qty: 50_000, unit: 'm' })).toBe(false);
    expect(canBeMrpExempt(null)).toBe(false);
  });
});
