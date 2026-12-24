import type { StorageLike } from './recently-viewed-store';

/**
 * "Back keeps your place" (shopping personalisation phase 2): the scroll position of a product list (shop, category,
 * search; the "Show more" pages are already in the address as `?pages=N`), kept per list address in session storage
 * and given back once, on a Back/Forward visit. Pure helpers; `list-place-runtime.ts` wires them to the page.
 */
const PREFIX = 'mechdost-list-place:';

/** What `/shop` reads from its address: the filters and the page (`catalogue/shop-state.ts`, `app/[locale]/shop/page.tsx`). */
const LIST_PARAMS = ['q', 'category', 'segment', 'brand', 'min', 'max', 'stock', 'sort', 'pages'];

/**
 * One key per list: its path and its own parameters. Nothing else of the address, so what a link added (tags, ad click ids)
 * never reaches the device: storage must not say where a visitor came from.
 */
export function listPlaceKey(url: string): string {
  const u = new URL(url, 'https://x.invalid');
  const own = new URLSearchParams();
  for (const name of LIST_PARAMS) for (const v of u.searchParams.getAll(name)) own.append(name, v);
  const query = own.toString();
  return `${PREFIX}${u.pathname}${query && `?${query}`}`;
}

export function saveListPlace(storage: StorageLike | null, url: string, scrollY: number): void {
  try {
    storage?.setItem(listPlaceKey(url), String(Math.max(0, Math.round(scrollY))));
  } catch {
    /* blocked storage: Back starts at the top, as before */
  }
}

/** The saved position for this list, once (it is removed when read); null when none. */
export function readListPlace(storage: StorageLike | null, url: string): number | null {
  try {
    const key = listPlaceKey(url);
    const raw = storage?.getItem(key) ?? null;
    if (raw === null) return null;
    storage?.removeItem(key);
    const y = Number(raw);
    return Number.isFinite(y) && y >= 0 ? y : null;
  } catch {
    return null;
  }
}
