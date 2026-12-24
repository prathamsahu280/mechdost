/**
 * Pay online (final review 2026-11-12, finding 4): retries must never tell a customer who already paid to choose
 * cash on delivery, and a closed or changed attempt starts over instead of getting stuck. The API and Razorpay
 * Checkout are fakes; nothing leaves the test.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { payOnline as PayOnlineFn } from '@/lib/payments/pay-online';
import { noteAccount } from '@/lib/auth/account-switch';

const hooks = vi.hoisted(() => ({ onFreshToken: (): void => undefined }));

vi.mock('@/lib/auth/firebase-client', () => ({
  currentIdToken: (_locale: string, fresh?: boolean) => {
    if (fresh) hooks.onFreshToken();
    return Promise.resolve('token-test');
  },
}));

let payOnline: typeof PayOnlineFn;

const API = 'http://api.test';
const INPUT = {
  locale: 'en',
  idempotencyKey: 'pay-online-test-000001',
  lines: [{ sku: 'SKU-1', qty: 1 }],
  address: {
    contactName: 'Ravi',
    contactPhone: '+919876543210',
    line1: 'House 12',
    line2: 'Pandri',
    landmark: null,
    pincode: '492004',
  },
};
const HANDLE = { keyId: 'rzp_test_Fake', orderId: 'order_Fake000001', amountPaise: 48900, currency: 'INR' };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Fake API: quote always fine; the place answer, the verify answer and the order status are per test. */
function fakeApi(opts: { place: () => Response; verify?: () => Promise<Response>; orderStatus?: string }) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (url.endsWith('/v1/checkout/quote'))
        return Promise.resolve(json(200, { ok: true, onlineTotalPaise: 48900 }));
      if (url.endsWith('/v1/orders') && init?.method === 'POST') return Promise.resolve(opts.place());
      if (url.endsWith('/v1/payments/razorpay/verify'))
        return opts.verify ? opts.verify() : Promise.resolve(json(200, { outcome: 'paid' }));
      if (url.includes('/v1/orders/'))
        return Promise.resolve(json(200, { paymentStatus: opts.orderStatus ?? 'created' }));
      return Promise.reject(new Error(`unexpected ${url}`));
    }),
  );
}

/** Razorpay Checkout that completes the payment as soon as it opens. */
class PayingCheckout {
  constructor(private readonly options: { handler: (r: unknown) => void; order_id: string }) {}
  /** Failure events never fire in these tests. */
  on(): void {
    return undefined;
  }
  open() {
    this.options.handler({
      razorpay_payment_id: 'pay_Fake000001',
      razorpay_order_id: this.options.order_id,
      razorpay_signature: 'sig',
    });
  }
}

beforeAll(async () => {
  vi.stubEnv('NEXT_PUBLIC_API_URL', API);
  ({ payOnline } = await import('@/lib/payments/pay-online'));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('payOnline retries', () => {
  it('a retry of an attempt that was already paid is a success', async () => {
    fakeApi({
      place: () =>
        json(200, { code: 'MD-RPR-2026-AAAAAA', paymentStatus: 'paid', totalPaise: 48_900, razorpay: null }),
    });
    expect(await payOnline(INPUT)).toEqual({ ok: true, orderCode: 'MD-RPR-2026-AAAAAA', totalPaise: 48_900 });
  });

  it('a retry after the payment window closed starts over', async () => {
    fakeApi({
      place: () => json(200, { code: 'MD-RPR-2026-BBBBBB', paymentStatus: 'expired', razorpay: null }),
    });
    expect(await payOnline(INPUT)).toMatchObject({ ok: false, reason: 'expired' });
  });

  it('changed details under the same attempt start over instead of "unavailable"', async () => {
    fakeApi({ place: () => json(409, { error: { code: 'IDEMPOTENCY_MISMATCH' } }) });
    expect(await payOnline(INPUT)).toMatchObject({ ok: false, reason: 'details_changed' });
  });
});

describe('after Razorpay took the payment', () => {
  const placed = () =>
    json(201, { code: 'MD-RPR-2026-CCCCCC', paymentStatus: 'created', totalPaise: 48_900, razorpay: HANDLE });

  it('a failed confirmation call is "not confirmed yet", never "unavailable"', async () => {
    vi.stubGlobal('window', { Razorpay: PayingCheckout });
    fakeApi({ place: placed, verify: () => Promise.reject(new Error('timeout')) });
    expect(await payOnline(INPUT)).toMatchObject({ ok: false, reason: 'not_confirmed' });
  });

  it('counts as paid when the webhook confirmed it first', async () => {
    vi.stubGlobal('window', { Razorpay: PayingCheckout });
    fakeApi({
      place: placed,
      verify: () => Promise.resolve(json(200, { outcome: 'unchanged' })),
      orderStatus: 'paid',
    });
    expect(await payOnline(INPUT)).toEqual({ ok: true, orderCode: 'MD-RPR-2026-CCCCCC', totalPaise: 48_900 });
  });
});

describe('money that arrives for an order that is closed (review 2026-12-24, F2)', () => {
  const run = async (verify: () => Promise<Response>, orderStatus: string) => {
    vi.stubGlobal('window', { Razorpay: PayingCheckout });
    fakeApi({
      place: () => json(201, { code: 'MD-RPR-2026-AAAAAA', paymentStatus: 'created', razorpay: HANDLE }),
      verify,
      orderStatus,
    });
    return payOnline(INPUT);
  };
  const refund = { ok: false, reason: 'needs_refund', orderCode: 'MD-RPR-2026-AAAAAA' };

  it('is a refund, never "it shows on your order soon"', async () => {
    expect(await run(() => Promise.resolve(json(200, { outcome: 'needs_refund' })), 'expired')).toEqual(
      refund,
    );
  });

  it('also when the webhook told the API first, or the confirmation call failed: the order says it is closed', async () => {
    expect(await run(() => Promise.resolve(json(200, { outcome: 'unchanged' })), 'expired')).toEqual(refund);
    expect(await run(() => Promise.reject(new Error('timeout')), 'expired')).toEqual(refund);
  });

  it('an order paid twice stays a paid order (the second payment is refunded by the team)', async () => {
    expect(await run(() => Promise.resolve(json(200, { outcome: 'needs_refund' })), 'paid')).toMatchObject({
      ok: true,
    });
  });
});

describe('the same cart is an order already (review 2026-12-24, M2)', () => {
  it.each([
    ['ORDER_ALREADY_PLACED', 'order_exists'],
    ['PAYMENT_BEING_CONFIRMED', 'confirming'],
  ])('%s: the payment window never opens and the order is named', async (code, reason) => {
    vi.stubGlobal('window', { Razorpay: PayingCheckout });
    fakeApi({ place: () => json(409, { error: { code, details: { orderCode: 'MD-RPR-2026-7K3Q9X' } } }) });
    expect(await payOnline(INPUT)).toEqual({ ok: false, reason, orderCode: 'MD-RPR-2026-7K3Q9X' });
  });
});

describe('the price asked for just before paying', () => {
  it('is the signed-in person’s own (mechanic price), like the order’s', async () => {
    fakeApi({
      place: () => json(200, { code: 'MD-RPR-2026-AAAAAA', paymentStatus: 'paid', razorpay: null }),
    });
    await payOnline(INPUT);
    const [url, init] = vi.mocked(fetch).mock.calls[0] ?? [];
    expect(url).toBe(`${API}/v1/checkout/quote`);
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer token-test');
  });
});

describe('payOnline hides no actionable API code (audit 2026-12-10, A-H2)', () => {
  const err = (status: number, code: string) => json(status, { error: { code, message: 'x' } });

  it('a quote refused for the PIN or the rate limit comes back as that code', async () => {
    for (const [status, code] of [
      [422, 'PINCODE_NOT_SERVICEABLE'],
      [429, 'RATE_LIMITED'],
      [400, 'VALIDATION'],
    ] as const) {
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.resolve(err(status, code))),
      );
      expect(await payOnline(INPUT)).toEqual({ ok: false, reason: 'api', code });
    }
  });

  it('a server error on the quote stays unavailable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(err(500, 'INTERNAL'))),
    );
    expect(await payOnline(INPUT)).toMatchObject({ ok: false, reason: 'unavailable' });
  });

  it('a place error with its own code passes through; a 5xx stays unavailable', async () => {
    fakeApi({ place: () => err(429, 'RATE_LIMITED') });
    expect(await payOnline(INPUT)).toEqual({ ok: false, reason: 'api', code: 'RATE_LIMITED' });
    fakeApi({ place: () => err(422, 'CART_MAX_LINES') });
    expect(await payOnline(INPUT)).toEqual({ ok: false, reason: 'api', code: 'CART_MAX_LINES' });
    fakeApi({ place: () => err(503, 'UNAVAILABLE') });
    expect(await payOnline(INPUT)).toMatchObject({ ok: false, reason: 'unavailable' });
  });
});

describe('another account signs in while a payment is under way (review 2026-12-17)', () => {
  const placed = () => json(201, { code: 'MD-RPR-2026-DDDDDD', paymentStatus: 'created', razorpay: HANDLE });
  const err = (status: number, code: string) => json(status, { error: { code, message: 'x' } });
  const verifyCalls = () =>
    vi.mocked(fetch).mock.calls.filter(([url]) => (url as string).endsWith('/v1/payments/razorpay/verify'));

  afterEach(() => {
    hooks.onFreshToken = () => undefined;
    noteAccount(null, false);
  });

  it('the refreshed token of the retry is never used when another account signed in meanwhile', async () => {
    noteAccount('a', true);
    hooks.onFreshToken = () => {
      noteAccount('b', false);
    };
    let places = 0;
    fakeApi({
      place: () => {
        places += 1;
        return err(403, 'VERIFICATION_REQUIRED');
      },
    });
    expect(await payOnline(INPUT)).toEqual({ ok: false, reason: 'cancelled' });
    expect(places).toBe(1); // no second request with the other person's token
  });

  it('the window never opens for another account', async () => {
    noteAccount('a', true);
    const opened = vi.fn();
    class Spy extends PayingCheckout {
      override open() {
        opened();
      }
    }
    vi.stubGlobal('window', { Razorpay: Spy });
    fakeApi({
      place: () => {
        noteAccount('b', false);
        return placed();
      },
    });
    expect(await payOnline(INPUT)).toMatchObject({ ok: false, reason: 'cancelled' });
    expect(opened).not.toHaveBeenCalled();
  });

  it('the verification never runs with the token of another account', async () => {
    noteAccount('a', true);
    class Switching extends PayingCheckout {
      override open() {
        noteAccount('b', false);
        super.open();
      }
    }
    vi.stubGlobal('window', { Razorpay: Switching });
    fakeApi({ place: placed });
    // The window succeeded: the customer has paid, so never "cancelled" (the webhook confirms it).
    expect(await payOnline(INPUT)).toEqual({
      ok: false,
      reason: 'not_confirmed',
      orderCode: 'MD-RPR-2026-DDDDDD',
    });
    expect(verifyCalls()).toHaveLength(0);
  });

  it('the same account (token refresh, tab focus) carries on to the end', async () => {
    noteAccount('a', true);
    vi.stubGlobal('window', { Razorpay: PayingCheckout });
    fakeApi({ place: placed });
    noteAccount('a', false);
    expect(await payOnline(INPUT)).toEqual({ ok: true, orderCode: 'MD-RPR-2026-DDDDDD' });
  });
});
