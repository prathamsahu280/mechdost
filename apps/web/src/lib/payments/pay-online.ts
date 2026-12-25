/**
 * Pay online with Razorpay Standard Checkout (spec 03 § Online payment; plan 2026-11-12). Loaded only when the
 * customer chooses "Pay online" (dynamic import: keeps the checkout page inside the JS budget). Steps:
 * 1. the API quotes the cart (server prices) and places the order (`paymentMethod: 'online'`, idempotency key);
 * 2. Razorpay Checkout opens with the order id the API created;
 * 3. on success the API verifies the signature and fetches the payment before marking the order paid.
 * The amount is never sent by the browser. Needs real sign-in (Firebase): the API knows who is paying.
 */
import { missingToken } from '@/lib/auth/token-outcome';
import { accountGuard, inPayment } from '@/lib/auth/account-switch';
import { writeOrderedHint } from '@/lib/ordered-hint';

const API = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');
const CHECKOUT_JS = 'https://checkout.razorpay.com/v1/checkout.js';

export type PayOnlineResult =
  /** `totalPaise`: what the API placed the order for, for the order event only. */
  | { ok: true; orderCode: string; totalPaise: number }
  | {
      ok: false;
      reason:
        | 'sign_in'
        | 'verify_email'
        | 'unavailable'
        | 'cart_changed'
        | 'price_changed'
        /** The coins chosen are no longer allowed (balance or cap changed): re-check them. */
        | 'coins_changed'
        /** The coupon no longer applies (used up, ended, or the cart changed): it is dropped and the total re-quoted. */
        | 'coupon_invalid'
        | 'blocked'
        | 'cancelled'
        | 'failed'
        | 'not_confirmed'
        /** The order had closed before the money came: the team refunds it. */
        | 'needs_refund'
        /** The same cart is a live order already: paid, or cash on delivery (`orderCode`). */
        | 'order_exists'
        /** The payment of an order with the same cart is on its way (`orderCode`). */
        | 'confirming'
        /** The payment window of this order closed: the next try starts a new order. */
        | 'expired'
        /** Name, phone or address changed since the last try: the next try starts a new order. */
        | 'details_changed'
        /** The API refused with a code the customer can act on (rate limit, PIN not served, invalid details...). */
        | 'api';
      /** The API error code when `reason` is `api` (shown through `checkoutErrorKey`). */
      code?: string;
      orderCode?: string;
    };

export interface PayOnlineInput {
  locale: string;
  /** Same key for a retry of the same attempt: the API returns the same order, never a second one. */
  idempotencyKey: string;
  lines: { sku: string; qty: number }[];
  /** House → line1, street → line2 (decision 2026-12-06 "Address in parts"). */
  address: {
    contactName: string;
    contactPhone: string;
    line1: string;
    line2: string | null;
    landmark: string | null;
    pincode: string;
  };
  /** Optional business purchase (GST invoice). */
  business?: { gstin: string; businessName: string } | null;
  /** MechDost Coins to use and the discount they give (spec 20); the API re-checks both. */
  coins?: { count: number; discountPaise: number } | null;
  /** One coupon (spec 03) and the discount it gave on the screen; the API re-checks it and the total. */
  coupon?: { code: string | null; discountPaise: number } | null;
}

interface RazorpayHandle {
  keyId: string;
  orderId: string;
  amountPaise: number;
  currency: 'INR';
}

export interface RazorpaySuccess {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open(): void;
  on(event: 'payment.failed', handler: () => void): void;
}

export type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

let loading: Promise<RazorpayConstructor | null> | null = null;

/** Load checkout.js once (allowed by the CSP in real-sign-in builds). */
export function loadCheckout(): Promise<RazorpayConstructor | null> {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  loading ??= new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = CHECKOUT_JS;
    script.async = true;
    script.onload = () => {
      resolve(window.Razorpay ?? null);
    };
    script.onerror = () => {
      loading = null;
      resolve(null);
    };
    document.head.appendChild(script);
  });
  return loading;
}

async function api(path: string, token: string | null, body: unknown, extra: Record<string, string> = {}) {
  return fetch(`${API}/v1${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...extra,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
}

/**
 * Razorpay's `prefill` object: only the parts that exist, so checkout does not ask again for what the account already
 * has (QA 2026-11-16, bug 9). An empty value is left out, never sent blank.
 */
export function razorpayPrefill(parts: {
  name?: string | null;
  email?: string | null;
  contact?: string | null;
}): { name?: string; email?: string; contact?: string } {
  const out: { name?: string; email?: string; contact?: string } = {};
  const name = parts.name?.trim();
  const email = parts.email?.trim();
  const contact = parts.contact?.trim();
  if (name) out.name = name;
  if (email) out.email = email;
  if (contact) out.contact = contact;
  return out;
}

/** The signed-in account's name, email and phone from `GET /v1/me` (nothing when it cannot be read). */
export async function accountPrefill(): Promise<{ name?: string; email?: string; contact?: string }> {
  try {
    const { fetchMe } = await import('@/lib/auth/firebase-client');
    const me = await fetchMe(true);
    return me && me !== 'blocked'
      ? razorpayPrefill({ name: me.name, email: me.email, contact: me.phone })
      : {};
  } catch {
    return {};
  }
}

/** The order's payment status: the callback or Razorpay's webhook may have moved it. Null when it cannot be read. */
async function paymentStatusOf(code: string, token: string): Promise<string | null> {
  const res = await fetch(`${API}/v1/orders/${encodeURIComponent(code)}`, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!res?.ok) return null;
  return ((await res.json()) as { paymentStatus?: string }).paymentStatus ?? null;
}

interface ApiError {
  code?: string;
  details?: { orderCode?: string } | null;
}
const errorOf = async (res: Response): Promise<ApiError> =>
  ((await res.json().catch(() => ({}))) as { error?: ApiError }).error ?? {};

/** The payment holds back the account-switch reload (`inPayment`, `account-switch.ts`). */
export async function payOnline(input: PayOnlineInput): Promise<PayOnlineResult> {
  const result = await inPayment(
    () => placeAndPay(input),
    (r) => r.ok,
  );
  if (result.ok) writeOrderedHint(true);
  return result;
}

async function placeAndPay(input: PayOnlineInput): Promise<PayOnlineResult> {
  if (!API) return { ok: false, reason: 'unavailable' };
  const { currentIdToken } = await import('@/lib/auth/firebase-client');
  const accountChanged = accountGuard();
  let token = await currentIdToken(input.locale).catch(() => null);
  if (!token) return { ok: false, reason: missingToken().code === 'NETWORK' ? 'unavailable' : 'sign_in' };

  try {
    // 1. Server prices, this person's own (mechanic price): the order is priced the same way. A token the quote cannot use is
    // read as a guest's there; the order below then answers for it.
    const quoteRes = await api('/checkout/quote', token, {
      pincode: input.address.pincode,
      lines: input.lines,
      locale: input.locale === 'hi' ? 'hi' : 'en',
    });
    if (!quoteRes.ok) {
      const { code: quoteCode } = await errorOf(quoteRes);
      if (quoteRes.status < 500 && quoteCode) return { ok: false, reason: 'api', code: quoteCode };
      return { ok: false, reason: 'unavailable' };
    }
    const quote = (await quoteRes.json()) as { ok: boolean; onlineTotalPaise: number };
    if (!quote.ok) return { ok: false, reason: 'cart_changed' };

    // 2. Place the order paid online; the API creates and stores the Razorpay order.
    const order = {
      address: input.address,
      lines: input.lines,
      expectedTotalPaise:
        quote.onlineTotalPaise - (input.coupon?.discountPaise ?? 0) - (input.coins?.discountPaise ?? 0),
      paymentMethod: 'online',
      ...(input.business ? { business: input.business } : {}),
      ...(input.coins && input.coins.count > 0 ? { coins: input.coins.count } : {}),
      ...(input.coupon?.code ? { couponCode: input.coupon.code } : {}),
      locale: input.locale === 'hi' ? 'hi' : 'en',
    };
    const idem = { 'idempotency-key': input.idempotencyKey };
    let placeRes = await api('/orders', token, order, idem);
    let refusal = placeRes.ok ? {} : await errorOf(placeRes);
    if (refusal.code === 'VERIFICATION_REQUIRED') {
      // The sign-in token still carries the old "email not verified" fact when the email link was opened after
      // signing in: refresh it once, then retry with the same key (never a second order).
      const fresh = await currentIdToken(input.locale, true).catch(() => null);
      // Another account may have signed in meanwhile: the fresh token would be theirs.
      if (accountChanged()) return { ok: false, reason: 'cancelled' };
      if (fresh) {
        token = fresh;
        placeRes = await api('/orders', token, order, idem);
        refusal = placeRes.ok ? {} : await errorOf(placeRes);
      }
    }
    if (!placeRes.ok) {
      const { code } = refusal;
      const orderCode = refusal.details?.orderCode;
      if (code === 'ORDER_ALREADY_PLACED') return { ok: false, reason: 'order_exists', orderCode };
      if (code === 'PAYMENT_BEING_CONFIRMED') return { ok: false, reason: 'confirming', orderCode };
      if (code === 'PRICE_CHANGED') return { ok: false, reason: 'price_changed' };
      if (code === 'COINS_CHANGED' || code === 'INSUFFICIENT_COINS')
        return { ok: false, reason: 'coins_changed' };
      if (code === 'COUPON_INVALID') return { ok: false, reason: 'coupon_invalid' };
      if (code === 'ORDERS_BLOCKED') return { ok: false, reason: 'blocked' };
      if (code === 'VERIFICATION_REQUIRED') return { ok: false, reason: 'verify_email' };
      if (code === 'AUTH_REQUIRED') return { ok: false, reason: 'sign_in' };
      if (code === 'CHECKOUT_UNAVAILABLE' || code === 'OUT_OF_STOCK')
        return { ok: false, reason: 'cart_changed' };
      if (code === 'IDEMPOTENCY_MISMATCH') return { ok: false, reason: 'details_changed' };
      // Any other refusal the customer can act on (rate limit, PIN not served, too many lines...) keeps its code.
      if (placeRes.status < 500 && code) return { ok: false, reason: 'api', code };
      return { ok: false, reason: 'unavailable' };
    }
    const placed = (await placeRes.json()) as {
      code: string;
      paymentStatus: string;
      totalPaise: number;
      razorpay?: RazorpayHandle | null;
    };
    const paid = { ok: true, orderCode: placed.code, totalPaise: placed.totalPaise } as const;
    const handle = placed.razorpay;
    // A retry of an attempt that was already paid (for example the confirmation timed out) is a success, never
    // "choose cash on delivery"; an attempt whose window closed starts over (final review 2026-11-12, finding 4).
    if (!handle) {
      if (placed.paymentStatus === 'paid') return paid;
      if (placed.paymentStatus === 'expired') return { ok: false, reason: 'expired', orderCode: placed.code };
      return { ok: false, reason: 'unavailable', orderCode: placed.code };
    }

    // 3. Razorpay Checkout.
    const Razorpay = await loadCheckout();
    if (!Razorpay) return { ok: false, reason: 'unavailable', orderCode: placed.code };
    // The form's name and phone win (they are what the order ships to); the account's email fills the rest.
    const account = await accountPrefill();
    const prefill = razorpayPrefill({
      ...account,
      name: input.address.contactName,
      contact: input.address.contactPhone,
    });
    if (accountChanged()) return { ok: false, reason: 'cancelled', orderCode: placed.code };
    const success = await new Promise<RazorpaySuccess | 'cancelled' | 'failed'>((resolve) => {
      let failedOnce = false;
      const rzp = new Razorpay({
        key: handle.keyId,
        order_id: handle.orderId,
        amount: handle.amountPaise,
        currency: handle.currency,
        name: 'MechDost',
        description: placed.code,
        prefill,
        theme: { color: '#ea5728' },
        handler: (res: RazorpaySuccess) => {
          resolve(res);
        },
        modal: {
          // Closing after a failed attempt is a failure; closing without trying is a cancel.
          ondismiss: () => {
            resolve(failedOnce ? 'failed' : 'cancelled');
          },
        },
      });
      // Razorpay keeps the modal open after a failed attempt so the customer can retry.
      rzp.on('payment.failed', () => {
        failedOnce = true;
      });
      rzp.open();
    });
    if (success === 'cancelled' || success === 'failed')
      return { ok: false, reason: success, orderCode: placed.code };
    // Another account is signed in now: the verification (with that token) never runs for it.
    if (accountChanged()) return { ok: false, reason: 'not_confirmed', orderCode: placed.code };

    // 4. The API verifies (signature, then a server fetch) before the order counts as paid.
    // Money may already be taken here: a failure from now on is "not confirmed yet", never "unavailable".
    const outcome = await api('/payments/razorpay/verify', token, {
      razorpayOrderId: success.razorpay_order_id,
      razorpayPaymentId: success.razorpay_payment_id,
      razorpaySignature: success.razorpay_signature,
    })
      .then(async (res) => (res.ok ? ((await res.json()) as { outcome: string }).outcome : null))
      .catch(() => null);
    // The webhook may have told the API first (the callback then answers "unchanged"): the order says how it stands.
    const status = outcome === 'paid' ? 'paid' : await paymentStatusOf(placed.code, token);
    if (status === 'paid') return paid;
    // It had closed before the money came (its time ended, or cash replaced it): never "it shows on your order soon".
    if (outcome === 'needs_refund' || status === 'expired')
      return { ok: false, reason: 'needs_refund', orderCode: placed.code };
    return { ok: false, reason: 'not_confirmed', orderCode: placed.code };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
