/**
 * Cart reminder and price alert rules (founder 2026-12-21): quiet hours in IST (whatever the machine's zone), the integer-paise drop test,
 * the cart step schedule, the item phrase.
 */
import { describe, expect, it } from 'vitest';
import {
  AlertCreateBodySchema,
  CART_REMINDER_WINDOW_HOURS,
  cartStepDue,
  dropPercentOf,
  inEngagementQuietHours,
  moreItemsPhrase,
  priceDropReached,
} from '../src/engagement';

describe('quiet hours (21:00 to 09:00 IST)', () => {
  it('uses IST, not the machine zone', () => {
    expect(inEngagementQuietHours(new Date('2026-12-21T15:29:00Z'))).toBe(false); // 20:59 IST
    expect(inEngagementQuietHours(new Date('2026-12-21T15:30:00Z'))).toBe(true); // 21:00 IST
    expect(inEngagementQuietHours(new Date('2026-12-21T03:29:00Z'))).toBe(true); // 08:59 IST
    expect(inEngagementQuietHours(new Date('2026-12-21T03:30:00Z'))).toBe(false); // 09:00 IST
    expect(inEngagementQuietHours(new Date('2026-12-21T18:30:00Z'))).toBe(true); // 00:00 IST
  });
});

describe('priceDropReached', () => {
  it('compares whole paise: exactly 5% lower counts, one paise short does not', () => {
    expect(priceDropReached(10000, 9500, 5)).toBe(true);
    expect(priceDropReached(10000, 9501, 5)).toBe(false);
    expect(priceDropReached(99999, 94999, 5)).toBe(true);
    expect(priceDropReached(99999, 95000, 5)).toBe(false);
  });
  it('a missing, higher or equal price is never a drop, and a bad base never fires', () => {
    expect(priceDropReached(10000, null, 5)).toBe(false);
    expect(priceDropReached(10000, 10000, 5)).toBe(false);
    expect(priceDropReached(10000, 12000, 5)).toBe(false);
    expect(priceDropReached(0, 0, 5)).toBe(false);
  });
  it('the percent in the message never exceeds the real drop', () => {
    expect(dropPercentOf(10000, 9500)).toBe(5);
    expect(dropPercentOf(10000, 9501)).toBe(4);
    expect(dropPercentOf(10000, 10000)).toBe(0);
  });
});

describe('cartStepDue', () => {
  const base = { first: 3, second: 24, max: 2, windowHours: CART_REMINDER_WINDOW_HOURS };
  it('first after 3 hours, second after 24, never a third', () => {
    expect(cartStepDue({ ...base, ageHours: 2.9, sent: 0 })).toBeNull();
    expect(cartStepDue({ ...base, ageHours: 3, sent: 0 })).toBe(1);
    expect(cartStepDue({ ...base, ageHours: 10, sent: 1 })).toBeNull();
    expect(cartStepDue({ ...base, ageHours: 24, sent: 1 })).toBe(2);
    expect(cartStepDue({ ...base, ageHours: 100, sent: 2 })).toBeNull();
  });
  it('respects the admin maximum and lets a week-old cart go', () => {
    expect(cartStepDue({ ...base, max: 1, ageHours: 30, sent: 1 })).toBeNull();
    expect(cartStepDue({ ...base, ageHours: CART_REMINDER_WINDOW_HOURS + 1, sent: 0 })).toBeNull();
  });
});

describe('copy helpers and the body', () => {
  it('names the first item and counts the rest', () => {
    expect(moreItemsPhrase('en', 'Brake pad', 0)).toBe('Brake pad');
    expect(moreItemsPhrase('en', 'Brake pad', 2)).toBe('Brake pad and 2 more');
    expect(moreItemsPhrase('hi', 'Brake pad', 2)).toBe('Brake pad और 2');
  });
  it('a request body takes no extra field and a city code in capitals only', () => {
    const ok = { sku: 'A-1', city: 'RPR', kind: 'price_drop' };
    expect(AlertCreateBodySchema.parse(ok).source).toBe('product_page');
    expect(AlertCreateBodySchema.safeParse({ ...ok, userId: 'x' }).success).toBe(false);
    expect(AlertCreateBodySchema.safeParse({ ...ok, city: 'rpr' }).success).toBe(false);
    expect(AlertCreateBodySchema.safeParse({ ...ok, kind: 'other' }).success).toBe(false);
  });
});
