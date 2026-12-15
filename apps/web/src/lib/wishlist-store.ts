import { useSyncExternalStore } from 'react';
import {
  WishlistChangeDto,
  WishlistDto,
  WishlistUnchangedDto,
  type Wishlist,
} from '@mechdost/shared/wishlist-api';
import { authed } from './orders-api';

/**
 * The signed-in customer's wishlist (design 2026-11-15 item 5): the slugs, shared by every heart and by the account
 * list through `useSyncExternalStore`. A press updates the screen at once and is sent to the API (adding twice or
 * removing a missing product is fine, so two devices cannot error each other); if the API refuses, the screen goes back
 * and the caller gets the error code (`WISHLIST_FULL`, `AUTH_REQUIRED`, ...). The API is the only copy of the list;
 * nothing is kept in the browser's storage. `refreshWishlist` re-reads it (with `since=<version>`, so "unchanged" is a
 * tiny answer) when the poll, a tab coming back or the future live listener asks. Loaded only by the lazy wishlist
 * screens and the storefront sync, real sign-in mode only.
 */
interface State {
  /** The first load has finished (a failed load counts: hearts then show "not saved" rather than spin forever). */
  ready: boolean;
  slugs: ReadonlySet<string>;
  /** The list's version the slugs belong to; -1 when unknown (the next read fetches the list). */
  version: number;
}

const EMPTY: State = { ready: false, slugs: new Set(), version: -1 };
let state: State = EMPTY;
let loading: Promise<void> | null = null;
/** Whose list `state` is (shared devices, security review 2026-11-15), and a counter that makes late answers stale. */
let stateUid: string | null = null;
let generation = 0;
const listeners = new Set<() => void>();

function set(next: State): void {
  state = next;
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const useWishlistState = (): State =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => EMPTY,
  );

/**
 * Sign-out, or a different account: forget the list and make every answer still on its way stale, so one customer's
 * hearts never show for the next one on the same device.
 */
export function resetWishlist(): void {
  generation += 1;
  loading = null;
  stateUid = null;
  lastPress.clear();
  inFlight.clear();
  set(EMPTY);
}

/** Is this product on the list right now (read at press time, so two quick presses on one render see each other). */
export const isWishlisted = (slug: string): boolean => state.slugs.has(slug);

/**
 * Changes with every reset (sign-out, session ended, another account). The wishlist page notes it when something is
 * removed and drops its Undo if it moved: an Undo is never sent for a different account.
 */
export const wishlistGeneration = (): number => generation;

/** For tests: the cached state. */
export const __stateForTest = (): State => state;

const query = (locale: string) => `locale=${locale === 'hi' ? 'hi' : 'en'}`;
const slugsOf = (list: Wishlist) => new Set(list.items.map((i) => i.slug));

async function uidNow(locale: string): Promise<string | null> {
  try {
    const { currentUid } = await import('./auth/firebase-client');
    return await currentUid(locale);
  } catch {
    return null;
  }
}

/**
 * The one place the list's owner is set (every read and every write goes through it): a different account than the one
 * the cached list belongs to empties the store first, so one person's hearts and queued presses never reach the next.
 */
function adopt(uid: string): void {
  if (stateUid !== null && stateUid !== uid) resetWishlist();
  stateUid = uid;
}

/** Read the list once per page load and account (later calls wait for the same request). */
export async function ensureWishlist(locale: string): Promise<void> {
  const uid = await uidNow(locale);
  if (!uid) {
    if (stateUid !== null) resetWishlist();
    return;
  }
  adopt(uid);
  if (loading) return loading;
  const gen = generation;
  loading = authed(locale, `/me/wishlist?${query(locale)}`, WishlistDto, { expectUid: uid }).then((res) => {
    if (gen !== generation) return;
    set(
      res.ok
        ? { ready: true, slugs: slugsOf(res.data), version: res.data.version }
        : { ready: true, slugs: new Set(), version: -1 },
    );
  });
  return loading;
}

/**
 * Re-read the list from the server: the poll, a tab coming back, opening the cart, and later the live listener all call
 * this. Resolves to false when the read failed (the poller backs off). Nothing is rewritten when the list is unchanged.
 */
export async function refreshWishlist(locale: string): Promise<boolean> {
  const uid = await uidNow(locale);
  if (!uid) {
    if (stateUid !== null) resetWishlist();
    return true;
  }
  if (stateUid !== uid || !state.ready) {
    await ensureWishlist(locale);
    return state.ready && state.version >= 0;
  }
  const gen = generation;
  const res = await authed(
    locale,
    `/me/wishlist?${query(locale)}&since=${String(state.version)}`,
    WishlistDto.or(WishlistUnchangedDto),
  );
  if (!res.ok) return false;
  if (gen !== generation || 'unchanged' in res.data) return true;
  set({ ready: true, slugs: slugsOf(res.data), version: res.data.version });
  return true;
}

/** Load the full list for the account screen (also refreshes the shared slugs). */
export async function fetchWishlist(
  locale: string,
): Promise<{ ok: true; data: Wishlist } | { ok: false; code: string }> {
  const uid = await uidNow(locale);
  if (!uid) {
    if (stateUid !== null) resetWishlist();
    return { ok: false, code: 'STALE_SESSION' };
  }
  adopt(uid);
  const gen = generation;
  const res = await authed(locale, `/me/wishlist?${query(locale)}`, WishlistDto, { expectUid: uid });
  if (!res.ok) return { ok: false, code: res.code };
  if (gen !== generation) return { ok: false, code: 'STALE_SESSION' };
  set({ ready: true, slugs: slugsOf(res.data), version: res.data.version });
  return { ok: true, data: res.data };
}

/** The answer of a press that belongs to an account that is no longer signed in here: callers say nothing. */
export const STALE_SESSION = 'STALE_SESSION';

/** The last press on each product, and the request still in flight for it (presses on one product go in order). */
const lastPress = new Map<string, number>();
const inFlight = new Map<string, Promise<unknown>>();
let pressCount = 0;
const STALE = Symbol('stale-session');
const NO_ACCOUNT = Symbol('no-account');
/**
 * The only function that sends a wishlist write (press, removal, Undo). It names the account the press belonged to
 * (`expectUid`): `authed` compares it with the account inside the very token it sends, so a write can never go out as
 * somebody else, however long it waited in the queue.
 */
const sendChange = (locale: string, slug: string, on: boolean, owner: string, addedAt?: string) =>
  authed(
    locale,
    `/me/wishlist/${encodeURIComponent(slug)}${on && addedAt ? `?addedAt=${encodeURIComponent(addedAt)}` : ''}`,
    WishlistChangeDto,
    { method: on ? 'PUT' : 'DELETE', expectUid: owner },
  );

/**
 * Put a product on the list or take it off. The list changes at once; the request follows the product's earlier
 * request (a slow add can never land after a later remove). Resolves to null on success, or the API's error code. A
 * refused press puts back only itself: not a later press on the same product, not another product. `addedAt` is for
 * Undo on the wishlist page (an add only): the product returns with the date it was saved, so it keeps its place.
 */
export async function setWishlisted(
  locale: string,
  slug: string,
  on: boolean,
  addedAt?: string,
): Promise<string | null> {
  const gen = generation;
  pressCount += 1;
  const mine = pressCount;
  lastPress.set(slug, mine);
  const next = new Set(state.slugs);
  if (on) next.add(slug);
  else next.delete(slug);
  set({ ready: true, slugs: next, version: state.version });
  // Whose press this is, found now and not when the queue gets to it: the account that owns the list, or a look-up
  // started here. If nobody can be named, the press is refused (fails closed) and the heart goes back with a notice.
  const ownerNow = stateUid !== null ? Promise.resolve(stateUid) : uidNow(locale);
  const earlier = inFlight.get(slug) ?? Promise.resolve();
  const run: Promise<Awaited<ReturnType<typeof sendChange>> | typeof STALE | typeof NO_ACCOUNT> =
    earlier.then(async () => {
      if (gen !== generation) return STALE;
      const owner = await ownerNow;
      if (owner === null) return NO_ACCOUNT;
      if (gen !== generation) return STALE;
      if (stateUid === null) adopt(owner);
      else if (stateUid !== owner) return STALE;
      return sendChange(locale, slug, on, owner, addedAt);
    });
  inFlight.set(
    slug,
    run.catch(() => undefined),
  );
  const res = await run;
  if (lastPress.get(slug) === mine) {
    lastPress.delete(slug);
    inFlight.delete(slug);
  }
  // Dropped: a different person is signed in now. Nothing is changed and nothing is said to them.
  if (res === STALE || (typeof res === 'object' && !res.ok && res.code === 'STALE_SESSION')) {
    if (gen === generation) resetWishlist();
    return 'STALE_SESSION';
  }
  if (gen !== generation) return 'STALE_SESSION';
  if (res !== NO_ACCOUNT && res.ok) {
    // If the server's count is not ours, another device changed the list too: leave the version unknown so the next
    // refresh reads the list instead of trusting this answer.
    set({
      ready: true,
      slugs: state.slugs,
      version: res.data.count === state.slugs.size ? res.data.version : -1,
    });
    return null;
  }
  if (lastPress.get(slug) === undefined || lastPress.get(slug) === mine) {
    const back = new Set(state.slugs);
    if (on) back.delete(slug);
    else back.add(slug);
    set({ ready: true, slugs: back, version: -1 });
  }
  return res === NO_ACCOUNT ? 'AUTH_REQUIRED' : res.code;
}
