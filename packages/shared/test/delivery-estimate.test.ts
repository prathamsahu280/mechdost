/** Delivery date from the quote (founder 2026-12-21): only what the data supports. */
import { describe, expect, it } from 'vitest';
import { addDays, deliveryFee, deliveryPromise, istDayOf } from '../src/delivery-estimate';

const TODAY = '2026-12-21';

describe('istDayOf', () => {
  it('counts the IST day: 19:00 UTC is already the next day in India', () => {
    expect(istDayOf(new Date('2026-12-21T18:29:00Z'))).toBe('2026-12-21');
    expect(istDayOf(new Date('2026-12-21T18:31:00Z'))).toBe('2026-12-22');
  });
  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2028-02-27', 2)).toBe('2028-02-29');
  });
});

describe('deliveryPromise', () => {
  it('a shop lead of N days is one date, today + N', () => {
    expect(deliveryPromise({ groups: [{ leadDays: 2 }] }, TODAY)).toEqual({
      kind: 'date',
      date: '2026-12-23',
    });
  });
  it('1 day says within 24 hours only where the quote marks it', () => {
    expect(deliveryPromise({ groups: [{ leadDays: 1, oneDay: true }] }, TODAY)).toEqual({
      kind: 'within_24h',
    });
    expect(deliveryPromise({ groups: [{ leadDays: 1, oneDay: false }] }, TODAY)).toEqual({ kind: 'none' });
    expect(deliveryPromise({ groups: [{ leadDays: 1 }] }, TODAY)).toEqual({ kind: 'none' });
  });
  it('no lead time on record gives no promise', () => {
    expect(deliveryPromise({ groups: [{ leadDays: 0 }] }, TODAY)).toEqual({ kind: 'none' });
    expect(deliveryPromise({ groups: [] }, TODAY)).toEqual({ kind: 'none' });
  });
  it('sell on order is the admin window as a date range', () => {
    expect(deliveryPromise({ groups: [{ leadDays: 4, leadDaysMin: 2, sellOnOrder: true }] }, TODAY)).toEqual({
      kind: 'range',
      from: '2026-12-23',
      to: '2026-12-25',
    });
    expect(deliveryPromise({ groups: [{ leadDays: 3, leadDaysMin: 3, sellOnOrder: true }] }, TODAY)).toEqual({
      kind: 'date',
      date: '2026-12-24',
    });
  });
  it('a courier PIN uses the courier window', () => {
    expect(
      deliveryPromise(
        { delivery: { mode: 'courier', daysMin: 3, daysMax: 5 }, groups: [{ leadDays: 0 }] },
        TODAY,
      ),
    ).toEqual({ kind: 'range', from: '2026-12-24', to: '2026-12-26' });
    expect(
      deliveryPromise({ delivery: { mode: 'courier', daysMin: null, daysMax: null }, groups: [] }, TODAY),
    ).toEqual({ kind: 'none' });
  });
  it('a cart is as late as its slowest group; one unknown group gives no promise', () => {
    const fast = { leadDays: 1, oneDay: true };
    expect(deliveryPromise({ groups: [fast, { leadDays: 3 }] }, TODAY)).toEqual({
      kind: 'date',
      date: '2026-12-24',
    });
    expect(deliveryPromise({ groups: [fast, { leadDays: 0 }] }, TODAY)).toEqual({ kind: 'none' });
    expect(deliveryPromise({ groups: [fast, fast] }, TODAY)).toEqual({ kind: 'within_24h' });
  });
});

describe('deliveryFee', () => {
  it('free when the quote charges nothing; the hint only for one group under its minimum', () => {
    expect(
      deliveryFee({ shippingPaise: 0, subtotalPaise: 90000, groups: [{ freeDeliveryMinPaise: 50000 }] }),
    ).toEqual({
      feePaise: 0,
      free: true,
      freeAbovePaise: null,
    });
    expect(
      deliveryFee({ shippingPaise: 4000, subtotalPaise: 30000, groups: [{ freeDeliveryMinPaise: 50000 }] }),
    ).toEqual({ feePaise: 4000, free: false, freeAbovePaise: 50000 });
    expect(
      deliveryFee({ shippingPaise: 4000, subtotalPaise: 30000, groups: [{ freeDeliveryMinPaise: null }] }),
    ).toEqual({
      feePaise: 4000,
      free: false,
      freeAbovePaise: null,
    });
  });
});
