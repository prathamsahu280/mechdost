import { describe, expect, it } from 'vitest';
import { savingsSplitText } from '../src/lib/savings-split';

/**
 * The cart's "Estimated saving vs the maker's printed MRP" also counted the waived delivery, so one ₹1 item with a
 * ₹350 MRP read ₹389 (simulation B12, 2026-11-29: ₹349 below MRP + ₹40 free delivery). The cart now says what the
 * figure is made of whenever free delivery is in it.
 */
describe('savingsSplitText', () => {
  const fmt = (p: number) => `₹${String(p / 100)}`;
  const tpl = '{mrp} below the printed MRP + {delivery} free delivery';
  it('names both parts when delivery is in the saving', () => {
    expect(savingsSplitText(tpl, { mrpPaise: 34_900, deliveryPaise: 4_000 }, fmt)).toBe(
      '₹349 below the printed MRP + ₹40 free delivery',
    );
  });
  it('says nothing extra when the saving is all below MRP', () => {
    expect(savingsSplitText(tpl, { mrpPaise: 34_900, deliveryPaise: 0 }, fmt)).toBeNull();
  });
});
