import { describe, expect, it } from 'vitest';
import { foldsInCalmMode } from '../src/components/portal/admin-ia/calm';

const LONG_TEXT =
  'Order updates can’t mention offers, discounts or coupons, so the text is refused as it is written.';

describe('calm mode folding', () => {
  it('folds a long explanatory paragraph', () => {
    expect(foldsInCalmMode(LONG_TEXT, 'mt-1 text-sm text-muted', false)).toBe(true);
  });
  it('never folds a short paragraph', () => {
    expect(foldsInCalmMode('Saved.', 'text-sm', false)).toBe(false);
  });
  it('never folds an error message, found by its error colour', () => {
    expect(foldsInCalmMode(LONG_TEXT, 'mt-1 text-sm font-bold text-error', false)).toBe(false);
  });
  it('never folds the text an invalid field points to', () => {
    expect(foldsInCalmMode(LONG_TEXT, 'mt-1 text-sm', true)).toBe(false);
  });
});
