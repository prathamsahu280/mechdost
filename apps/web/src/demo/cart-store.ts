/**
 * The demo store's always-loaded half (JS budget, spec 16, incident 2026-12-03): browser storage primitives (one cache,
 * one listener set, cross-tab sync) and the cart. The header cart pill, the add-to-cart button and the session hooks
 * import this module directly. Orders, routing and service requests stay in `store.ts`, which re-exports everything
 * here: Turbopack keeps every export of a module a page imports, so cold code must live in its own module.
 * Browser only; nothing here is trusted or persisted on a server.
 */
import { useSyncExternalStore } from 'react';

export const MAX_LINES = 20;
export const MAX_QTY = 99;

export interface CartLine {
  slug: string;
  qty: number;
  /** The pack's SKU when the product came from the API (real data mode): the checkout quote prices by SKU. */
  sku?: string;
}

/** One localStorage key per collection, validated on read. */
export const KEYS = {
  cart: 'mechdost-cart',
  orders: 'mechdost-demo-orders',
  requests: 'mechdost-demo-requests',
  applications: 'mechdost-demo-applications',
  reviews: 'mechdost-demo-reviews',
  quotes: 'mechdost-demo-quotes',
  accounts: 'mechdost-demo-accounts',
  session: 'mechdost-demo-session',
  loginFailures: 'mechdost-demo-login-failures',
  resetLinks: 'mechdost-demo-reset-links',
  coins: 'mechdost-demo-coins',
  invites: 'mechdost-demo-invites',
  // Delivery agents (spec 24): one key for the whole demo delivery state (demo/delivery-store.ts).
  delivery: 'mechdost-demo-delivery',
} as const;
export type Key = (typeof KEYS)[keyof typeof KEYS];

const listeners = new Set<() => void>();
const cache = new Map<Key, { raw: string | null; value: unknown }>();
export const EMPTY: readonly never[] = [];

export function read<T>(key: Key, isItem: (v: unknown) => v is T, upgrade?: (v: T) => T): readonly T[] {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    return EMPTY;
  }
  const hit = cache.get(key);
  if (hit?.raw === raw) return hit.value as readonly T[];
  let value: readonly T[] = EMPTY;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) value = upgrade ? parsed.filter(isItem).map(upgrade) : parsed.filter(isItem);
  } catch {
    value = EMPTY;
  }
  cache.set(key, { raw, value });
  return value;
}

/**
 * The cart page is a Server Component and cannot read localStorage, so the product slugs in the cart are mirrored into
 * a first-party cookie (slugs only: no quantities, no person) for its "Add before checkout" suggestions (spec 11).
 * Goes away when the server cart (design 2026-11-15 item 3) replaces this store.
 */
function mirrorCartSlugs(lines: readonly unknown[]) {
  try {
    const slugs = lines
      .flatMap((l) => (isRecord(l) && typeof l.slug === 'string' ? [l.slug] : []))
      .slice(0, 20);
    document.cookie = `mechdost-cart-slugs=${encodeURIComponent(slugs.join(','))};path=/;max-age=2592000;samesite=lax`;
  } catch {
    // Cookies blocked: the cart still works, it just gets no suggestions.
  }
}

/** False when the browser refused to save (storage full or blocked): callers tell the user (review B11). */
export function write(key: Key, value: readonly unknown[]): boolean {
  // Real data only: the cart suggestions that read this cookie exist in api data mode (the demo build drops it).
  if (process.env.NEXT_PUBLIC_DATA_MODE === 'api' && key === KEYS.cart) mirrorCartSlugs(value);
  let saved = true;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    saved = false;
  }
  for (const l of listeners) l();
  return saved;
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key && (Object.values(KEYS) as string[]).includes(e.key)) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
// Saved data can be old or edited by hand: anything that would mis-price or crash a page is dropped (review B11).
const isCartLine = (v: unknown): v is CartLine =>
  isRecord(v) &&
  typeof v.slug === 'string' &&
  typeof v.qty === 'number' &&
  Number.isInteger(v.qty) &&
  v.qty >= 1 &&
  v.qty <= MAX_QTY &&
  (v.sku === undefined || (typeof v.sku === 'string' && /^[A-Z0-9][A-Z0-9-]{0,63}$/.test(v.sku)));

const cartSnapshot = () => read(KEYS.cart, isCartLine);
export const serverSnapshot = () => EMPTY;

export function useCart(): readonly CartLine[] {
  return useSyncExternalStore(subscribe, cartSnapshot, serverSnapshot);
}

export type AddResult = 'added' | 'max_qty' | 'max_lines' | 'save_failed';

/** A cart line's identity: its size (SKU) when it has one, else the product (lines saved before sizes existed). */
export const lineKey = (l: Pick<CartLine, 'slug' | 'sku'>): string => l.sku ?? l.slug;

/**
 * Lines saved by slug only (before sizes, user 2026-11-24) become the product's first size: `firstSkuOf` knows the
 * product's default SKU (the store stays free of the catalogue). Lines it cannot resolve are left as they are.
 */
export function upgradeLegacyLines(
  lines: readonly CartLine[],
  firstSkuOf: (slug: string) => string | undefined,
): CartLine[] {
  return lines.map((l) => {
    if (l.sku) return l;
    const sku = firstSkuOf(l.slug);
    return sku ? { ...l, sku } : l;
  });
}

/**
 * Concept limits: at most 20 different lines and 99 units of each. A line is one size of a product, so two sizes
 * of one product are two lines. `defaultSku` is the product's first size: an old line saved by slug only becomes that size.
 */
export function addToCart(slug: string, qty = 1, sku?: string, defaultSku?: string): AddResult {
  const lines = defaultSku
    ? upgradeLegacyLines(cartSnapshot(), (s) => (s === slug ? defaultSku : undefined))
    : [...cartSnapshot()];
  const key = sku ?? slug;
  const existing = lines.find((l) => lineKey(l) === key);
  if (existing) {
    if (existing.qty >= MAX_QTY) return 'max_qty';
    const next = { ...existing, qty: Math.min(MAX_QTY, existing.qty + qty) };
    return write(
      KEYS.cart,
      lines.map((l) => (l === existing ? next : l)),
    )
      ? 'added'
      : 'save_failed';
  }
  if (lines.length >= MAX_LINES) return 'max_lines';
  return write(KEYS.cart, [
    ...lines,
    { slug, qty: Math.min(MAX_QTY, Math.max(1, qty)), ...(sku ? { sku } : {}) },
  ])
    ? 'added'
    : 'save_failed';
}

export function setQuantity(key: string, qty: number) {
  const clamped = Math.min(MAX_QTY, Math.max(1, Math.trunc(qty)));
  write(
    KEYS.cart,
    cartSnapshot().map((l) => (lineKey(l) === key ? { ...l, qty: clamped } : l)),
  );
}

/** The saved cart read outside React (the server-cart sync in real sign-in mode, `lib/cart-sync.ts`). */
export const cartNow = cartSnapshot;

/** Replace the whole cart (the server's cart after sign-in or on a new device). */
export function replaceCart(lines: readonly CartLine[]): boolean {
  return write(KEYS.cart, lines.slice(0, MAX_LINES));
}

/** Empty the cart (after an order paid online on the API). */
export function clearCart(): boolean {
  return write(KEYS.cart, []);
}

export function removeFromCart(key: string) {
  write(
    KEYS.cart,
    cartSnapshot().filter((l) => lineKey(l) !== key),
  );
}

const noopSubscribe = () => () => undefined;
/** False during server render and hydration, true after: lets pages show a skeleton instead of "not found". */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

/** Storage primitives for sibling demo modules (session.ts). Same cache, listeners and cross-tab sync. */
type SharedKey = (typeof KEYS)['accounts' | 'session' | 'loginFailures' | 'resetLinks' | 'coins'];

export const demoStorage = {
  read: read as <T>(key: SharedKey, isItem: (v: unknown) => v is T) => readonly T[],
  write: write as (key: SharedKey, value: readonly unknown[]) => void,
  subscribe,
  empty: EMPTY,
};
