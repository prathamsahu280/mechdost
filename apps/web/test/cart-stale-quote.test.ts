/**
 * Founder 2026-12-10: add three items, remove them one by one — the last one stayed on screen until a reload. An empty
 * cart asks for no new quote, so the hook fell back to the last good quote, which still listed the removed line.
 */
import type { CheckoutQuote } from '@mechdost/shared/checkout-api';
import { describe, expect, it } from 'vitest';
import { staleQuoteFor } from '../src/lib/use-cart-pricing';

const line = (sku: string) => ({
  sku,
  qty: 1,
  unitPaise: 10_000,
  totalPaise: 10_000,
  issue: null,
  name: sku,
});
const lastGood = {
  lines: [line('A'), line('B'), line('C')],
  subtotalPaise: 30_000,
} as unknown as CheckoutQuote;

describe('the last good cart quote while a new one loads', () => {
  it('shows nothing once the cart is empty (the last removed item never stays)', () => {
    expect(staleQuoteFor(lastGood, [])).toBeNull();
  });

  it('keeps only the lines still in the cart (a removed line never flashes back)', () => {
    const q = staleQuoteFor(lastGood, [{ sku: 'B' }]);
    expect(q?.lines.map((l) => l.sku)).toEqual(['B']);
  });

  it('no last quote, nothing to show', () => {
    expect(staleQuoteFor(null, [{ sku: 'A' }])).toBeNull();
  });
});
