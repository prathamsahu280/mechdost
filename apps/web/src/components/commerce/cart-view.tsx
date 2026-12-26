'use client';

import { Minus, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { CATEGORY_KEYS, CATEGORY_SLUGS } from '@/demo/categories';
import { useIsSeller } from '@/demo/session-state';
import {
  cartNow,
  removeFromCart,
  replaceCart,
  setQuantity,
  upgradeLegacyLines,
  useCart,
  MAX_QTY,
} from '@/demo/cart-store';
import { DATA_MODE, QUOTES_AVAILABLE } from '@/lib/data-mode';
import { DEFAULT_PIN, useCartPricing } from '@/lib/use-cart-pricing';
import { usePin } from '@/lib/delivery/pin-store';
import type { DeliveryLabels } from '@/lib/delivery/labels';
import { DeliveryCheck } from '../delivery/delivery-check';
import { formatPrice } from '@/lib/format';
import { track } from '@/lib/analytics';
import { cartUnitCount } from '@/lib/cart-count';
import { savingsSplitText } from '@/lib/savings-split';
import { CartLinePhoto } from './cart-line-photo';
import { CartOfferCard, offerMissingPaise, type CartOffer } from './cart-offer-card';
import { KindTile } from '../ui/kind-tile';
import { CATEGORY_KEY_KIND } from '@/lib/picture-frame';
import { productNameFor } from '@/demo/i18n/product-name';

const prefix = (locale: string) => (locale === 'hi' ? '/hi' : '');

/** Cart (spec 03) on the demo store: quantities 1–99, remove, live totals, a delivery-charges hint, one primary action. */
export function CartView({
  savings = null,
  delivery = null,
  offer = null,
}: {
  /** "Your savings" estimate label and note, resolved on the server (admin wording); null = not shown. */
  savings?: { label: string; note: string; split: string } | null;
  /** The delivery check's words (founder 2026-12-21); null = not shown (demo data has no PIN rules). */
  delivery?: DeliveryLabels | null;
  /** The running first order offer (founder 2026-12-25); null = none runs. */
  offer?: CartOffer | null;
} = {}) {
  const t = useTranslations('cart');
  const c = useTranslations('catalogue');
  const q = useTranslations('quote');
  const cat = useTranslations('categories');
  const locale = useLocale();
  const lines = useCart();
  // Real data mode: the API prices the cart at the last PIN the customer checked here or on a product page (kept on this
  // device; only a PIN we deliver to is kept), else at the Raipur-centre PIN; checkout re-prices at the PIN typed there.
  // (Not the saved address: reading the session here would pull the demo account store into /cart, JS budget.)
  const remembered = usePin();
  const pricing = useCartPricing(lines, remembered ?? DEFAULT_PIN, locale);
  const { priced, issues, subtotalPaise, deliveryPaise, totalPaise } = pricing;
  const checkoutT = useTranslations('checkout');
  const seller = useIsSeller();
  const base = prefix(locale);
  const saving = savings ? pricing.savings.totalPaise : 0;
  const savingExcluded = pricing.savings.excludedLines;
  // One view event per estimate shown (band, never the amount; decision 2026-11-26).
  useEffect(() => {
    if (saving <= 0) return;
    // The band table loads only for the event (page JS budget).
    void import('@mechdost/shared/savings-band').then(({ savingsBand }) => {
      track('savings_viewed', {
        surface: 'cart',
        state: 'estimate',
        band: savingsBand(saving),
        excluded: Math.min(savingExcluded, 99),
      });
    });
  }, [saving, savingExcluded]);

  // Demo data: a line saved by slug only (before sizes, user 2026-11-24) becomes the product's first size.
  useEffect(() => {
    if (DATA_MODE === 'api') return undefined;
    // The demo catalogue is a lazy chunk (JS budget, spec 16): only a cart that holds a slug-only line needs it.
    if (!cartNow().some((l) => !l.sku)) return undefined;
    let live = true;
    void import('@/demo/catalogue').then(({ findProduct }) => {
      if (!live) return;
      const now = cartNow();
      const next = upgradeLegacyLines(now, (slug) => findProduct(slug)?.sku);
      if (next.some((l, i) => l.sku !== now[i]?.sku)) replaceCart(next);
    });
    return () => {
      live = false;
    };
  }, [lines]);

  // Demo: the catalogue chunk is still arriving for a cart with lines; hold the place, never flash "empty".
  if (DATA_MODE !== 'api' && pricing.status === 'loading')
    return <div className="skeleton h-80 rounded-card" aria-hidden="true" />;
  if (DATA_MODE === 'api' && priced.length === 0 && lines.length > 0 && pricing.status !== 'ready')
    return (
      // As tall as a cart: with one line here the footer came up into the view and left it again (layout shift 0.1).
      <div className="min-h-[75dvh]">
        <p
          role={pricing.status === 'error' ? 'alert' : 'status'}
          className="rounded-card border border-line-card bg-surface p-6 text-sm font-bold text-ink shadow-card"
        >
          {pricing.status === 'error' ? checkoutT('pricesError') : checkoutT('pricesLoading')}
        </p>
      </div>
    );
  // "Empty" only for a cart with no lines at all: a line the quote could not price is listed with what is wrong (bug 2026-12-09).
  if (priced.length === 0 && issues.length === 0) {
    // Empty state: one primary action (shop) plus category shortcuts as quiet secondary links.
    return (
      <div className="rounded-card border border-line-card bg-surface p-6 text-center shadow-card tab:p-10">
        <KindTile kind="cart" size="xl" appear className="mx-auto" />
        <h2 className="mt-5 font-heading text-2xl font-extrabold text-ink">{t('empty')}</h2>
        <p className="mx-auto mt-2 max-w-md text-[15px] text-muted">{t('emptyBody')}</p>
        {offer && !seller ? (
          <p
            data-cart-offer="empty"
            className="first-offer first-offer-cart mx-auto mt-4 max-w-md text-[15px] leading-relaxed text-ink"
          >
            <span className="offer-chip mr-1.5">{offer.title}</span>
            {offer.empty}
          </p>
        ) : null}
        <Link
          href={`${base}/shop`}
          data-track="cart_empty_shop"
          className="press mt-6 inline-flex min-h-12 items-center rounded-button bg-accent-button px-6 text-sm font-bold text-white hover:bg-accent-button-hover"
        >
          {t('emptyAction')}
        </Link>
        <p className="mt-8 text-sm font-bold text-ink">{t('emptyCategories')}</p>
        <ul className="mt-3 flex flex-wrap justify-center gap-2">
          {CATEGORY_KEYS.map((key) => (
            <li key={key}>
              <Link
                href={`${base}/shop?category=${CATEGORY_SLUGS[key]}`}
                data-track={`cart_empty_${key}`}
                className="group press inline-flex min-h-11 items-center gap-2 rounded-pill border border-line-card bg-surface pr-4 pl-2 text-sm font-bold text-ink hover:bg-pill"
              >
                <KindTile kind={CATEGORY_KEY_KIND[key]} size="xs" />
                {cat(key)}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const showOffer = offer !== null && !seller && priced.length > 0;
  // Only once the products reach the minimum. Who sees the total with it taken off: globals.css `.offer-known`.
  const offerPaise =
    showOffer && offerMissingPaise(offer.minimumPaise, subtotalPaise) === 0
      ? Math.min(offer.amountPaise, subtotalPaise)
      : 0;
  return (
    <div
      className="grid gap-6 nav:grid-cols-[1fr_360px] nav:items-start"
      data-cart-units={cartUnitCount([...priced, ...issues])}
    >
      <div className="flex min-w-0 flex-col gap-3">
        {/* Above the products, never on top of the summary: on a low screen that one scrolls, and the checkout button would leave it. */}
        {showOffer ? <CartOfferCard offer={offer} subtotalPaise={subtotalPaise} locale={locale} /> : null}
        <ul className="space-y-3">
          {issues.map((line) => (
            <li
              key={line.sku}
              data-cart-issue={line.issue}
              className="grid grid-cols-[72px_1fr] gap-4 rounded-card border border-warning-line bg-warning-bg p-4 shadow-card min-[480px]:grid-cols-[96px_1fr]"
            >
              <CartLinePhoto photo={line.photo} kind="part" />
              <div className="min-w-0">
                <Link
                  href={`${base}/shop/${line.slug}`}
                  className="font-heading font-bold text-ink hover:underline"
                >
                  {productNameFor(line.slug, line.name, locale)}
                </Link>
                <p role="status" className="mt-1 text-sm font-bold text-warning">
                  {line.issue === 'insufficient_stock'
                    ? t('onlyAvailable', { n: line.available })
                    : t('noLongerAvailable')}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  {line.issue === 'insufficient_stock' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setQuantity(line.sku, line.available);
                        track('click', { id: 'cart_issue_reduce', path: window.location.pathname });
                      }}
                      className="press inline-flex min-h-11 items-center rounded-button bg-accent-button px-4 text-sm font-bold text-white hover:bg-accent-button-hover"
                    >
                      {t('reduceTo', { n: line.available })}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      removeFromCart(line.sku);
                      track('remove_from_cart', { slug: line.slug });
                    }}
                    className="press inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-bold text-ink hover:text-error"
                  >
                    <Trash2 aria-hidden="true" className="size-4 shrink-0" />
                    {t('remove')}
                  </button>
                </div>
              </div>
            </li>
          ))}
          {priced.map(({ product, qty, linePaise, sizeLabel }) => (
            <li
              key={product.sku}
              className="grid grid-cols-[72px_1fr] gap-x-4 gap-y-3 rounded-card border border-line-card bg-surface p-4 shadow-card min-[480px]:grid-cols-[96px_1fr] min-[560px]:grid-rows-[auto_1fr]"
            >
              <div className="min-[560px]:row-span-2">
                <CartLinePhoto
                  photo={product.photo}
                  kind={product.category ? CATEGORY_KEY_KIND[product.category] : 'part'}
                />
              </div>
              <div className="min-w-0">
                {product.brand ? (
                  <p className="text-[11px] font-bold text-muted uppercase">{product.brand}</p>
                ) : null}
                <Link
                  href={`${base}/shop/${product.slug}`}
                  className="font-heading font-bold text-ink hover:underline"
                >
                  {productNameFor(product.slug, product.name, locale)}
                </Link>
                {sizeLabel ? (
                  <p className="text-sm font-bold text-ink" data-slot="cart-size">
                    <span className="sr-only">{t('size')}: </span>
                    {sizeLabel}
                  </p>
                ) : null}
                <p className="text-xs text-muted">{t('each', { price: formatPrice(product.pricePaise) })}</p>
              </div>
              {/* One shape at any price (a price with paise used to move Remove, and the row grew). Under 560 px the
                  controls take the card's width: stepper and price on one line, Remove under the stepper. Not at the right
                  edge: the help button floats there and covered it on a 320 px phone. */}
              <div className="col-span-2 flex flex-wrap items-center gap-3 min-[560px]:col-span-1 min-[560px]:col-start-2 min-[560px]:self-start">
                <div
                  className="inline-flex items-center rounded-button border border-input-border"
                  role="group"
                  aria-label={c('quantity')}
                >
                  <button
                    type="button"
                    aria-label={c('decrease')}
                    disabled={qty <= 1}
                    onClick={() => {
                      setQuantity(product.sku, qty - 1);
                    }}
                    className="press inline-flex size-10 items-center justify-center text-ink disabled:opacity-40"
                  >
                    <Minus aria-hidden="true" className="size-4 shrink-0" />
                  </button>
                  <span className="min-w-8 text-center text-sm font-bold tabular-nums" aria-live="polite">
                    {qty}
                  </span>
                  <button
                    type="button"
                    aria-label={c('increase')}
                    disabled={qty >= MAX_QTY}
                    onClick={() => {
                      setQuantity(product.sku, qty + 1);
                    }}
                    className="press inline-flex size-10 items-center justify-center text-ink disabled:opacity-40"
                  >
                    <Plus aria-hidden="true" className="size-4 shrink-0" />
                  </button>
                </div>
                <span
                  data-slot="cart-line-price"
                  className="ml-auto font-heading text-lg font-extrabold whitespace-nowrap text-ink"
                >
                  {formatPrice(linePaise)}
                </span>
                <div className="-ml-2 flex w-full min-[560px]:ml-0 min-[560px]:w-auto">
                  <button
                    type="button"
                    onClick={() => {
                      removeFromCart(product.sku);
                      track('remove_from_cart', { slug: product.slug });
                    }}
                    className="press inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-xs font-bold text-muted hover:text-error"
                  >
                    <Trash2 aria-hidden="true" className="size-4 shrink-0" />
                    {t('remove')}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <aside
        aria-labelledby="summary"
        className="rounded-card border border-line-card bg-surface p-6 shadow-card sticky-aside"
      >
        <h2 id="summary" className="font-heading text-lg font-extrabold text-ink">
          {t('summary')}
        </h2>
        {delivery && !seller ? (
          <div className="mt-3 border-b border-line pb-3">
            <DeliveryCheck
              surface="cart"
              labels={delivery}
              locale={locale}
              lines={lines.flatMap((l) => (l.sku ? [{ sku: l.sku, qty: l.qty }] : []))}
            />
          </div>
        ) : null}
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted">{t('subtotal')}</dt>
            <dd className="font-bold text-ink">{formatPrice(subtotalPaise)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">{t('delivery')}</dt>
            <dd className="font-bold text-ink">
              {deliveryPaise === 0 ? t('free') : formatPrice(deliveryPaise)}
            </dd>
          </div>
          {offer && offerPaise > 0 ? (
            <div data-cart-offer-line className="first-offer first-offer-cart flex justify-between gap-3">
              <dt>
                <span className="offer-chip">{offer.title}</span>
              </dt>
              <dd className="offer-both justify-items-end text-right font-bold text-success">
                <span className="offer-unknown">{offer.lineLater}</span>
                <span className="offer-known">−{formatPrice(offerPaise)}</span>
              </dd>
            </div>
          ) : null}
          <div className="flex justify-between border-t border-line pt-3 text-base">
            <dt className="font-bold text-ink">{t('total')}</dt>
            <dd className="font-heading text-xl font-extrabold text-ink">
              {offerPaise > 0 ? (
                <span className="offer-both justify-items-end">
                  <span className="offer-unknown">{formatPrice(totalPaise)}</span>
                  <span className="offer-known">{formatPrice(totalPaise - offerPaise)}</span>
                </span>
              ) : (
                formatPrice(totalPaise)
              )}
            </dd>
          </div>
          {savings && saving > 0 ? (
            <div className="flex justify-between gap-3 rounded-tile bg-success-bg px-3 py-2">
              <dt className="text-ink">{savings.label}</dt>
              <dd className="font-bold text-success tabular-nums">{formatPrice(saving)}</dd>
            </div>
          ) : null}
        </dl>
        {savings && saving > 0 ? (
          <p className="mt-1.5 text-xs text-muted">
            {[savingsSplitText(savings.split, pricing.savings, formatPrice), savings.note]
              .filter(Boolean)
              .join(' ')}
          </p>
        ) : null}
        {deliveryPaise > 0 ? <p className="mt-3 text-xs text-muted">{t('freeDeliveryHint')}</p> : null}
        {seller ? (
          // Shop accounts never buy (user 2026-11-22): the note instead of checkout; "Continue shopping" stays below.
          <p
            role="note"
            className="mt-5 rounded-card border border-warning-line bg-warning-bg p-4 text-sm font-bold text-warning"
          >
            {t('sellerCannotOrder')}
          </p>
        ) : issues.length > 0 ? (
          // Checkout waits until every line can be delivered (the order would be refused anyway).
          <>
            <button
              type="button"
              aria-disabled="true"
              aria-describedby="cart-fix-note"
              className="mt-5 inline-flex min-h-12 w-full cursor-not-allowed items-center justify-center rounded-button bg-accent-button px-5 text-sm font-bold text-white opacity-50"
            >
              {t('checkout')}
            </button>
            <p id="cart-fix-note" className="mt-2 text-xs font-bold text-warning">
              {t('fixToCheckout')}
            </p>
          </>
        ) : (
          <Link
            href={`${base}/checkout`}
            onClick={() => {
              track('begin_checkout', { items: priced.length, valuePaise: totalPaise });
            }}
            className="press mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-button bg-accent-button px-5 text-sm font-bold text-white hover:bg-accent-button-hover"
          >
            {t('checkout')}
          </Link>
        )}
        <Link
          href={`${base}/shop`}
          className="mt-3 inline-flex min-h-11 w-full items-center justify-center text-sm font-bold text-ink underline-offset-4 hover:underline"
        >
          {t('continue')}
        </Link>
        {QUOTES_AVAILABLE && !seller ? (
          <Link
            href={`${base}/quotes/new?from=cart`}
            data-track="cart_bulk_quote"
            className="mt-1 inline-flex min-h-11 w-full items-center justify-center rounded-button border border-dashed border-input-border px-4 text-center text-sm font-bold text-accent-soft-text hover:bg-pill"
          >
            {q('cartBulk')}
          </Link>
        ) : null}
      </aside>
    </div>
  );
}
