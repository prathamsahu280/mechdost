import { describe, expect, it } from 'vitest';
import { deliveryLine } from '../src/lib/catalogue/view';
import { sizeOptions, type SizeText } from '../src/lib/catalogue/size-options';
import type { VariantView } from '../src/lib/catalogue/view';

describe('deliveryLine: the API decides, the web only shows the code', () => {
  it('a shop offer the API marked 1-day shows the city line, never a PIN list', () => {
    expect(deliveryLine({ leadDays: 1, oneDayCity: 'Raipur' })).toEqual({ kind: 'one_day', city: 'Raipur' });
  });
  it('a product we order in keeps its own days even if a city came along', () => {
    expect(
      deliveryLine({ leadDays: null, onOrder: { minDays: 2, maxDays: 4 }, oneDayCity: 'Raipur' }),
    ).toEqual({
      kind: 'on_order',
      min: 2,
      max: 4,
    });
  });
  it('a shop lead time of 2 or more days is shown as days, with no place named', () => {
    expect(deliveryLine({ leadDays: 3, oneDayCity: null })).toEqual({ kind: 'days', days: 3 });
  });
  it('1 day without the API marking it says nothing (the admin list is empty or the PIN is outside it)', () => {
    expect(deliveryLine({ leadDays: 1, oneDayCity: null })).toBeNull();
    expect(deliveryLine({ leadDays: 1 })).toBeNull();
    expect(deliveryLine({ leadDays: null })).toBeNull();
  });
});

describe('the size picker follows the same line', () => {
  const text: SizeText = {
    price: (p) => String(p),
    mrp: (p) => String(p),
    mrpOnly: (p) => String(p),
    save: (n) => String(n),
    unit: (_per, p) => String(p),
    bulkPack: '',
    inStock: 'In stock',
    onRequest: '',
    outOfStock: '',
    delivery: (d) => `Delivery in ${String(d)} days`,
    deliveryOneDay: (city) => `Delivery in 1 day in selected ${city} PIN codes`,
    deliveryOnOrder: (a, b) => `${String(a)}-${String(b)} days`,
    askHref: () => '',
  };
  const v: VariantView = {
    sku: 'S',
    label: 'L',
    pricePaise: 1000,
    mrpPaise: 1200,
    priceOnRequest: false,
    inStock: true,
    leadDays: 1,
    oneDayCity: 'Raipur',
    shippingPaise: 0,
    pack: null,
  };
  it('one day in selected PIN codes', () => {
    expect(sizeOptions([v], text)[0]?.deliveryText).toBe('Delivery in 1 day in selected Raipur PIN codes');
  });
  it('plain days otherwise, nothing for an unmarked 1 day', () => {
    expect(sizeOptions([{ ...v, oneDayCity: null, leadDays: 3 }], text)[0]?.deliveryText).toBe(
      'Delivery in 3 days',
    );
    expect(sizeOptions([{ ...v, oneDayCity: null }], text)[0]?.deliveryText).toBeNull();
  });
});
