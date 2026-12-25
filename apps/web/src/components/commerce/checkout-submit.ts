/**
 * The checkout's submit path (validation, order placing, failure notes), its own chunk: it is needed only when the
 * customer presses "Place order", so it stays out of the checkout's first-load JS (budget 180 KB gz, spec 16, hard rule
 * 6). `checkout-form` loads it when the form mounts, so the press runs it synchronously inside the tap (the receipt
 * sound needs the gesture); the very first press before it arrives simply waits for it.
 */
import { addressPartErrors, composeAddressWithLandmark } from '@mechdost/shared/address-parts';
import { isGstin, normaliseGstin } from '@mechdost/shared/gst';
import type { useTranslations } from 'next-intl';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import { track } from '@/lib/analytics';
import { checkoutErrorKey } from '@/lib/checkout-error';
import { paymentNoteShakes } from '@/lib/payment-note-shake';
import { priceCart } from '@/demo/cart-pricing';
import { coinBalanceOf, redeemCoins } from '@/demo/coins';
import { customerAllowed } from '@/demo/customer-blocks-check';
import { findAccount } from '@/demo/session-state';
import { clearCart, type CartLine } from '@/demo/cart-store';
import type { AppliedCoupon } from '@/lib/coupon-api';
import type { useCartPricing } from '@/lib/use-cart-pricing';
import type { AddressFieldKey } from '../ui/address-fields';
import { firstTouchProps } from '@/lib/first-touch';
import { inPayment } from '@/lib/auth/account-switch';
import { clearCheckoutDraft } from '@/lib/checkout-draft';
import { armReceipt } from '@/lib/receipt/arm';

export type Field = 'name' | 'phone' | AddressFieldKey | 'gstin' | 'businessName' | 'consent';

/** What the form collected (decision 2026-12-06 "Address in parts"). */
export interface Details {
  name: string;
  phone: string;
  house: string;
  street: string;
  landmark: string;
  pincode: string;
}

type CartPricing = ReturnType<typeof useCartPricing>;

/** What the form says above its button; the link is built here, so the form's first load carries one plain link. */
export type OnlineNote = { text: string; link?: { href: string; label: string } } | null;

type Translator<N extends 'checkout' | 'addressForm' | 'coupons'> = ReturnType<typeof useTranslations<N>>;

export type AttemptKeys = Partial<Record<'cod' | 'online', string>>;

/** Everything the submit path reads and sets: the form's state at the moment of the press. */
export interface SubmitContext {
  t: Translator<'checkout'>;
  addr: Translator<'addressForm'>;
  couponT: Translator<'coupons'>;
  locale: string;
  prefix: string;
  realData: boolean;
  isBusiness: boolean;
  sessionId: string | null;
  lines: readonly CartLine[];
  pricing: CartPricing;
  priced: { product: { sku: string }; qty: number }[];
  codAvailable: boolean;
  noPaymentMethod: boolean;
  method: 'cod' | 'online';
  useCoinsOn: boolean;
  coinAccount: string | null;
  redemption: { coins: number; discountPaise: number };
  coinDiscount: number;
  couponDiscount: number;
  coupon: AppliedCoupon | null;
  /**
   * One request key per way to pay and attempt: pressing again continues the same order, never a second one. Cash never
   * reuses the key of a closed online payment, whose unpaid order it would get back as the answer (2026-12-24).
   */
  attemptKeys: RefObject<AttemptKeys>;
  paidHeading: RefObject<HTMLHeadingElement | null>;
  push: (href: string) => void;
  setErrors: Dispatch<SetStateAction<Partial<Record<Field, string>>>>;
  setBlockedNote: (note: string | null) => void;
  setOnlineNote: (note: OnlineNote) => void;
  setSubmitting: (on: boolean) => void;
  setCoupon: (coupon: AppliedCoupon | null) => void;
  setUseCoinsOn: (on: boolean) => void;
  setCoinsReload: Dispatch<SetStateAction<number>>;
  /** The API's total is not the one on screen: ask for the prices and the automatic offer again. */
  setRecheck: Dispatch<SetStateAction<number>>;
  setPaid: (code: string) => void;
  setPayFailures: Dispatch<SetStateAction<number>>;
}

const PHONE = /^[6-9]\d{9}$/;
const PIN = /^[1-9]\d{5}$/;

/** The API's order address: house -> line1, street -> line2. */
const orderAddress = (d: Details) => ({
  contactName: d.name,
  contactPhone: `+91${d.phone}`,
  line1: d.house,
  line2: d.street === '' ? null : d.street,
  landmark: d.landmark === '' ? null : d.landmark,
  pincode: d.pincode,
});

/** Focuses a field at once, or as soon as it mounts (the business fields are a lazy chunk, up to ~10 frames). */
function focusWhenMounted(id: string, tries = 10): void {
  const el = document.getElementById(id);
  if (el) el.focus();
  else if (tries > 0)
    window.requestAnimationFrame(() => {
      focusWhenMounted(id, tries - 1);
    });
}

/** The form pressed: check it, then place the order on the demo store or the API (cash or online). */
export function submitCheckout(c: SubmitContext, data: FormData): void {
  const {
    t,
    addr,
    couponT,
    locale,
    prefix,
    realData,
    isBusiness,
    sessionId,
    lines,
    pricing,
    priced,
    codAvailable,
    noPaymentMethod,
    method,
    useCoinsOn,
    coinAccount,
    redemption,
    coinDiscount,
    couponDiscount,
    coupon,
    attemptKeys,
    paidHeading,
    setErrors,
    setBlockedNote,
    setOnlineNote,
    setSubmitting,
    setCoupon,
    setUseCoinsOn,
    setCoinsReload,
    setRecheck,
    setPaid,
    setPayFailures,
  } = c;
  const router = { push: c.push };
  const signInLink = () => ({
    href: `${prefix}/login?next=${encodeURIComponent(`${prefix}/checkout`)}`,
    label: t('onlineSignInLink'),
  });
  const verifyLink = () => ({ href: `${prefix}/account`, label: t('onlineVerifyLink') });
  /** The customer's own order the answer names: they can open it. */
  const orderLink = (code: string | undefined) =>
    code ? { href: `${prefix}/orders/${code}`, label: t('onlineOrderLink') } : undefined;
  /** Real data mode, cash on delivery: the API places the order (one key per attempt, never a second order). */
  async function placeCodApi(details: Details, business: { gstin: string; businessName: string } | null) {
    const quote = pricing.quote;
    setOnlineNote(null);
    if (pricing.error === 'PINCODE_NOT_SERVICEABLE') {
      setErrors({ pincode: t('errService') });
      document.getElementById('checkout-pincode')?.focus();
      return;
    }
    if (!quote) {
      setOnlineNote({ text: pricing.status === 'error' ? t('pricesError') : t('pricesLoading') });
      return;
    }
    // Judged on what the customer pays at the door, after coins (the server checks the same and decides).
    if (!codAvailable) {
      setOnlineNote({ text: t('cod_not_eligible') });
      return;
    }
    setSubmitting(true);
    const orderKey = (attemptKeys.current.cod ??= crypto.randomUUID().replace(/-/g, ''));
    const { placeCodOrder } = await import('@/lib/orders-api');
    // The order request holds back the account-switch reload (`inPayment`, `account-switch.ts`).
    const res = await inPayment(
      () =>
        placeCodOrder(
          locale,
          {
            address: orderAddress(details),
            lines: priced.map(({ product, qty }) => ({ sku: product.sku, qty })),
            expectedTotalPaise: quote.totalPaise - couponDiscount - coinDiscount,
            business,
            coins: coinDiscount > 0 ? redemption.coins : 0,
            // An automatic offer is not sent: the server finds it again (never stacked with a code, 2026-11-16).
            couponCode: coupon?.source === 'code' ? coupon.coupon.code : null,
          },
          orderKey,
        ),
      (r) => r.ok,
    );
    setSubmitting(false);
    if (res.ok && res.data.paymentMethod === 'cod') {
      track('purchase_submitted', {
        code: res.data.code,
        valuePaise: res.data.totalPaise,
        demo: false,
        businessPurchase: business !== null,
        offer: coupon?.source ?? null,
        ...firstTouchProps(),
      });
      clearCart();
      clearCheckoutDraft();
      attemptKeys.current = {};
      router.push(`${prefix}/orders/${res.data.code}?new=1`);
      return;
    }
    // An online order in the answer is not this order (the API refuses the key itself; this is the second lock): never
    // "placed", and the next press asks anew.
    const code = res.ok ? 'IDEMPOTENCY_MISMATCH' : res.code;
    track('click', { id: `checkout_cod_${code.toLowerCase()}`, path: window.location.pathname });
    if (
      [
        'PRICE_CHANGED',
        'OUT_OF_STOCK',
        'CHECKOUT_UNAVAILABLE',
        'IDEMPOTENCY_MISMATCH',
        'COINS_CHANGED',
        'INSUFFICIENT_COINS',
        'COUPON_INVALID',
      ].includes(code)
    )
      attemptKeys.current = {};
    if (code === 'PRICE_CHANGED') setRecheck((n) => n + 1);
    // The coupon no longer applies (used up, ended, cart changed): drop it, show the new total, let them choose again.
    if (code === 'COUPON_INVALID') {
      setCoupon(null);
      setOnlineNote({ text: couponT('err_changed') });
      return;
    }
    // The coins changed (spent elsewhere, or the rules changed): reload them and let the customer check again.
    if (code === 'COINS_CHANGED' || code === 'INSUFFICIENT_COINS') {
      setUseCoinsOn(false);
      setCoinsReload((n) => n + 1);
      setOnlineNote({ text: t('coins_api_changed') });
      return;
    }
    // One cart, one live order: the online payment is on its way, or these products are ordered already (a lost answer).
    if (!res.ok && (code === 'ORDER_ALREADY_PLACED' || code === 'PAYMENT_BEING_CONFIRMED')) {
      setOnlineNote({
        text: t(code === 'ORDER_ALREADY_PLACED' ? 'online_order_exists' : 'online_confirming'),
        link: orderLink(res.orderCode),
      });
      return;
    }
    const specific = checkoutErrorKey(code);
    const note =
      code === 'AUTH_REQUIRED'
        ? { text: t('cod_sign_in'), link: signInLink() }
        : code === 'VERIFICATION_REQUIRED'
          ? { text: t('cod_verify_email'), link: verifyLink() }
          : code === 'PRICE_CHANGED'
            ? { text: t('cod_price_changed') }
            : code === 'OUT_OF_STOCK' || code === 'CHECKOUT_UNAVAILABLE'
              ? { text: t('online_cart_changed') }
              : code === 'COD_NOT_ALLOWED' || code === 'PAYMENT_METHOD_UNAVAILABLE'
                ? { text: t('cod_not_allowed') }
                : code === 'COD_NOT_ELIGIBLE'
                  ? { text: t('cod_not_eligible') }
                  : code === 'ORDERS_BLOCKED'
                    ? { text: t('blockedOrders') }
                    : { text: specific ? t(specific) : t('cod_unavailable') };
    setOnlineNote(note);
  }

  async function payOnlineNow(details: Details, business: { gstin: string; businessName: string } | null) {
    setOnlineNote(null);
    setSubmitting(true);
    const idempotencyKey = (attemptKeys.current.online ??= crypto.randomUUID());
    void import('@/lib/shake'); // warm the failed-payment shake (pick 5B) while the window opens
    const { payOnline } = await import('@/lib/payments/pay-online');
    const result = await payOnline({
      locale,
      idempotencyKey,
      lines: priced.map(({ product, qty }) => ({ sku: product.sku, qty })),
      address: orderAddress(details),
      business,
      coins: coinDiscount > 0 ? { count: redemption.coins, discountPaise: coinDiscount } : null,
      coupon: coupon
        ? { code: coupon.source === 'code' ? coupon.coupon.code : null, discountPaise: couponDiscount }
        : null,
    });
    setSubmitting(false);
    if (result.ok) {
      track('click', { id: 'checkout_paid_online', path: window.location.pathname });
      // `ok` = the API said paid. The same event as cash on delivery, so orders per link count both.
      track('purchase_submitted', {
        code: result.orderCode,
        valuePaise: result.totalPaise,
        demo: false,
        businessPurchase: business !== null,
        offer: coupon?.source ?? null,
        ...firstTouchProps(),
      });
      clearCart();
      clearCheckoutDraft();
      attemptKeys.current = {};
      setPaid(result.orderCode);
      window.requestAnimationFrame(() => paidHeading.current?.focus());
      return;
    }
    track('click', { id: `checkout_online_${result.reason}`, path: window.location.pathname });
    // A changed cart, price or details, or a closed payment window, needs a fresh order: the next try gets a new key.
    if (
      result.reason === 'cart_changed' ||
      result.reason === 'price_changed' ||
      result.reason === 'expired' ||
      result.reason === 'needs_refund' ||
      result.reason === 'details_changed' ||
      result.reason === 'coins_changed'
    )
      attemptKeys.current = {};
    if (result.reason === 'price_changed') setRecheck((n) => n + 1);
    if (result.reason === 'coins_changed') {
      setUseCoinsOn(false);
      setCoinsReload((n) => n + 1);
    }
    if (result.reason === 'coupon_invalid') {
      setCoupon(null);
      setOnlineNote({ text: couponT('err_changed') });
      return;
    }
    if (result.reason === 'api') {
      const specific = checkoutErrorKey(result.code ?? '');
      setOnlineNote({ text: t(specific ?? 'online_unavailable') });
      return;
    }
    setOnlineNote({
      text: t(`online_${result.reason}`),
      link:
        result.reason === 'sign_in'
          ? signInLink()
          : result.reason === 'verify_email'
            ? verifyLink()
            : ['order_exists', 'confirming', 'needs_refund'].includes(result.reason)
              ? orderLink(result.orderCode)
              : undefined,
    });
    if (paymentNoteShakes(result.reason)) setPayFailures((n) => n + 1);
  }

  function submit(data: FormData) {
    const value = (k: string) => {
      const v = data.get(k);
      return typeof v === 'string' ? v.trim() : '';
    };
    const phone = value('phone')
      .replace(/\D/g, '')
      .replace(/^91(?=\d{10}$)/, '');
    const pincode = value('pincode');
    const next: Partial<Record<Field, string>> = {};
    if (value('name').length < 2) next.name = t('errName');
    if (!PHONE.test(phone)) next.phone = t('errPhone');
    const missing = addressPartErrors({ house: value('house'), street: value('street'), pincode });
    if (missing.includes('house')) next.house = addr('errHouse');
    if (missing.includes('street')) next.street = addr('errStreet');
    if (!PIN.test(pincode)) next.pincode = t('errPincode');
    // Demo: Raipur only. Real data mode: the API decides which PINs are served (any city, rule 7).
    else if (!realData && !pincode.startsWith('4920')) next.pincode = t('errService');
    const business = isBusiness
      ? { gstin: normaliseGstin(value('gstin')), businessName: value('businessName') }
      : null;
    if (business && !isGstin(business.gstin)) next.gstin = t('errGstin');
    if (business && (business.businessName.length < 2 || business.businessName.length > 120))
      next.businessName = t('errBusinessName');
    if (data.get('consent') !== 'on') next.consent = t('errConsent');
    setErrors(next);
    const firstError = Object.keys(next)[0];
    if (firstError) {
      focusWhenMounted(`checkout-${firstError}`);
      return;
    }
    // Customer blocks (spec 08): the signed-in account, or the account behind the phone number typed in, so
    // signing out does not get round a block. The demo takes cash on delivery only, so a COD block stops ordering.
    const allowed = realData
      ? { order: true, cod: true }
      : customerAllowed(sessionId ?? findAccount(phone)?.id ?? null);
    if (!allowed.order || !allowed.cod) {
      setBlockedNote(allowed.order ? t('blockedCod') : t('blockedOrders'));
      track('click', {
        id: allowed.order ? 'checkout_blocked_cod' : 'checkout_blocked_orders',
        path: window.location.pathname,
      });
      return;
    }
    setBlockedNote(null);
    // No way to pay here (the demo has no online payment and cash on delivery is not theirs): say so, order nothing.
    if (noPaymentMethod) {
      setOnlineNote({ text: t('codNoMethod') });
      return;
    }
    // The order-placed receipt prints (with sound) only after this tap: arm it now, inside the gesture, before any
    // await (decision 2026-12-04, receipt A).
    armReceipt();
    const details: Details = {
      name: value('name'),
      phone,
      house: value('house'),
      street: value('street'),
      landmark: value('landmark'),
      pincode,
    };
    if (method === 'online') {
      void payOnlineNow(details, business);
      return;
    }
    if (realData) {
      void placeCodApi(details, business);
      return;
    }
    setSubmitting(true);
    // The browser demo's order keeps one address line: "house, street, landmark".
    const demoCustomer = {
      name: details.name,
      phone,
      address: composeAddressWithLandmark(details.house, details.street, details.landmark),
      pincode,
    };
    void import('@/demo/store').then(
      ({ placeDemoOrder }) => {
        // Re-check the balance at the moment of ordering (another tab may have used the coins); no await between the
        // check, the order and the redemption.
        const spend =
          useCoinsOn && coinAccount && redemption.coins > 0 && coinBalanceOf(coinAccount) >= redemption.coins
            ? { accountId: coinAccount, coins: redemption.coins, discountPaise: redemption.discountPaise }
            : null;
        const order = placeDemoOrder(demoCustomer, priceCart(lines), spend, business);
        if (spend) redeemCoins(spend.accountId, spend.coins, order.code);
        track('purchase_submitted', {
          code: order.code,
          valuePaise: order.totalPaise,
          demo: true,
          businessPurchase: business !== null,
          ...firstTouchProps(),
        });
        clearCheckoutDraft();
        router.push(`${prefix}/orders/${order.code}?new=1`);
      },
      () => {
        // The chunk did not load (offline): nothing was ordered; the button comes back for another try.
        setSubmitting(false);
        setOnlineNote({ text: t('cod_unavailable') });
      },
    );
  }
  submit(data);
}
