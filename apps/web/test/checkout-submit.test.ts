/**
 * The last press of the checkout (review 2026-12-24): after a closed online payment, "Cash on delivery" sent the same
 * request key, the API answered with the unpaid online order, and the customer saw "Order placed" for an order nobody
 * had paid and that closed itself half an hour later.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OnlineNote, SubmitContext } from '@/components/commerce/checkout-submit';

const api = vi.hoisted(() => ({
  cash: vi.fn(),
  online: vi.fn(),
  track: vi.fn(),
}));
vi.mock('@/lib/orders-api', () => ({ placeCodOrder: api.cash }));
vi.mock('@/lib/payments/pay-online', () => ({ payOnline: api.online }));
vi.mock('@/lib/analytics', () => ({ track: api.track }));
vi.mock('@/lib/first-touch', () => ({
  firstTouchProps: () => ({ ftSource: 'poster', ftMedium: 'qr', ftCampaign: 'battery' }),
}));

const { submitCheckout } = await import('@/components/commerce/checkout-submit');

const form = () => {
  const f = new FormData();
  const values = {
    name: 'Asha Verma',
    phone: '9812345678',
    house: 'C-605',
    street: 'Sarona',
    landmark: '',
    pincode: '492099',
    consent: 'on',
  };
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};
const placed = (paymentMethod: 'cod' | 'online') => ({
  ok: true,
  data: { code: 'MD-RPR-2026-ABC123', paymentMethod, totalPaise: 50_000 },
});

function checkout(method: 'cod' | 'online') {
  const seen = {
    note: null as string | null,
    link: undefined as { href: string; label: string } | undefined,
    went: [] as string[],
    paid: [] as string[],
  };
  const ctx = {
    t: (key: string) => key,
    addr: (key: string) => key,
    couponT: (key: string) => key,
    locale: 'en',
    prefix: '/hi',
    realData: true,
    isBusiness: false,
    sessionId: 'a',
    lines: [],
    pricing: { quote: { totalPaise: 50_000 }, status: 'ready', error: null },
    priced: [{ product: { sku: 'OIL-1' }, qty: 1 }],
    codAvailable: true,
    noPaymentMethod: false,
    method,
    useCoinsOn: false,
    coinAccount: null,
    redemption: { coins: 0, discountPaise: 0 },
    coinDiscount: 0,
    couponDiscount: 0,
    coupon: null,
    attemptKeys: { current: {} },
    paidHeading: { current: null },
    push: (href: string) => seen.went.push(href),
    setErrors: () => undefined,
    setBlockedNote: () => undefined,
    setOnlineNote: (n: OnlineNote) => {
      seen.note = n?.text ?? null;
      seen.link = n?.link;
    },
    setSubmitting: () => undefined,
    setCoupon: () => undefined,
    setUseCoinsOn: () => undefined,
    setCoinsReload: () => undefined,
    setRecheck: () => undefined,
    setPaid: (code: string) => seen.paid.push(code),
    setPayFailures: () => undefined,
  } as unknown as SubmitContext;
  return { ctx, seen };
}
const press = async (ctx: SubmitContext) => {
  submitCheckout(ctx, form());
  for (let i = 0; i < 8; i += 1) await new Promise((done) => setTimeout(done, 0));
};
const cashKey = (call: number) => api.cash.mock.calls[call]?.[2] as string;
const onlineKey = (call: number) =>
  (api.online.mock.calls[call]?.[0] as { idempotencyKey: string }).idempotencyKey;

const kept = new Map<string, string>();
beforeEach(() => {
  api.cash.mockReset();
  api.online.mockReset();
  api.track.mockReset();
  kept.clear();
  kept.set('mechdost-cart', '[{"slug":"oil","qty":1,"sku":"OIL-1"}]');
  const storage = {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => kept.set(k, v),
    removeItem: (k: string) => kept.delete(k),
  };
  vi.stubGlobal('window', {
    location: { pathname: '/checkout' },
    localStorage: storage,
    sessionStorage: storage,
    requestAnimationFrame: () => 0,
  });
  vi.stubGlobal('document', { getElementById: () => null, cookie: '' });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('one request key per way to pay', () => {
  it('cash after a closed online payment is its own request; going back to online continues the first one', async () => {
    api.online.mockResolvedValue({ ok: false, reason: 'cancelled' });
    api.cash.mockResolvedValue({ ok: false, status: 503, code: 'UNAVAILABLE' });
    const { ctx } = checkout('online');
    await press(ctx);
    await press({ ...ctx, method: 'cod' });
    await press({ ...ctx, method: 'online' });
    await press({ ...ctx, method: 'cod' });
    expect(cashKey(0)).not.toBe(onlineKey(0));
    // The same attempt again is the same request: never a second order.
    expect(onlineKey(1)).toBe(onlineKey(0));
    expect(cashKey(1)).toBe(cashKey(0));
  });
});

describe('the answer to a cash press', () => {
  it('a cash order is placed: the cart empties and the order page opens', async () => {
    api.cash.mockResolvedValue(placed('cod'));
    const { ctx, seen } = checkout('cod');
    await press(ctx);
    expect(seen.went).toEqual(['/hi/orders/MD-RPR-2026-ABC123?new=1']);
    expect(kept.get('mechdost-cart')).toBe('[]');
  });

  it('an online order in the answer is a failure: nothing is called placed, the cart stays, the next press is new', async () => {
    api.cash.mockResolvedValue(placed('online'));
    const { ctx, seen } = checkout('cod');
    await press(ctx);
    expect(seen.went).toEqual([]);
    expect(seen.note).toBe('cod_unavailable');
    expect(kept.get('mechdost-cart')).not.toBe('[]');
    await press(ctx);
    expect(cashKey(1)).not.toBe(cashKey(0));
  });
});

/** One cart, one live order (2026-12-24): the API refuses the second one and names the first; the customer can open it. */
describe('the same cart is an order already', () => {
  const MINE = 'MD-RPR-2026-7K3Q9X';
  const open = { href: `/hi/orders/${MINE}`, label: 'onlineOrderLink' };

  it.each([
    ['ORDER_ALREADY_PLACED', 'online_order_exists'],
    ['PAYMENT_BEING_CONFIRMED', 'online_confirming'],
  ])('cash refused with %s: says so, links that order, keeps the cart', async (code, text) => {
    api.cash.mockResolvedValue({ ok: false, status: 409, code, orderCode: MINE });
    const { ctx, seen } = checkout('cod');
    await press(ctx);
    expect(seen).toMatchObject({ note: text, link: open, went: [], paid: [] });
    expect(kept.get('mechdost-cart')).not.toBe('[]');
  });

  it.each(['order_exists', 'confirming'])('online refused (%s): the same words and link', async (reason) => {
    api.online.mockResolvedValue({ ok: false, reason, orderCode: MINE });
    const { ctx, seen } = checkout('online');
    await press(ctx);
    expect(seen).toMatchObject({ note: `online_${reason}`, link: open, went: [], paid: [] });
  });

  it('paid after the order had closed: a refund is promised, not an order; the next press is a new order', async () => {
    api.online.mockResolvedValue({ ok: false, reason: 'needs_refund', orderCode: MINE });
    const { ctx, seen } = checkout('online');
    await press(ctx);
    expect(seen).toMatchObject({ note: 'online_needs_refund', link: open, paid: [] });
    await press(ctx);
    expect(onlineKey(1)).not.toBe(onlineKey(0));
  });

  it('the sign-in link still comes back to the checkout', async () => {
    api.online.mockResolvedValue({ ok: false, reason: 'sign_in' });
    const { ctx, seen } = checkout('online');
    await press(ctx);
    expect(seen).toMatchObject({
      note: 'online_sign_in',
      link: { href: '/hi/login?next=%2Fhi%2Fcheckout', label: 'onlineSignInLink' },
    });
  });
});

/** Orders per link (links report, 2026-12-24): paid online or cash, the browser says once which link brought the order. */
describe('the order event', () => {
  const orders = () => api.track.mock.calls.filter(([event]) => event === 'purchase_submitted');
  const LINK = { ftSource: 'poster', ftMedium: 'qr', ftCampaign: 'battery' };

  it('a confirmed online payment sends it once, with the order code, the total of the API and the link', async () => {
    api.online.mockResolvedValue({ ok: true, orderCode: 'MD-RPR-2026-NLN123', totalPaise: 48_900 });
    const { ctx, seen } = checkout('online');
    await press(ctx);
    expect(seen.paid).toEqual(['MD-RPR-2026-NLN123']);
    expect(orders()).toEqual([
      [
        'purchase_submitted',
        {
          code: 'MD-RPR-2026-NLN123',
          valuePaise: 48_900,
          demo: false,
          businessPurchase: false,
          offer: null,
          ...LINK,
        },
      ],
    ]);
  });

  it.each([
    'cancelled',
    'failed',
    'not_confirmed',
    'needs_refund',
    'expired',
    'order_exists',
    'confirming',
    'unavailable',
  ])('an online payment that is not a confirmed order (%s) sends none', async (reason) => {
    api.online.mockResolvedValue({ ok: false, reason, orderCode: 'MD-RPR-2026-NLN123' });
    const { ctx } = checkout('online');
    await press(ctx);
    expect(api.track).toHaveBeenCalled();
    expect(orders()).toEqual([]);
  });

  it('a payment confirmed on the second press sends it once', async () => {
    api.online.mockResolvedValueOnce({ ok: false, reason: 'not_confirmed', orderCode: 'MD-RPR-2026-NLN123' });
    api.online.mockResolvedValueOnce({ ok: true, orderCode: 'MD-RPR-2026-NLN123', totalPaise: 48_900 });
    const { ctx } = checkout('online');
    await press(ctx);
    await press(ctx);
    expect(onlineKey(1)).toBe(onlineKey(0));
    expect(orders()).toHaveLength(1);
  });

  it('cash on delivery sends the same event', async () => {
    api.cash.mockResolvedValue(placed('cod'));
    const { ctx } = checkout('cod');
    await press(ctx);
    expect(orders()).toEqual([
      [
        'purchase_submitted',
        {
          code: 'MD-RPR-2026-ABC123',
          valuePaise: 50_000,
          demo: false,
          businessPurchase: false,
          offer: null,
          ...LINK,
        },
      ],
    ]);
  });

  it('says which kind of offer came off, never a typed code (2026-12-25)', async () => {
    for (const source of ['automatic', 'code'] as const) {
      api.track.mockClear();
      api.cash.mockResolvedValue(placed('cod'));
      const { ctx } = checkout('cod');
      ctx.coupon = { source, coupon: { code: 'SECRET50' }, discountPaise: 10_000 } as typeof ctx.coupon;
      await press(ctx);
      expect(orders()).toMatchObject([['purchase_submitted', { offer: source }]]);
      expect(JSON.stringify(orders())).not.toContain('SECRET50');
    }
  });
});
