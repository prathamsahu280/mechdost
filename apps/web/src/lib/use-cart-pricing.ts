'use client';

import { useEffect, useMemo, useState } from 'react';
import type { CheckoutQuote } from '@mechdost/shared/checkout-api';
import type { CategoryKey } from '@/demo/catalogue';
import type { priceCart } from '@/demo/cart-pricing';
import type { CartLine } from '@/demo/cart-store';
import { DATA_MODE } from './data-mode';

/** What the cart and checkout render: the same shape whether prices come from the demo or the API. */
export interface PricedLine {
  product: {
    slug: string;
    sku: string;
    name: string;
    brand: string;
    /** Picks the placeholder icon; null when the source does not say (the API quote has no category: generic part). */
    category: CategoryKey | null;
    pricePaise: number;
    /** Cover photo (`path` = photo id for the shop loader); null = the placeholder (demo catalogue, no photo). */
    photo: { path: string; width: number; height: number } | null;
  };
  /** The size when the product is sold in several, else null (shown under the name). */
  sizeLabel: string | null;
  qty: number;
  linePaise: number;
  /** Mechanic price lines (founder 2026-12-08, spec 07): the regular price per unit; absent or null otherwise. */
  listPricePaise?: number | null;
}

/**
 * A cart line the quote could not price (live bug 2026-12-09: the cart page showed "empty" while the badge counted 13).
 * It stays on the page with what is wrong: `insufficient_stock` (only `available` can be delivered) or `unavailable`.
 */
export interface IssueLine {
  sku: string;
  slug: string;
  name: string;
  qty: number;
  issue: 'unavailable' | 'insufficient_stock';
  available: number;
  photo: PricedLine['product']['photo'];
}

export interface CartPricing {
  priced: PricedLine[];
  /** Real data mode: lines that cannot be bought as they are; always empty in the demo. */
  issues: IssueLine[];
  subtotalPaise: number;
  deliveryPaise: number;
  /** Cash-on-delivery total (includes `codFeePaise`); the total for an online payment is `onlineTotalPaise`. */
  totalPaise: number;
  /** The admin-set fee added to a cash-on-delivery order (0 in the demo and when none is set). */
  codFeePaise: number;
  onlineTotalPaise: number;
  /** Real data mode: the API quote behind the numbers (COD eligibility, groups, line issues). */
  quote: CheckoutQuote | null;
  /**
   * "Your savings" estimate vs the maker's printed MRP (decision 2026-11-26): computed by the server in real data mode
   * (0 when the admin switched it off), from the demo catalogue's MRP in the demo. Final only after delivery.
   */
  savings: { totalPaise: number; excludedLines: number; mrpPaise: number; deliveryPaise: number };
  /** Real data mode: waiting for the first quote, or the API could not price the cart (error code). */
  status: 'ready' | 'loading' | 'error';
  error: string | null;
}

/** Default PIN for pricing before the customer types theirs (Raipur centre). */
export const DEFAULT_PIN = '492001';

/**
 * Prices the cart. Demo data mode: the demo catalogue (synchronous). Real data mode (`NEXT_PUBLIC_DATA_MODE=api`):
 * `POST /v1/checkout/quote` for the cart's SKUs at `pincode` — the server's prices, delivery and GST are the only
 * numbers shown (spec 03), re-quoted when the cart or the PIN changes. Lines saved without a SKU (from the demo)
 * cannot be priced by the API and are left out.
 */
type DemoPricer = typeof priceCart;
/** The demo catalogue and its pricing load on first use, outside the page's first-load JS (budget, spec 16). */
let demoPricer: DemoPricer | null = null;
const loadDemoPricer = () =>
  import('@/demo/cart-pricing').then((m) => {
    demoPricer = m.priceCart;
    return m.priceCart;
  });

const demoPricing = (price: DemoPricer, lines: readonly CartLine[]): CartPricing => {
  const demo = price(lines);
  return {
    issues: [],
    priced: demo.priced.map(({ product, qty, linePaise, unitPaise, sku, sizeLabel }) => ({
      sizeLabel,
      product: {
        slug: product.slug,
        sku,
        name: product.name,
        brand: product.brand,
        category: product.category,
        pricePaise: unitPaise,
        // The demo catalogue has no photos: the category placeholder.
        photo: null,
      },
      qty,
      linePaise,
    })),
    subtotalPaise: demo.subtotalPaise,
    deliveryPaise: demo.deliveryPaise,
    totalPaise: demo.totalPaise,
    codFeePaise: 0,
    onlineTotalPaise: demo.totalPaise,
    savings: {
      totalPaise: demo.savingsPaise,
      excludedLines: 0,
      mrpPaise: demo.savingsPaise,
      deliveryPaise: 0,
    },
    quote: null,
    status: 'ready' as const,
    error: null,
  };
};

/**
 * Demo pricing waits for the catalogue chunk: until it arrives a cart with lines reads `loading` (the views hold a
 * skeleton, never "empty"); a cart with no lines needs no catalogue and is `ready` at once.
 */
function useDemoCartPricing(lines: readonly CartLine[]): CartPricing {
  // Wrapped: a bare function would be run by `useState` as its initialiser.
  const [loaded, setLoaded] = useState<{ price: DemoPricer } | null>(
    demoPricer ? { price: demoPricer } : null,
  );
  const price = loaded?.price ?? null;
  useEffect(() => {
    if (!price)
      void loadDemoPricer().then((p) => {
        setLoaded({ price: p });
      });
  }, [price]);
  return useMemo(() => {
    if (price) return demoPricing(price, lines);
    return {
      issues: [],
      priced: [],
      subtotalPaise: 0,
      deliveryPaise: 0,
      totalPaise: 0,
      codFeePaise: 0,
      onlineTotalPaise: 0,
      savings: { totalPaise: 0, excludedLines: 0, mrpPaise: 0, deliveryPaise: 0 },
      quote: null,
      status: lines.length === 0 ? ('ready' as const) : ('loading' as const),
      error: null,
    };
  }, [price, lines]);
}

function useApiCartPricing(
  lines: readonly CartLine[],
  pincode: string,
  locale: string,
  personal = false,
  recheck = 0,
): CartPricing {
  const [state, setState] = useState<{
    key: string;
    quote: CheckoutQuote | null;
    error: string | null;
    /** The last successful quote, still shown while a new one loads or after it fails (a mistyped PIN). */
    lastGood: CheckoutQuote | null;
  }>({ key: '', quote: null, error: null, lastGood: null });
  const apiLines = useMemo(
    () => lines.flatMap((l) => (l.sku ? [{ sku: l.sku, qty: l.qty, slug: l.slug }] : [])),
    [lines],
  );
  const key = `${personal ? 'me' : 'guest'}|${pincode}|${locale}|${apiLines.map((l) => `${l.sku}:${String(l.qty)}`).join(',')}|${String(recheck)}`;

  useEffect(() => {
    if (apiLines.length === 0 || !/^\d{6}$/.test(pincode)) return;
    let live = true;
    const timer = window.setTimeout(() => {
      void import('./orders-api').then(async ({ quoteCart }) => {
        const res = await quoteCart(
          locale,
          pincode,
          apiLines.map(({ sku, qty }) => ({ sku, qty })),
          personal,
        );
        if (!live) return;
        setState((prev) =>
          res.ok
            ? { key, quote: res.data, error: null, lastGood: res.data }
            : { key, quote: null, error: res.code, lastGood: prev.lastGood },
        );
      });
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [key, apiLines, pincode, locale, personal]);

  const fresh = state.key === key;
  const current = fresh ? state.quote : null;
  // Lines still in the cart keep their last known prices while a new quote loads or after it fails; a removed line
  // never comes back from that old quote, and an empty cart shows nothing from it (founder 2026-12-10: the last
  // removed item stayed on screen until a reload, because an empty cart asks for no new quote).
  const quote = current ?? staleQuoteFor(state.lastGood, apiLines);
  const bySku = new Map(apiLines.map((l) => [l.sku, l.slug]));
  const priced: PricedLine[] = (quote?.lines ?? []).flatMap((l) =>
    l.unitPaise === null || l.totalPaise === null
      ? []
      : [
          {
            product: {
              slug: bySku.get(l.sku) ?? l.sku.toLowerCase(),
              sku: l.sku,
              name: l.name ?? l.sku,
              brand: '',
              category: null,
              pricePaise: l.unitPaise,
              // The quote's cover photo (cart photo bug 2026-12-07); absent from an older API = placeholder.
              photo: l.photo ?? null,
            },
            // The server's name already ends with the size (checkout snapshot rule, 2026-11-24).
            sizeLabel: null,
            qty: l.qty,
            linePaise: l.totalPaise,
            listPricePaise: l.listUnitPaise ?? null,
          },
        ],
  );
  const issues: IssueLine[] = (quote?.lines ?? []).flatMap((l) =>
    l.issue === null
      ? []
      : [
          {
            sku: l.sku,
            slug: bySku.get(l.sku) ?? l.sku.toLowerCase(),
            name: l.name ?? l.sku,
            qty: l.qty,
            issue: l.issue,
            available: l.available ?? 0,
            photo: l.photo ?? null,
          },
        ],
  );
  return {
    priced,
    issues,
    subtotalPaise: quote?.subtotalPaise ?? 0,
    deliveryPaise: quote?.shippingPaise ?? 0,
    totalPaise: quote?.totalPaise ?? 0,
    codFeePaise: quote?.codFeePaise ?? 0,
    onlineTotalPaise: quote?.onlineTotalPaise ?? 0,
    savings: {
      totalPaise: quote?.savingsEstimate?.totalPaise ?? 0,
      excludedLines: quote?.savingsEstimate?.excludedLines ?? 0,
      mrpPaise: quote?.savingsEstimate?.mrpPaise ?? 0,
      deliveryPaise: quote?.savingsEstimate?.deliveryPaise ?? 0,
    },
    // Only a quote for exactly this cart and PIN may be used to place an order.
    quote: current,
    status: apiLines.length === 0 ? 'ready' : fresh && state.error ? 'error' : current ? 'ready' : 'loading',
    error: fresh ? state.error : null,
  };
}

/**
 * Picked once at build time (`NEXT_PUBLIC_DATA_MODE` is inlined), so the demo bundle carries no API pricing code and
 * the API bundle no demo pricing. Same hook order on every render either way.
 */
/**
 * With personal = true a signed-in checkout sends its token, so the quote's cash-on-delivery answer is the person's own.
 * `recheck` counts up when the API refused the shown total: the same cart is priced again.
 */
export const useCartPricing: (
  lines: readonly CartLine[],
  pincode: string,
  locale: string,
  personal?: boolean,
  recheck?: number,
) => CartPricing = DATA_MODE === 'api' ? useApiCartPricing : useDemoCartPricing;

/** The last good quote narrowed to the lines still in the cart; null for an empty cart. */
export function staleQuoteFor(
  lastGood: CheckoutQuote | null,
  lines: readonly { sku: string }[],
): CheckoutQuote | null {
  if (lastGood === null || lines.length === 0) return null;
  const inCart = new Set(lines.map((l) => l.sku));
  return { ...lastGood, lines: lastGood.lines.filter((l) => inCart.has(l.sku)) };
}
