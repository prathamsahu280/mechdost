import { writeOrderedHint } from './ordered-hint';
import { isTransientFailure, missingToken, needsFreshToken, tokenUid } from './auth/token-outcome';
import {
  CancelledDto,
  CheckoutQuoteDto,
  MyOrderDto,
  MyOrdersDto,
  PlacedOrderDto,
  type CheckoutQuote,
  type MyOrder,
  type MyOrders,
} from '@mechdost/shared/checkout-api';

/**
 * The customer's cart, checkout and orders on the MechDost API (real data mode; spec 03/04). Every answer is
 * validated with the shared schemas (hard rule 4); errors come back as the API's code for the screen to translate.
 * Loaded only by the real-mode screens (dynamic imports).
 */
const API = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/$/, '');
const TIMEOUT_MS = 15_000;

export type ApiResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      status: number;
      code: string;
      retryAfterSeconds?: number;
      /** The caller's own order that is in the way (ORDER_ALREADY_PLACED, PAYMENT_BEING_CONFIRMED). */
      orderCode?: string;
    };

export interface Schema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

function errorCode(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || !('error' in body)) return null;
  const { error } = body;
  return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : null;
}

/** `details.orderCode` of an error answer: the caller's own order that is in the way. */
function orderInTheWay(body: unknown): string | undefined {
  const answer = body as { error?: { details?: { orderCode?: unknown } | null } | null } | null;
  const code = answer?.error?.details?.orderCode;
  return typeof code === 'string' ? code : undefined;
}

async function token(locale: string, refresh = false): Promise<string | null> {
  const { currentIdToken } = await import('./auth/firebase-client');
  return currentIdToken(locale, refresh).catch(() => null);
}

export async function call<T>(
  path: string,
  schema: Schema<T>,
  init: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    bearer?: string | null;
    headers?: Record<string, string>;
  } = {},
): Promise<ApiResult<T>> {
  if (!API) return { ok: false, status: 0, code: 'UNAVAILABLE' };
  let res: Response;
  try {
    res = await fetch(`${API}/v1${path}`, {
      method: init.method ?? 'GET',
      headers: {
        ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(init.bearer ? { authorization: `Bearer ${init.bearer}` } : {}),
        ...init.headers,
      },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { ok: false, status: 0, code: 'NETWORK' };
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    // A revoked sign-in (bug 2026-11-28) ends the site session; loaded only on a 401, so no page pays for it.
    if (res.status === 401) {
      const code = errorCode(body);
      void import('./auth/session-ended').then((m) => {
        m.noteApiAnswer(401, code);
      });
    }
    const retryAfter = Number(res.headers.get('retry-after'));
    const orderCode = orderInTheWay(body);
    return {
      ok: false,
      status: res.status,
      code: errorCode(body) ?? `HTTP_${String(res.status)}`,
      ...(res.status === 429 && Number.isFinite(retryAfter) && retryAfter > 0
        ? { retryAfterSeconds: retryAfter }
        : {}),
      ...(orderCode ? { orderCode } : {}),
    };
  }
  const parsed = schema.safeParse(body);
  return parsed.success
    ? { ok: true, data: parsed.data }
    : { ok: false, status: res.status, code: 'BAD_RESPONSE' };
}

/**
 * Signed-in download of raw bytes (the in-app PDF viewer, decision 2026-11-30): same token rules as `authed` (one fresh
 * token after an auth refusal), `maxBytes` checked against the length before anything is kept.
 */
export async function authedBytes(
  locale: string,
  path: string,
  maxBytes: number,
): Promise<ApiResult<Uint8Array>> {
  if (!API) return { ok: false, status: 0, code: 'UNAVAILABLE' };
  const once = async (bearer: string): Promise<ApiResult<Uint8Array>> => {
    let res: Response;
    try {
      res = await fetch(`${API}/v1${path}`, {
        headers: { authorization: `Bearer ${bearer}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(TIMEOUT_MS * 2),
      });
    } catch {
      return { ok: false, status: 0, code: 'NETWORK' };
    }
    if (!res.ok) {
      const body: unknown = await res.json().catch(() => null);
      return { ok: false, status: res.status, code: errorCode(body) ?? `HTTP_${String(res.status)}` };
    }
    const declared = Number(res.headers.get('content-length') ?? '0');
    if (declared > maxBytes) return { ok: false, status: 413, code: 'MEDIA_TOO_LARGE' };
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength > maxBytes) return { ok: false, status: 413, code: 'MEDIA_TOO_LARGE' };
    return { ok: true, data: bytes };
  };
  const first = await token(locale);
  if (!first) return { ok: false, ...missingToken() };
  const res = await once(first);
  if (res.ok || !needsFreshToken(res.status, res.code)) return res;
  const fresh = await token(locale, true);
  return fresh ? once(fresh) : res;
}

/** Signed-in call; refreshes the token once when the API says the verification facts changed. */
export async function authed<T>(
  locale: string,
  path: string,
  schema: Schema<T>,
  init: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    headers?: Record<string, string>;
    /**
     * The account this request must be made as. The token that is sent is checked: if it names another account (or
     * cannot be read) nothing is sent and the answer is `STALE_SESSION`. For writes that were queued while a shared
     * device may have changed person (wishlist, security review 2026-12-15).
     */
    expectUid?: string;
  } = {},
): Promise<ApiResult<T>> {
  const { expectUid, ...rest } = init;
  const wrong = (bearer: string) => expectUid !== undefined && tokenUid(bearer) !== expectUid;
  const stale: ApiResult<T> = { ok: false, status: 0, code: 'STALE_SESSION' };
  const first = await token(locale);
  if (!first) return { ok: false, ...missingToken() };
  if (wrong(first)) return stale;
  init = rest;
  const res = await call(path, schema, { ...init, bearer: first });
  if (res.ok) return res;
  // An expired token or changed verification facts: a fresh token is the fix, never a sign-in (bug 2026-11-29).
  if (needsFreshToken(res.status, res.code)) {
    const fresh = await token(locale, true);
    if (fresh && wrong(fresh)) return stale;
    return fresh ? call(path, schema, { ...init, bearer: fresh }) : res;
  }
  // A read that hit an offline blink or a gateway timeout is tried once more before the person sees an error.
  if (isTransientFailure(init.method ?? 'GET', res.status)) {
    await new Promise<void>((resolve) => setTimeout(resolve, 600));
    return call(path, schema, { ...init, bearer: first });
  }
  return res;
}

export interface QuoteLine {
  sku: string;
  qty: number;
}

/**
 * Server prices for the cart at a PIN: per-shop groups, delivery, GST, COD eligibility, line issues. With personal = true (checkout, signed in) it sends the token so the cash-on-delivery answer is the person's own (founder ruling
 * 2026-11-26); the cart page stays anonymous.
 */
export async function quoteCart(
  locale: string,
  pincode: string,
  lines: readonly QuoteLine[],
  personal = false,
) {
  const bearer = personal ? await token(locale) : null;
  return call<CheckoutQuote>('/checkout/quote', CheckoutQuoteDto, {
    method: 'POST',
    body: { pincode, lines, locale: locale === 'hi' ? 'hi' : 'en' },
    bearer,
  });
}

export interface PlaceInput {
  /** House → line1, street → line2 (decision 2026-12-06 "Address in parts"). */
  address: {
    contactName: string;
    contactPhone: string;
    line1: string;
    line2: string | null;
    landmark: string | null;
    pincode: string;
  };
  lines: readonly QuoteLine[];
  expectedTotalPaise: number;
  business: { gstin: string; businessName: string } | null;
  /** MechDost Coins to use (spec 20); `expectedTotalPaise` already has their discount taken off. */
  coins?: number;
  /** One coupon code (spec 03); `expectedTotalPaise` already has its discount taken off first. */
  couponCode?: string | null;
}

/** Cash on delivery. The same idempotency key for a retry of the same attempt never makes a second order. */
export async function placeCodOrder(locale: string, input: PlaceInput, idempotencyKey: string) {
  const res = await authed(locale, '/orders', PlacedOrderDto, {
    method: 'POST',
    headers: { 'idempotency-key': idempotencyKey },
    body: {
      address: input.address,
      lines: input.lines,
      expectedTotalPaise: input.expectedTotalPaise,
      paymentMethod: 'cod',
      ...(input.business ? { business: input.business } : {}),
      ...(input.coins ? { coins: input.coins } : {}),
      ...(input.couponCode ? { couponCode: input.couponCode } : {}),
      locale: locale === 'hi' ? 'hi' : 'en',
    },
  });
  if (res.ok) writeOrderedHint(true);
  return res;
}

export function fetchMyOrder(locale: string, code: string): Promise<ApiResult<MyOrder>> {
  return authed(
    locale,
    `/orders/${encodeURIComponent(code)}?locale=${locale === 'hi' ? 'hi' : 'en'}`,
    MyOrderDto,
  );
}

export function fetchMyOrders(locale: string, cursor?: string): Promise<ApiResult<MyOrders>> {
  const q = new URLSearchParams({ limit: '20' });
  if (cursor) q.set('cursor', cursor);
  return authed(locale, `/orders?${q.toString()}`, MyOrdersDto);
}

export function cancelMyOrder(locale: string, subCode: string, reasonCode: string, version: number) {
  return authed(locale, `/orders/${encodeURIComponent(subCode)}/cancel`, CancelledDto, {
    method: 'POST',
    body: { reasonCode, version },
  });
}
