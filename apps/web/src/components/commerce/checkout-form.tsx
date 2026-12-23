'use client';

import { coinRedemption, type CoinRules } from '@mechdost/shared/coins';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { lazy, Suspense, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import type { SavedAddress } from '@mechdost/shared/account-api';
import { partsFromSaved, splitAddressLine } from '@mechdost/shared/address-parts';
import { SavingLine } from '@/components/savings/saving-line';
import { track } from '@/lib/analytics';
import { checkoutSavingsPaise, savingsBand } from '@mechdost/shared/savings';
import { armReceipt } from '@/lib/receipt/arm';
import { formatPrice } from '@/lib/format';
import { MechanicPriceNote } from './mechanic-price-note';
import { useCoins } from '@/demo/coins';
import { customerAllowed, useCustomerBlocks } from '@/demo/customer-blocks';
import { useSession } from '@/demo/session-state';
import { coinRulesFrom, useSiteSettings } from '@/demo/site-settings';
import { useCart, useHydrated } from '@/demo/cart-store';
import { useCartPricing } from '@/lib/use-cart-pricing';
import { freeDeliveryHints } from '@/lib/free-delivery-hint';
import { checkoutTotals } from '@/lib/checkout-totals';
import { coinRulesFromApi } from '@/lib/coins-view';
import { codChoice, codNextAction, isCheckoutBuyer } from '@/lib/cod-view';
import { demoCodEligibility, useDemoCod } from '@/demo/cod';

// Real sign-in: the customer's saved addresses (design 2026-11-15), loaded only for a signed-in customer.
const SavedAddressPicker = lazy(() =>
  import('../account/saved-pickers').then((m) => ({ default: m.SavedAddressPicker })),
);
import { productNameFor } from '@/demo/i18n/product-name';
import type { AppliedCoupon } from '@/lib/coupon-api';
import { useSessionEnded } from '@/lib/auth/session-ended-flag';
import {
  checkoutDraftWaits,
  claimCheckoutDraft,
  clearCheckoutDraft,
  isDraftField,
  readCheckoutDraft,
  saveCheckoutDraft,
  type CheckoutDraft,
} from '@/lib/checkout-draft';

// Real data mode: the coupon field (spec 03), loaded only when the customer opens checkout, never with the page shell.
const CheckoutCoupon = lazy(() => import('./checkout-coupon'));
/** The order-placed receipt after an online payment (decision 2026-12-04): its own chunk, loaded only once paid. */
const PaidReceipt = lazy(() => import('./paid-receipt'));
// Cash on delivery on request (founder ruling 2026-11-26): loaded only when the customer opens it.
const CodRequestPanel = lazy(() => import('./cod-request-panel'));
// Signed out: the step before the form (founder 2026-12-23), loaded only for them.
const CheckoutSignInStep = lazy(() => import('./checkout-sign-in-step'));
// Opened by their own controls (JS budget, spec 16): the business details and the Coins choice.
const loadBusinessFields = () => import('./checkout-business-fields');
const loadCoinsChoice = () => import('./checkout-coins-choice');
const CheckoutBusinessFields = lazy(loadBusinessFields);
const CheckoutCoinsChoice = lazy(loadCoinsChoice);

/**
 * Build-time modes, written inline so each build folds them and drops the other mode's code (JS budget, Q-RCPT-1
 * 2026-12-05; learning L233: an imported DATA_MODE / AUTH_MODE constant is not folded). Same rules as
 * `lib/data-mode.ts` and `lib/auth/mode.ts`: anything but exactly `api` / `firebase` means demo.
 */
const REAL_DATA = process.env.NEXT_PUBLIC_DATA_MODE === 'api';
const FIREBASE_AUTH = process.env.NEXT_PUBLIC_AUTH_MODE === 'firebase';

/**
 * The empty-cart view, shown only when the cart really is empty: its own chunk (JS budget, Q-RCPT-1 2026-12-05). Until
 * the browser cart is read, a skeleton holds the place, so a full cart never flashes "Your cart is empty".
 */
const CartView = lazy(() => import('./cart-view').then((m) => ({ default: m.CartView })));
const cartSkeleton = <div className="skeleton h-80 rounded-card" aria-hidden="true" />;

/** The demo order book (orders, routing, delivery codes): loaded only when a demo order is placed. */
const loadDemoStore = () => import('@/demo/store');

import type { Field, SubmitContext } from './checkout-submit';

/** The submit path: its own chunk (JS budget), warmed when the form mounts so the press runs inside the tap. */
const loadSubmit = () => import('./checkout-submit');
let submitModule: Awaited<ReturnType<typeof loadSubmit>> | null = null;

const PIN = /^[1-9]\d{5}$/;

/** How long an empty browser cart may wait for the account's saved one after a sign-in. */
const CART_WAIT_MS = 4000;
/** `SYNC_KEY` of `lib/cart-sync.ts` (pinned by a test): written once this browser has seen the account's cart. */
const cartNeverSynced = (): boolean => {
  try {
    return window.localStorage.getItem('mechdost-cart-sync') === null;
  } catch {
    return false;
  }
};

/**
 * Checkout step (spec 03): labelled fields, inline errors, error summary focus. Demo data mode: cash on delivery
 * uses the demo store. Real data mode (`NEXT_PUBLIC_DATA_MODE=api`, launch 2026-11-16): the API quotes the cart
 * for the typed PIN and both payment methods place the order on the API (`lib/orders-api.ts`, idempotency key per
 * attempt); "Pay online" opens Razorpay Checkout (`lib/payments/pay-online.ts`, loaded only when chosen).
 */

/**
 * The address in parts loads with the form's first paint but outside the checkout's first-load JS (budget 180 KB gz,
 * spec 16: the address-in-parts fields took /checkout to 180.3 KB). React `lazy` (already in this chunk) rather than
 * next/dynamic, whose loader added weight of its own (180.5 KB). The placeholder keeps their height (no shift).
 */
const AddressFields = lazy(() => import('../ui/address-fields').then((m) => ({ default: m.AddressFields })));

export function CheckoutForm() {
  const t = useTranslations('checkout');
  const cartT = useTranslations('cart');
  const couponT = useTranslations('coupons');
  const addr = useTranslations('addressForm');
  const locale = useLocale();
  const router = useRouter();
  const lines = useCart();
  const hydrated = useHydrated();
  const realData = REAL_DATA;
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [blockedNote, setBlockedNote] = useState<string | null>(null);
  // Online payment (Razorpay) needs real sign-in: the API knows who pays.
  const onlineAvailable = FIREBASE_AUTH;
  // The customer's choice; `method` below falls back to online when cash on delivery is not offered to them.
  const [chosenMethod, setMethod] = useState<'cod' | 'online'>('cod');
  // Cash on delivery on request (founder ruling 2026-11-26): the request panel, opened from the payment choice.
  const [codPanel, setCodPanel] = useState(false);
  const [codRequested, setCodRequested] = useState(false);
  const [onlineNote, setOnlineNote] = useState<{ text: string; link?: 'sign_in' | 'verify_email' } | null>(
    null,
  );
  const [paid, setPaid] = useState<string | null>(null);
  // One key per attempt: retrying after a closed popup reuses the same order on the API.
  const attemptKey = useRef<string | null>(null);
  const paidHeading = useRef<HTMLHeadingElement>(null);
  const session = useSession();
  /**
   * The API takes orders from signed-in customers only, so the real build asks for that before the first field (founder
   * 2026-12-23), also when the sign-in ends while the form is open (this browser's cart went with it, the account's own
   * cart comes back with the next sign-in). The demo takes guest orders and has no such step.
   */
  const ended = useSessionEnded();
  const needsSignIn = FIREBASE_AUTH && hydrated && session === null && (lines.length > 0 || ended);
  /** What this person typed before they had to sign in (again); read once per account, before the form is drawn. */
  const owner = session?.id ?? null;
  const [kept, setKept] = useState<{ owner: string | null; draft: CheckoutDraft | null } | null>(null);
  const draft = kept?.draft ?? null;
  /** Something was typed into this form: walking through filled fields alone keeps nothing. */
  const typing = useRef(false);
  // A failed online payment or a closed payment window shakes only its note (pick 5B, `motion.wrong_code_shake`); the
  // text and alert stay as they were.
  const onlineNoteEl = useRef<HTMLParagraphElement>(null);
  const [payFailures, setPayFailures] = useState(0);
  useEffect(() => {
    // Loaded with the payment (warmed in payOnlineNow), so the checkout's first load does not carry it.
    if (payFailures > 0) void import('@/lib/shake').then((m) => m.shake(onlineNoteEl.current));
  }, [payFailures]);
  useEffect(() => {
    if (needsSignIn) return;
    void loadSubmit().then((m) => {
      submitModule = m;
    });
    // Warmed too, so a tap on the business toggle or a Coins choice finds its chunk already here.
    void loadBusinessFields();
    void loadCoinsChoice();
  }, [needsSignIn]);
  // MechDost Coins (spec 20): signed-in customers may use coins for part of the products, never delivery.
  const settings = useSiteSettings();
  // Demo data mode: coins live in the demo store. Real data mode: the API's balance and rules (`GET /me/coins`,
  // loaded lazily), and the API re-checks the coins inside the order (409 COINS_CHANGED).
  const coinAccount = !realData && session?.role === 'customer' ? session.id : null;
  // DC-P14: every signed-in role except a shop may buy (workshop owners, delivery agents, staff with a customer side).
  const realCustomer = realData && session && isCheckoutBuyer(session.role, true) ? session.id : null;
  const [apiCoins, setApiCoins] = useState<{ balance: number; rules: CoinRules } | null>(null);
  const [coinsReload, setCoinsReload] = useState(0);
  useEffect(() => {
    if (!realCustomer) return;
    let live = true;
    void import('@/lib/coins-api').then(async (api) => {
      const res = await api.fetchMyCoins(locale);
      // Coins are optional at checkout: without an answer the section stays hidden and the order goes ahead.
      if (live && res.ok) setApiCoins({ balance: res.data.balance, rules: coinRulesFromApi(res.data.rules) });
    });
    return () => {
      live = false;
    };
  }, [realCustomer, locale, coinsReload]);
  // A signed-in customer starts from their name, number and default address (QA 2026-11-14, U6 / crawler F3:
  // everything was empty and the PIN fixed at 492001). Guests keep the Raipur PIN hint.
  const customer = session && isCheckoutBuyer(session.role, realData) ? session : null;
  const home = customer
    ? (customer.addresses.find((a) => a.isDefault) ?? customer.addresses[0] ?? null)
    : null;
  // A saved address picked from the API (real sign-in) replaces the prefill below; null = type a different one.
  const [picked, setPicked] = useState<SavedAddress | null>(null);
  const base = {
    name: customer?.name ?? '',
    phone: customer?.phone ?? '',
    ...splitAddressLine(home?.line1),
    landmark: home?.landmark ?? '',
    pincode: home?.pincode ?? '492001',
  };
  const prefill = picked
    ? {
        name: picked.contactName,
        phone: picked.contactPhone.replace(/^\+91/, ''),
        ...partsFromSaved(picked.line1, picked.line2),
        landmark: picked.landmark ?? '',
        pincode: picked.pincode,
      }
    : draft
      ? { ...draft, pincode: draft.pincode || base.pincode }
      : base;
  const pickKey = picked?.id ?? (draft ? 'kept' : 'typed');
  // Real data mode re-quotes as the PIN changes (the server's prices, delivery and GST are the only numbers shown).
  const [typedPin, setTypedPin] = useState<string | null>(null);
  // The API refused the total on screen: the prices and the automatic offer are asked for again.
  const [recheck, setRecheck] = useState(0);
  // A signed-in customer's quote is personal: the server says whether cash on delivery is theirs.
  const pricing = useCartPricing(
    lines,
    typedPin !== null && PIN.test(typedPin) ? typedPin : prefill.pincode,
    locale,
    realCustomer !== null,
    recheck,
  );
  const { priced, subtotalPaise, deliveryPaise, totalPaise } = pricing;
  const hints = pricing.quote ? freeDeliveryHints(pricing.quote.groups) : [];
  // One coupon (spec 03, real data mode): taken off first; the server re-checks it when the order is placed.
  const [coupon, setCoupon] = useState<AppliedCoupon | null>(null);
  const couponDiscount = coupon?.discountPaise ?? 0;
  const couponProducts = coupon?.productDiscountPaise ?? 0;
  const quotePin = typedPin !== null && PIN.test(typedPin) ? typedPin : prefill.pincode;
  // A signed-in customer's block is known before they type anything: say so at once and stop the order
  // (QA 2026-11-14, crawler F2: it was only shown after submitting). The typed-phone check below stays.
  useCustomerBlocks();
  // The API enforces blocks itself in real data mode (403 ORDERS_BLOCKED); the demo checks them here.
  const signedInAllowed = session && !realData ? customerAllowed(session.id) : null;
  const knownBlock =
    signedInAllowed && (!signedInAllowed.order || !signedInAllowed.cod)
      ? signedInAllowed.order
        ? t('blockedCod')
        : t('blockedOrders')
      : null;
  const demoCoins = useCoins(coinAccount);
  const balance = realData ? (apiCoins?.balance ?? 0) : demoCoins.balance;
  // Coins come after the coupon: on what the products cost once the coupon's share is off (spec 20). A mechanic price
  // line counts only its margin above the shop's price (`discountablePaise`, the server's own base).
  const redemption = coinRedemption(
    balance,
    Math.max(0, (pricing.quote?.discountablePaise ?? subtotalPaise) - couponProducts),
    realData ? (apiCoins?.rules ?? { ...coinRulesFrom(settings), maxRedeemBp: 0 }) : coinRulesFrom(settings),
  );
  const [useCoinsOn, setUseCoinsOn] = useState(false);
  // Who may pay cash (founder ruling 2026-11-26): the API's answer in real data mode, the demo store's otherwise; judged
  // on what is paid at the door (after the coupon and Coins) like the server. Unknown while the first quote loads.
  const demoCod = useDemoCod();
  const pieces = priced.reduce((sum, l) => sum + l.qty, 0);
  const codDiscount = (useCoinsOn ? redemption.discountPaise : 0) + couponDiscount;
  const codState = realData
    ? pricing.quote
      ? codChoice(pricing.quote, { discountPaise: codDiscount, pieces })
      : null
    : codChoice(
        {
          totalPaise,
          cod: {
            allowed: true,
            reason: null,
            capPaise: Number.MAX_SAFE_INTEGER,
            eligibility: demoCodEligibility(demoCod, session?.role === 'customer' ? session.id : null),
            minOrderPaise: demoCod.minOrderPaise,
            minItems: demoCod.minItems,
          },
        },
        { discountPaise: codDiscount, pieces },
      );
  // A request just sent here reads as pending until the next quote says so too.
  const codReason =
    codRequested && codState?.available === false ? 'request_pending' : (codState?.reason ?? null);
  const codAvailable = codState?.available ?? true;
  const codAction = codRequested
    ? null
    : codNextAction(codState?.reason ?? null, codState?.canRequest ?? false);
  const method: 'cod' | 'online' = codAvailable ? chosenMethod : 'online';
  // Neither way to pay (the demo has no online payment): ordering waits for cash on delivery.
  const noPaymentMethod = !codAvailable && !onlineAvailable;
  const shownReason = codAvailable || needsSignIn ? null : codReason;
  useEffect(() => {
    if (shownReason)
      track('checkout_cod_unavailable_shown', {
        surface: 'checkout',
        reason: shownReason,
        canRequest: codAction === 'request',
      });
  }, [shownReason, codAction]);
  // Demo: coins are a demo-store discount on cash on delivery only. Real data: the API applies them to both methods.
  const coinDiscount = useCoinsOn && (realData || method === 'cod') ? redemption.discountPaise : 0;
  const showCoins = (coinAccount !== null || realCustomer !== null) && balance > 0;
  // The summary always adds up: a cash-on-delivery fee is its own line, and paying online does not carry it.
  const { feePaise, payablePaise } = checkoutTotals({
    method,
    totalPaise,
    codFeePaise: pricing.codFeePaise,
    onlineTotalPaise: pricing.onlineTotalPaise,
    coinDiscountPaise: coinDiscount,
    couponDiscountPaise: couponDiscount,
  });
  // "You save" on this order (decision 2026-12-13): the quote's printed-MRP and free-delivery saving plus the coupon
  // and Coins picked here. Real data mode: the server's estimate only (null = admin switched "Your savings" off).
  const savingsOn = realData ? Boolean(pricing.quote?.savingsEstimate) : true;
  const saving = savingsOn
    ? checkoutSavingsPaise(pricing.savings, { couponPaise: couponDiscount, coinsPaise: coinDiscount })
    : 0;
  const savingExcluded = pricing.savings.excludedLines;
  useEffect(() => {
    if (saving <= 0) return;
    track('savings_viewed', {
      surface: 'checkout',
      state: 'estimate',
      band: savingsBand(saving),
      excluded: Math.min(savingExcluded, 99),
    });
  }, [saving, savingExcluded]);
  const prefix = locale === 'hi' ? '/hi' : '';
  // A press while the quote is still loading would do nothing: the button shows a pending state instead (QA 2026-11-16, bug 4).
  const checkingPrices = realData && pricing.status === 'loading';
  // Business purchase (buyer GSTIN plan 2026-11-13): optional; checked with the shared, Zod-free GST helpers.
  const [isBusiness, setIsBusiness] = useState(false);
  const [gstinInput, setGstinInput] = useState('');
  // Once this browser's session is known, and again when it changes: before the fields are drawn, so they start filled.
  if (hydrated && kept?.owner !== owner) {
    const typed = readCheckoutDraft(owner);
    setKept({ owner, draft: typed });
    if (typed?.gstin || typed?.businessName) {
      setIsBusiness(true);
      setGstinInput(typed.gstin);
    }
  }
  useEffect(() => {
    // Another person's entry left in this tab is deleted, not only passed over.
    if (owner) claimCheckoutDraft(owner);
  }, [owner]);
  // Just signed in again: this browser's cart is empty until the account's own arrives. Hold the place for a moment
  // instead of saying "Your cart is empty".
  const [waited, setWaited] = useState(false);
  const cartComing = REAL_DATA && session !== null && lines.length === 0 && !waited && cartNeverSynced();
  useEffect(() => {
    if (!cartComing) return;
    const timer = setTimeout(() => {
      setWaited(true);
    }, CART_WAIT_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [cartComing]);
  const formShown = !needsSignIn && lines.length > 0;
  const restored = formShown && draft !== null;
  const restoredBusiness = draft !== null && (draft.gstin !== '' || draft.businessName !== '');
  const restoredAddress = draft !== null && (draft.house !== '' || draft.street !== '');
  useEffect(() => {
    if (restored) track('checkout_draft_restored', { address: restoredAddress, business: restoredBusiness });
  }, [restored, restoredAddress, restoredBusiness]);
  // A verified trade account (audience entry design 2026-11-22): its saved GSTIN and business name are offered here.
  // Optional like the rest: nothing is switched on or required for the customer. Loaded lazily, real sign-in only.
  const [trade, setTrade] = useState<{ gstin: string | null; businessName: string } | null>(null);
  useEffect(() => {
    if (!FIREBASE_AUTH) return;
    let live = true;
    void import('@/lib/business-api')
      .then(({ fetchTradeProfile }) => fetchTradeProfile(locale))
      .then((res) => {
        if (!live || !res.ok || res.data.status !== 'verified') return;
        setTrade({ gstin: res.data.gstin, businessName: res.data.businessName ?? '' });
        const saved = res.data.gstin ?? '';
        setGstinInput((typed) => typed || saved);
      });
    return () => {
      live = false;
    };
  }, [locale]);
  // Shop accounts never buy (user 2026-11-22): the note and the way back, no form.
  if (session?.role === 'shop')
    return (
      <section className="rounded-card border border-line-card bg-surface p-7 shadow-card">
        <p role="note" className="text-sm font-bold text-ink">
          {cartT('sellerCannotOrder')}
        </p>
        <Link
          href={`${locale === 'hi' ? '/hi' : ''}/shop`}
          className="press mt-4 inline-flex min-h-11 items-center justify-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover"
        >
          {cartT('continue')}
        </Link>
      </section>
    );
  if (paid)
    return (
      <section className="rounded-card border border-line-card bg-surface p-7 shadow-card">
        <h2 ref={paidHeading} tabIndex={-1} className="font-heading text-xl font-extrabold text-ink">
          {t('paidTitle')}
        </h2>
        <p className="mt-2 text-sm text-ink">{t('paidBody', { code: paid })}</p>
        <Link
          href={`${prefix}/account`}
          className="press mt-5 inline-flex min-h-11 items-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover"
        >
          {t('paidNext')}
        </Link>
        <Suspense fallback={null}>
          <PaidReceipt code={paid} />
        </Suspense>
      </section>
    );

  /** What is being ordered: beside the form, and beside the sign-in step so the cart is seen to be safe. */
  const summary = (
    <aside className="rounded-card border border-line-card bg-surface p-6 shadow-card">
      <h2 className="font-heading text-lg font-extrabold text-ink">{cartT('summary')}</h2>
      <ul className="mt-3 space-y-2 text-sm">
        {priced.map(({ product, qty, linePaise, listPricePaise }) => (
          <li key={product.slug} className="flex justify-between gap-3">
            <span className="text-ink">
              {productNameFor(product.slug, product.name, locale)} <span className="text-muted">× {qty}</span>
              {listPricePaise ? (
                <span className="mt-0.5 block text-xs font-bold text-success">{t('mechanicPriceTag')}</span>
              ) : null}
            </span>
            <span className="font-bold text-ink">{formatPrice(linePaise)}</span>
          </li>
        ))}
      </ul>
      <MechanicPriceNote price={pricing.quote?.mechanicPrice} />
      <dl className="mt-4 space-y-2 border-t border-line pt-3 text-sm">
        <div className="flex justify-between">
          <dt className="text-muted">{cartT('subtotal')}</dt>
          <dd className="font-bold">{formatPrice(subtotalPaise)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted">{cartT('delivery')}</dt>
          <dd className="font-bold">{deliveryPaise === 0 ? cartT('free') : formatPrice(deliveryPaise)}</dd>
        </div>
        {feePaise > 0 ? (
          <div className="flex justify-between">
            <dt className="text-muted">{t('codFee')}</dt>
            <dd className="font-bold">{formatPrice(feePaise)}</dd>
          </div>
        ) : null}
        {couponDiscount > 0 ? (
          <div className="flex justify-between text-success">
            <dt>
              {coupon?.source === 'automatic'
                ? couponT('auto_applied', { title: coupon.coupon.title })
                : couponT('line', { code: coupon?.coupon.code ?? '' })}
            </dt>
            <dd className="font-bold">−{formatPrice(couponDiscount)}</dd>
          </div>
        ) : null}
        {coinDiscount > 0 ? (
          <div className="flex justify-between text-success">
            <dt>{t('coinsLine', { coins: redemption.coins })}</dt>
            <dd className="font-bold">−{formatPrice(coinDiscount)}</dd>
          </div>
        ) : null}
        <div className="flex justify-between text-base">
          <dt className="font-bold">{cartT('total')}</dt>
          <dd className="font-heading text-xl font-extrabold">{formatPrice(payablePaise)}</dd>
        </div>
      </dl>
      <SavingLine paise={saving} variant="checkout" />
      {/* The hint names the threshold the server applied to each shop's group (PIN, shop or city), so it never
          disagrees with the charge (QA 2026-11-16, bug 7). The demo has no quote and keeps the city setting. */}
      {pricing.quote ? (
        hints.map((h) => (
          <p key={h.seller} className="mt-3 text-xs text-muted">
            {cartT('freeDeliveryGroupHint', { amount: formatPrice(h.minPaise) })}
          </p>
        ))
      ) : deliveryPaise > 0 ? (
        <p className="mt-3 text-xs text-muted">{cartT('freeDeliveryHint')}</p>
      ) : null}
      {/* A PIN no city serves yet is delivered by courier (decision 2026-12-09 "Open Chhattisgarh"): say so, with the
          window the admin set. */}
      {pricing.quote?.delivery?.mode === 'courier' &&
      pricing.quote.delivery.daysMin !== null &&
      pricing.quote.delivery.daysMax !== null ? (
        <p className="mt-3 text-sm font-bold text-ink">
          {t('courierNote', { min: pricing.quote.delivery.daysMin, max: pricing.quote.delivery.daysMax })}
        </p>
      ) : null}
      {/* Sell on order (2026-12-09): a part with no shop yet ships after MechDost confirms one. */}
      {pricing.quote?.groups.some((g) => g.sellOnOrder === true) ? (
        <p className="mt-3 text-xs text-muted">
          {cartT('sellOnOrderNote', { days: Math.max(...pricing.quote.groups.map((g) => g.leadDays)) })}
        </p>
      ) : null}
    </aside>
  );
  if (needsSignIn)
    return (
      <div className="grid gap-6 nav:grid-cols-[1fr_360px] nav:items-start">
        <Suspense fallback={cartSkeleton}>
          <CheckoutSignInStep ended={ended} typed={checkoutDraftWaits()} />
        </Suspense>
        {priced.length > 0 ? summary : null}
      </div>
    );
  if (realData && priced.length === 0 && pricing.status !== 'ready' && !submitting)
    return (
      <p
        role={pricing.status === 'error' ? 'alert' : 'status'}
        className="rounded-card border border-line-card bg-surface p-6 text-sm font-bold text-ink shadow-card"
      >
        {pricing.status === 'error' ? t('pricesError') : t('pricesLoading')}
      </p>
    );
  // Demo: the catalogue is still arriving for a cart with lines; hold the place, never flash "empty".
  if (!realData && pricing.status === 'loading' && !submitting) return cartSkeleton;
  if (priced.length === 0 && !submitting)
    return hydrated && !cartComing ? (
      <Suspense fallback={cartSkeleton}>
        <CartView />
      </Suspense>
    ) : (
      cartSkeleton
    );

  function onSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const ctx: SubmitContext = {
      t,
      addr,
      couponT,
      locale,
      prefix,
      realData,
      isBusiness,
      sessionId: session?.id ?? null,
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
      attemptKey,
      paidHeading,
      push: (href) => {
        router.push(href);
      },
      armReceipt,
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
    };
    // Loaded already (warmed on mount): run inside the tap. Only a press before it arrives waits for it.
    if (submitModule) submitModule.submitCheckout(ctx, data);
    else
      void loadSubmit().then((m) => {
        m.submitCheckout(ctx, data);
      });
  }

  function keepTyped(e: SyntheticEvent<HTMLFormElement>) {
    if (!isDraftField((e.target as HTMLInputElement).name)) return;
    if (e.type === 'input') typing.current = true;
    if (typing.current) saveCheckoutDraft(owner, new FormData(e.currentTarget));
  }

  const field = (id: Field) => ({
    id: `checkout-${id}`,
    name: id,
    'aria-invalid': errors[id] ? true : undefined,
    'aria-describedby': errors[id] ? `checkout-${id}-error` : undefined,
    // Editing a field clears its error at once; the next submit checks it again (QA 2026-11-14, U17).
    onInput: () => {
      if (errors[id]) setErrors(({ [id]: _cleared, ...rest }) => rest);
    },
  });
  const inputClass =
    'mt-1 min-h-11 w-full rounded-input border border-input-border bg-surface px-3 text-[15px] text-ink aria-[invalid=true]:border-error';
  const errorText = (id: Field) =>
    errors[id] ? (
      <p id={`checkout-${id}-error`} className="mt-1 text-xs font-bold text-error">
        {errors[id]}
      </p>
    ) : null;

  return (
    <div className="grid gap-6 nav:grid-cols-[1fr_360px] nav:items-start">
      <form
        // Remount once the session is known (after hydration), so the defaults below apply.
        key={customer?.id ?? 'guest'}
        noValidate
        onSubmit={onSubmit}
        // Kept while they type (and when a field is left: a picked area fills the street and the PIN by itself), so a
        // sign-in in the middle loses nothing.
        onInput={keepTyped}
        onBlur={keepTyped}
        // Demo: warm the order-book chunk as soon as the customer starts filling the form, so Place order is instant.
        onFocusCapture={REAL_DATA ? undefined : () => void loadDemoStore()}
        className="rounded-card border border-line-card bg-surface p-6 shadow-card"
      >
        <h2 className="font-heading text-lg font-extrabold text-ink">{t('step')}</h2>
        {Object.keys(errors).length > 0 ? (
          <p role="alert" className="mt-3 rounded-lg bg-warning-bg px-3 py-2 text-sm font-bold text-warning">
            {t('errorSummary')}
          </p>
        ) : null}
        <div className="mt-4 grid gap-4 min-[600px]:grid-cols-2">
          {FIREBASE_AUTH && customer ? (
            <Suspense fallback={null}>
              <SavedAddressPicker
                keepTyped={draft !== null}
                onPick={(address) => {
                  setPicked(address);
                  // Their choice now: what was typed before no longer fills the fields.
                  setKept({ owner, draft: null });
                  typing.current = false;
                  clearCheckoutDraft();
                  setTypedPin(address ? address.pincode : null);
                }}
              />
            </Suspense>
          ) : null}
          <div>
            <label htmlFor="checkout-name" className="text-sm font-bold text-ink">
              {t('name')}
            </label>
            <input
              {...field('name')}
              key={`name-${pickKey}`}
              defaultValue={prefill.name}
              // What the customer typed or saved: not checked for translation (hard rule 10).
              data-user-content
              autoComplete="name"
              maxLength={80}
              className={inputClass}
            />
            {errorText('name')}
          </div>
          <div>
            <label htmlFor="checkout-phone" className="text-sm font-bold text-ink">
              {t('phone')}
            </label>
            <input
              {...field('phone')}
              key={`phone-${pickKey}`}
              defaultValue={prefill.phone}
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={14}
              className={inputClass}
            />
            <p className="mt-1 text-xs text-muted">{t('phoneHint')}</p>
            {errorText('phone')}
          </div>
          <fieldset className="min-[600px]:col-span-2">
            <legend className="mb-2 text-sm font-bold text-ink">{t('address')}</legend>
            <Suspense fallback={<div aria-hidden="true" className="min-h-[16rem]" />}>
              <AddressFields
                // A picked saved address refills every part.
                key={`address-${pickKey}`}
                idPrefix="checkout"
                initial={prefill}
                errors={{
                  house: errors.house,
                  street: errors.street,
                  landmark: errors.landmark,
                  pincode: errors.pincode,
                }}
                onEdit={(k) => {
                  if (errors[k]) setErrors(({ [k]: _cleared, ...rest }) => rest);
                }}
                onPincodeChange={setTypedPin}

                pinHint={<p className="mt-1 text-xs text-muted">{t('pincodeHint')}</p>}
              />
            </Suspense>
          </fieldset>
          <fieldset>
            <legend className="text-sm font-bold text-ink">{t('payment')}</legend>
            <label
              className={`mt-2 flex min-h-11 items-center gap-2 rounded-input border px-3 text-sm ${codAvailable ? 'border-input-border text-ink' : 'border-line text-muted'}`}
            >
              <input
                type="radio"
                name="payment"
                value="cod"
                checked={method === 'cod'}
                disabled={!codAvailable}
                aria-describedby={shownReason ? 'checkout-cod-reason' : undefined}
                onChange={() => {
                  setMethod('cod');
                }}
                className="size-6 accent-[var(--color-accent-button)]"
              />
              {t('cod')}
            </label>
            {shownReason ? (
              // Why cash on delivery is not offered, and the one next step (spec 03 § Cash-on-delivery eligibility).
              <div className="mt-2 rounded-input bg-surface-alt px-3 py-2">
                <p id="checkout-cod-reason" className="text-sm text-ink">
                  {shownReason === 'over_cap'
                    ? t('codNot_over_cap', { amount: formatPrice(pricing.quote?.cod.capPaise ?? 0) })
                    : shownReason === 'below_min_order'
                      ? t('codNot_below_min_order', {
                          amount: formatPrice(
                            realData ? (pricing.quote?.cod.minOrderPaise ?? 0) : demoCod.minOrderPaise,
                          ),
                        })
                      : shownReason === 'below_min_items'
                        ? t('codNot_below_min_items', {
                            count: realData ? (pricing.quote?.cod.minItems ?? 1) : demoCod.minItems,
                          })
                        : t(`codNot_${shownReason}`)}
                </p>
                {codState?.askAgainAt ? (
                  <p className="mt-1 text-sm text-muted">
                    {t('codAskAgain', {
                      date: new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', {
                        dateStyle: 'medium',
                        timeZone: 'Asia/Kolkata',
                      }).format(new Date(codState.askAgainAt)),
                    })}
                  </p>
                ) : null}
                {codAction === 'request' && !codPanel ? (
                  <button
                    type="button"
                    data-disclosure-trigger="cod-request"
                    onClick={() => {
                      setCodPanel(true);
                    }}
                    className="press mt-2 min-h-11 rounded-button border border-input-border bg-surface px-5 text-sm font-bold text-ink hover:bg-pill"
                  >
                    {t('codAction_request')}
                  </button>
                ) : null}
                {codAction === 'sign_in' ? (
                  <Link
                    href={`${prefix}/login?next=${encodeURIComponent(`${prefix}/checkout`)}`}
                    className="mt-2 inline-flex min-h-11 items-center text-sm font-bold text-accent-soft-text underline underline-offset-2"
                  >
                    {t('codAction_sign_in')}
                  </Link>
                ) : null}
                {codAction === 'ustaad_verify' || codAction === 'ustaad_join' ? (
                  <Link
                    href={`${prefix}${codAction === 'ustaad_verify' ? '/ustaad/me' : '/ustaad/join'}`}
                    className="mt-2 inline-flex min-h-11 items-center text-sm font-bold text-accent-soft-text underline underline-offset-2"
                  >
                    {t(codAction === 'ustaad_verify' ? 'codAction_ustaad_verify' : 'codAction_ustaad_join')}
                  </Link>
                ) : null}
              </div>
            ) : null}
            <label
              className={`mt-2 flex min-h-11 items-center gap-2 rounded-input border px-3 text-sm ${onlineAvailable ? 'border-input-border text-ink' : 'border-line text-muted'}`}
            >
              <input
                type="radio"
                name="payment"
                value="online"
                checked={method === 'online'}
                disabled={!onlineAvailable}
                onChange={() => {
                  setMethod('online');
                }}
                className="size-6 accent-[var(--color-accent-button)]"
              />
              {onlineAvailable ? t('onlineRazorpay') : t('online')}
            </label>
            {method === 'online' ? <p className="mt-2 text-xs text-muted">{t('onlineNote')}</p> : null}
          </fieldset>
          {/* The request panel sits after the payment choice, not inside its radio group (a11y review 2026-11-26). */}
          {codPanel ? (
            <Suspense fallback={<div className="skeleton mt-3 h-40 rounded-card" aria-hidden="true" />}>
              <CodRequestPanel
                surface="checkout"
                pincode={quotePin}
                accountId={session?.role === 'customer' ? session.id : null}
                onClose={() => {
                  setCodPanel(false);
                }}
                onSent={() => {
                  setCodRequested(true);
                }}
              />
            </Suspense>
          ) : null}
        </div>
        <div className="mt-5 rounded-tile border border-line-card bg-surface-alt p-4">
          <label className="flex items-start gap-3 text-sm text-ink">
            <input
              id="checkout-business"
              type="checkbox"
              checked={isBusiness}
              onChange={(e) => {
                setIsBusiness(e.target.checked);
                if (!e.target.checked) setErrors(({ gstin: _g, businessName: _b, ...rest }) => rest);
              }}
              className="mt-0.5 size-6 shrink-0 accent-[var(--color-accent-button)]"
            />
            <span>
              <span className="font-bold">{t('businessToggle')}</span>
              <span className="block text-xs text-muted">{t('businessHint')}</span>
            </span>
          </label>
          {isBusiness ? (
            <Suspense fallback={<div className="mt-4 h-[5.5rem]" aria-hidden="true" />}>
              <CheckoutBusinessFields
                gstinInput={gstinInput}
                onGstinChange={(e) => {
                  setGstinInput(e.target.value);
                  // A corrected GSTIN must not keep its old error next to the state note (final review).
                  if (errors.gstin) setErrors(({ gstin: _g, ...rest }) => rest);
                }}
                trade={trade}
                typedName={restoredBusiness ? draft.businessName : undefined}
                field={field}
                errorText={errorText}
                inputClass={inputClass}
              />
            </Suspense>
          ) : null}
        </div>
        {realData && FIREBASE_AUTH && priced.length > 0 ? (
          <div className="mt-5">
            <Suspense fallback={null}>
              <CheckoutCoupon
                pincode={quotePin}
                lines={priced.map(({ product, qty }) => ({ sku: product.sku, qty }))}
                applied={coupon}
                recheck={recheck}
                onApply={(c) => {
                  setCoupon(c);
                  // Coins were worked out on the products before the coupon: ask again on the new amount.
                  setUseCoinsOn(false);
                }}
              />
            </Suspense>
          </div>
        ) : null}
        {showCoins ? (
          <Suspense fallback={<div className="skeleton mt-5 h-[4.5rem] rounded-tile" aria-hidden="true" />}>
            <CheckoutCoinsChoice
              redemption={redemption}
              balance={balance}
              useCoinsOn={useCoinsOn}
              onToggle={setUseCoinsOn}
            />
          </Suspense>
        ) : null}
        <p className="mt-5 rounded-lg bg-warning-bg px-3 py-2 text-sm leading-6 text-warning">
          <span className="font-bold">{t('policyTitle')}</span> {t('policyNote')}{' '}
          <Link
            href={`${prefix}/policies/returns`}
            className="inline-block min-h-6 font-bold underline underline-offset-2"
          >
            {t('policyLink')}
          </Link>
        </p>
        <label className="mt-5 flex items-start gap-3 text-sm text-ink">
          <input
            {...field('consent')}
            type="checkbox"
            className="mt-1 size-6 shrink-0 accent-[var(--color-accent-button)]"
          />
          <span>{t('consent')}</span>
        </label>
        {errorText('consent')}
        <p className="mt-4 rounded-lg bg-surface-alt px-3 py-2 text-xs text-muted">{t('flowNote')}</p>
        {onlineNote ? (
          <p
            ref={onlineNoteEl}
            role="alert"
            className="mt-4 rounded-lg bg-warning-bg px-3 py-2 text-sm font-bold text-warning"
          >
            {onlineNote.text}{' '}
            {onlineNote.link === 'sign_in' ? (
              <Link
                href={`${prefix}/login?next=${encodeURIComponent(`${prefix}/checkout`)}`}
                className="underline underline-offset-2"
              >
                {t('onlineSignInLink')}
              </Link>
            ) : null}
            {onlineNote.link === 'verify_email' ? (
              <Link href={`${prefix}/account`} className="underline underline-offset-2">
                {t('onlineVerifyLink')}
              </Link>
            ) : null}
          </p>
        ) : null}
        {(blockedNote ?? knownBlock) ? (
          <p role="alert" className="mt-4 rounded-lg bg-warning-bg px-3 py-2 text-sm font-bold text-warning">
            {blockedNote ?? knownBlock}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={submitting || checkingPrices || knownBlock !== null}
          aria-busy={submitting || checkingPrices}
          className="press mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover disabled:opacity-70 min-[600px]:w-auto"
        >
          {submitting
            ? t(method === 'online' ? 'paying' : 'placing')
            : checkingPrices
              ? t('checking')
              : method === 'online'
                ? t('payNow')
                : `${t('place')} · ${formatPrice(payablePaise)}`}
        </button>
      </form>

      {summary}
    </div>
  );
}
