/**
 * The order-placed receipt (decision 2026-12-04, receipt A): real order data only, integer paise, and rows that add up.
 * When the rows do not reconcile with the total (a coupon or a cash-on-delivery fee the order answer does not itemise),
 * the receipt prints the items and the total only, never a made-up line.
 */
import { CLIENT_EVENT_SCHEMAS } from '@mechdost/shared/analytics';
import { describe, expect, it } from 'vitest';
import { receiptFromApi, receiptFromDemo, receiptPayment } from '../src/lib/receipt/model';

const demoOrder = {
  code: 'MD-RPR-2026-7KQ2MF',
  createdAt: '2026-12-04T13:12:00.000Z',
  lines: [
    { slug: 'servo-4t', name: 'Servo 4T Zoom 20W40 · 1 L', brand: 'Servo', qty: 1, unitPaise: 41_500 },
    { slug: 'exide-xltz4a', name: 'XLTZ4A battery', brand: 'Exide', qty: 2, unitPaise: 67_450 },
  ],
  deliveryPaise: 0,
  coins: null,
  totalPaise: 176_400,
  business: null,
};

const apiOrder = {
  code: 'MD-RPR-2026-ABC234',
  placedAt: '2026-12-04T13:12:00.000Z',
  totalPaise: 120_000,
  placedTotalPaise: 120_000,
  paymentMethod: 'online',
  paymentStatus: 'paid',
  business: { gstin: '22AAAAA0000A1Z5', businessName: 'Sahu Motors' },
  coins: { coins: 50, discountPaise: 5_000 },
  orders: [
    {
      code: 'MD-RPR-2026-ABC234-1',
      status: 'placed',
      version: 1,
      totalPaise: 80_000,
      shippingPaise: 4_900,
      seller: null,
      items: [{ title: 'Castrol Activ 4T', sku: 'A', qty: 2, unitPaise: 40_050, totalPaise: 80_100 }],
      timeline: [],
      message: null,
      deliveryCode: null,
      canCancel: true,
    },
    {
      code: 'MD-RPR-2026-ABC234-2',
      status: 'placed',
      version: 1,
      totalPaise: 40_000,
      shippingPaise: 0,
      seller: null,
      items: [{ title: 'Bosch wiper', sku: 'B', qty: 1, unitPaise: 40_000, totalPaise: 40_000 }],
      timeline: [],
      message: null,
      deliveryCode: null,
      canCancel: true,
    },
  ],
};

const sum = (m: ReturnType<typeof receiptFromDemo>) =>
  m.items.reduce((a, i) => a + i.amountPaise, 0) + (m.deliveryPaise ?? 0) - (m.coins?.discountPaise ?? 0);

describe('receipt from a demo order', () => {
  it('prints every line in paise with the localised name, and the rows add up to the total', () => {
    const m = receiptFromDemo(
      {
        ...demoOrder,
        lines: [
          { ...demoOrder.lines[0]!, unitPaise: 41_500 },
          { ...demoOrder.lines[1]!, qty: 2, unitPaise: 67_450 },
        ],
      },
      (slug, name) => (slug === 'servo-4t' ? 'सर्वो' : name),
    );
    expect(m.code).toBe('MD-RPR-2026-7KQ2MF');
    expect(m.items).toEqual([
      { label: 'Servo सर्वो', qty: 1, amountPaise: 41_500 },
      { label: 'Exide XLTZ4A battery', qty: 2, amountPaise: 134_900 },
    ]);
    expect(m.deliveryPaise).toBe(0);
    expect(m.payment).toBe('cod');
    expect(sum(m)).toBe(m.totalPaise);
  });

  it('keeps the coins line when it reconciles', () => {
    const m = receiptFromDemo(
      {
        ...demoOrder,
        deliveryPaise: 4_900,
        coins: { coins: 20, discountPaise: 2_000 },
        totalPaise: 176_400 + 4_900 - 2_000,
      },
      (_s, n) => n,
    );
    expect(m.coins).toEqual({ coins: 20, discountPaise: 2_000 });
    expect(sum(m)).toBe(m.totalPaise);
  });

  it('prints items and the total only when the rows do not add up', () => {
    const m = receiptFromDemo({ ...demoOrder, totalPaise: 170_000 }, (_s, n) => n);
    expect(m.deliveryPaise).toBeNull();
    expect(m.coins).toBeNull();
    expect(m.totalPaise).toBe(170_000);
  });
});

describe('receipt from the API order answer', () => {
  it('lists the items of every part and the placed total; a coupon gap drops the side rows', () => {
    // 80 100 + 40 000 + 4 900 − 5 000 = 120 000 → reconciles.
    const m = receiptFromApi(apiOrder);
    expect(m.items).toHaveLength(2);
    expect(m.deliveryPaise).toBe(4_900);
    expect(m.coins).toEqual({ coins: 50, discountPaise: 5_000 });
    expect(m.totalPaise).toBe(120_000);
    expect(m.business).toEqual({ gstin: '22AAAAA0000A1Z5', businessName: 'Sahu Motors' });
    expect(m.payment).toBe('paid_online');
    expect(sum(m)).toBe(m.totalPaise);

    const coupon = receiptFromApi({ ...apiOrder, placedTotalPaise: 110_000 });
    expect(coupon.deliveryPaise).toBeNull();
    expect(coupon.coins).toBeNull();
    expect(coupon.totalPaise).toBe(110_000);
  });

  it('names the offer that came off, and the rows add up with it (2026-12-25)', () => {
    const offer = { title: 'Launch offer', discountPaise: 10_000 };
    const m = receiptFromApi({ ...apiOrder, offer, placedTotalPaise: 110_000 });
    expect(m).toMatchObject({ offer, deliveryPaise: 4_900, coins: { discountPaise: 5_000 } });
    expect(sum(m) - offer.discountPaise).toBe(m.totalPaise);
    // A sum that does not fit prints no side row at all, the offer included.
    expect(receiptFromApi({ ...apiOrder, offer, placedTotalPaise: 109_999 }).offer).toBeNull();
  });

  it('names the payment honestly', () => {
    expect(receiptPayment('cod', 'created')).toBe('cod');
    expect(receiptPayment('online', 'paid')).toBe('paid_online');
    expect(receiptPayment('online', 'attempted')).toBe('online');
    expect(receiptPayment('online', 'something-new')).toBe('online');
  });
});

describe('receipt analytics events (spec 12)', () => {
  it('accepts the three actions and the shown event, and nothing else', () => {
    const code = 'MD-RPR-2026-7KQ2MF';
    expect(CLIENT_EVENT_SCHEMAS.receipt_shown.safeParse({ code, animated: true }).success).toBe(true);
    expect(CLIENT_EVENT_SCHEMAS.receipt_pdf_clicked.safeParse({ code }).success).toBe(true);
    expect(
      CLIENT_EVENT_SCHEMAS.receipt_shared.safeParse({ code, method: 'share', outcome: 'done' }).success,
    ).toBe(true);
    expect(
      CLIENT_EVENT_SCHEMAS.receipt_shared.safeParse({ code, method: 'copy', outcome: 'failed' }).success,
    ).toBe(true);
    expect(CLIENT_EVENT_SCHEMAS.receipt_sound_toggled.safeParse({ on: false }).success).toBe(true);
    expect(CLIENT_EVENT_SCHEMAS.receipt_sound_toggled.safeParse({ on: false, x: 1 }).success).toBe(false);
    expect(
      CLIENT_EVENT_SCHEMAS.receipt_shared.safeParse({ code, method: 'mail', outcome: 'done' }).success,
    ).toBe(false);
  });
});
