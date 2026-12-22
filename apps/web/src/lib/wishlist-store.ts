import { useSyncExternalStore } from 'react';
import {
  WishlistChangeDto,
  WishlistDto,
  WishlistUnchangedDto,
  type Wishlist,
} from '@mechdost/shared/wishlist-api';
import { accountSwitchPending, onAccountChange } from './auth/account-switch';
import { mayActAs } from './auth/session-owner';
import { authed } from './orders-api';

/**
 * The signed-in account's wishlist (design 2026-11-15 item 5): the slugs, shared by every heart and by the account
 * list through `useSyncExternalStore`. A press updates the screen at once and is sent to the API (adding twice or
 * removing a missing product is fine, so two devices cannot error each other); if the API refuses, the screen goes back
 * and the caller gets the error code (`WISHLIST_FULL`, `AUTH_REQUIRED`, ...). The API is the only copy of the list;
 * nothing is kept in the browser's storage. `refreshWishlist` re-reads it (with `since=<version>`, so "unchanged" is a
 * tiny answer) when the poll, a tab coming back or the live listener asks. Loaded only by the lazy wishlist screens and
 * the storefront sync, real sign-in mode only.
 *
 * One object per account (security review 2026-12-15): everything the store knows (the list, its version, the presses
 * still queued) lives in an `Account` made for one uid. When the signed-in uid changes (sign-out, another account, or
 * the same browser signing in from another tab) the object is discarded and a fresh one is made; every request holds
 * the object it started from, so a late answer lands on the discarded object and changes nothing the new person sees.
 * Every write names that object's uid, and the API helper checks it against the account inside the ID token it sends.
 */
interface Account {
  readonly uid: string;
  ready: boolean;
  slugs: ReadonlySet<string>;
  /** The list's version the slugs belong to; -1 when unknown (the next read fetches the list). */
  version: number;
  loading: Promise<void> | null;
  /** Presses on one product reach the server in the order they were made. */
  /** The latest press per product still on its way: its number and what it wants (the list answer must not undo it). */
  readonly lastPress: Map<string, { n: number; on: boolean }>;
  readonly inFlight: Map<string, Promise<unknown>>;
  presses: number;
  /** Moves on every press applied and every write answered: a list read that saw it move may be older than the change. */
  stamp: number;
}

/** What screens see. `uid` is null with nobody signed in; the same object until something changes. */
interface View {
  /** The first load has finished (a failed load counts: hearts then show "not saved" rather than spin forever). */
  ready: boolean;
  slugs: ReadonlySet<string>;
  version: number;
  uid: string | null;
}

const EMPTY: View = { ready: false, slugs: new Set(), version: -1, uid: null };
let account: Account | null = null;
let view: View = EMPTY;
const listeners = new Set<() => void>();
let watching = false;

function publish(): void {
  view = account
    ? { ready: account.ready, slugs: account.slugs, version: account.version, uid: account.uid }
    : EMPTY;
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const useWishlistState = (): View =>
  useSyncExternalStore(
    subscribe,
    () => view,
    () => EMPTY,
  );

/**
 * Make the store belong to `uid` (null = nobody). The same uid keeps its object; any other discards it, so nothing of
 * the old account is readable or writable afterwards. The one place an account object is made or dropped.
 */
function bind(uid: string | null): Account | null {
  if (account?.uid === uid) return account;
  account =
    uid === null
      ? null
      : {
          uid,
          ready: false,
          slugs: new Set(),
          version: -1,
          loading: null,
          lastPress: new Map(),
          inFlight: new Map(),
          presses: 0,
          stamp: 0,
        };
  publish();
  return account;
}

/**
 * A list read from the server, with the presses still on their way laid over it: a heart pressed while the list was
 * loading keeps what the person asked for (the answer was cut before that press reached the server).
 */
function withPending(a: Account, server: ReadonlySet<string>): ReadonlySet<string> {
  const next = new Set(server);
  for (const [slug, { on }] of a.lastPress) {
    if (on) next.add(slug);
    else next.delete(slug);
  }
  return next;
}

/**
 * Is `a` still the account the browser is signed in as (read after every await: it may have been discarded). Never
 * once the site session named another account in this page load: Firebase can still answer for the earlier one for a
 * moment, and the page is on its way to a fresh load.
 */
const isCurrent = (a: Account): boolean => account === a && !accountSwitchPending();

// The site session hears of another account before Firebase does here: drop the list at once. Not inside the caller
// (React may be rendering).
onAccountChange(() => {
  queueMicrotask(() => {
    if (accountSwitchPending()) resetWishlist();
  });
});

/** The list was read (also read after an await, where the type checker still believes the earlier `ready`). */
const hasList = (a: Account): boolean => a.ready && a.version >= 0;

/** Sign-out or a session that ended: forget the list. Nothing of the old account can be shown or written after this. */
export function resetWishlist(): void {
  bind(null);
}

/** For tests: what screens see. */
export const __stateForTest = (): View => view;

const query = (locale: string) => `locale=${locale === 'hi' ? 'hi' : 'en'}`;
const slugsOf = (list: Wishlist) => new Set(list.items.map((i) => i.slug));

async function userNow(locale: string): Promise<{ uid: string; phone: () => string | null } | null> {
  try {
    const client = await import('./auth/firebase-client');
    const uid = await client.currentUid(locale);
    // The number is read only if the site session has no uid to compare (`session-owner.ts`).
    return uid === null ? null : { uid, phone: () => client.signedInPhone() };
  } catch {
    return null;
  }
}

/** May this Firebase user's list be read and drawn now? (No switch waiting, and it is the site session's person.) */
const ours = (uid: string, phone: () => string | null): boolean =>
  !accountSwitchPending() && mayActAs(uid, phone);

/**
 * Follow the browser's Firebase sign-in for as long as the page lives: a sign-in or sign-out from another tab, or a
 * switch of person without a reload, replaces the account object at once, without waiting for a press or a poll.
 */
function watchAccount(locale: string): void {
  if (watching) return;
  watching = true;
  void import('./auth/firebase-client')
    .then((client) => {
      client.watchUid(locale, (next) => {
        bind(next !== null && ours(next, () => client.signedInPhone()) ? next : null);
      });
    })
    .catch(() => {
      watching = false;
    });
}

/** The account of whoever is signed in now (read from Firebase, then followed), or null for nobody. */
async function currentAccount(locale: string): Promise<Account | null> {
  const user = await userNow(locale);
  watchAccount(locale);
  return bind(user && ours(user.uid, user.phone) ? user.uid : null);
}

/**
 * Why there is no account to act for. Silent only while a switch is on its way to a fresh load; otherwise (nobody
 * signed in, or Firebase names someone else, as after an abandoned sign-up with another number) the person is asked to
 * sign in, so nobody is left on a loading screen.
 */
const refusal = (): string => (accountSwitchPending() ? STALE_SESSION : 'AUTH_REQUIRED');

/** Read the list once per page load and account (later calls wait for the same request). */
export async function ensureWishlist(locale: string): Promise<void> {
  const acct = await currentAccount(locale);
  if (!acct) return;
  if (acct.loading) return acct.loading;
  const seen = acct.stamp;
  acct.loading = authed(locale, `/me/wishlist?${query(locale)}`, WishlistDto, { expectUid: acct.uid }).then(
    (res) => {
      if (!isCurrent(acct)) return;
      if (acct.stamp !== seen) {
        // A press was made while this was on its way: the answer may be older than it. Keep what the person did and
        // read the list again at the next refresh.
        acct.ready = true;
        acct.version = -1;
        void refreshWishlist(locale);
      } else if (res.ok) {
        acct.ready = true;
        acct.slugs = withPending(acct, slugsOf(res.data));
        acct.version = res.data.version;
      } else {
        // A failed first read is not an empty list: the hearts stay "not known yet" and the next refresh asks again.
        acct.loading = null;
        return;
      }
      publish();
    },
  );
  return acct.loading;
}

/**
 * Re-read the list from the server: the poll, a tab coming back, opening the cart, and the live listener all call
 * this. Resolves to false when the read failed (the poller backs off). Nothing is rewritten when the list is unchanged.
 */
export async function refreshWishlist(locale: string): Promise<boolean> {
  const acct = await currentAccount(locale);
  if (!acct) return true;
  if (!acct.ready) {
    await ensureWishlist(locale);
    return hasList(acct);
  }
  const seen = acct.stamp;
  // `since` only with a known version (the API refuses a negative one): otherwise the full list is asked for.
  const since = acct.version >= 0 ? `&since=${String(acct.version)}` : '';
  const res = await authed(
    locale,
    `/me/wishlist?${query(locale)}${since}`,
    WishlistDto.or(WishlistUnchangedDto),
    { expectUid: acct.uid },
  );
  if (!res.ok) return false;
  if (!isCurrent(acct) || 'unchanged' in res.data) return true;
  // A press was made while this was on its way: this answer may be older than it, the next refresh reads again.
  if (acct.stamp !== seen) {
    acct.version = -1;
    return true;
  }
  acct.slugs = withPending(acct, slugsOf(res.data));
  acct.version = res.data.version;
  publish();
  return true;
}

/** Load the full list for the account screen (also refreshes the shared slugs). `uid` is the account the list is of. */
export async function fetchWishlist(
  locale: string,
): Promise<{ ok: true; data: Wishlist; uid: string } | { ok: false; code: string }> {
  const acct = await currentAccount(locale);
  // After a switch, or while Firebase names someone else than the site session, nothing is asked for.
  if (!acct) return { ok: false, code: refusal() };
  const seen = acct.stamp;
  const res = await authed(locale, `/me/wishlist?${query(locale)}`, WishlistDto, { expectUid: acct.uid });
  if (!res.ok) return { ok: false, code: res.code };
  if (!isCurrent(acct)) return { ok: false, code: STALE_SESSION };
  acct.ready = true;
  if (acct.stamp === seen) {
    acct.slugs = withPending(acct, slugsOf(res.data));
    acct.version = res.data.version;
  } else acct.version = -1;
  publish();
  return { ok: true, data: res.data, uid: acct.uid };
}

/** Is this product on the list right now (read at press time, so two quick presses on one render see each other). */
export const isWishlisted = (slug: string): boolean => account?.slugs.has(slug) ?? false;

/** The answer of a press whose account is no longer the signed-in one: callers say nothing and show nothing. */
export const STALE_SESSION = 'STALE_SESSION';

/**
 * The only function that sends a wishlist write (press, removal, Undo). It names the account object's uid
 * (`expectUid`): `authed` compares it with the account inside the very token it sends, so a write can never go out as
 * somebody else, however long it waited in the queue.
 */
const sendChange = (locale: string, acct: Account, slug: string, on: boolean, addedAt?: string) =>
  authed(
    locale,
    `/me/wishlist/${encodeURIComponent(slug)}${on && addedAt ? `?addedAt=${encodeURIComponent(addedAt)}` : ''}`,
    WishlistChangeDto,
    { method: on ? 'PUT' : 'DELETE', expectUid: acct.uid },
  );

/**
 * Put a product on the list or take it off. The list changes at once; the request follows the product's earlier
 * request (a slow add can never land after a later remove). Resolves to null on success, or the API's error code. A
 * refused press puts back only itself: not a later press on the same product, not another product. `addedAt` is for
 * Undo on the wishlist page (an add only): the product returns with the date it was saved, so it keeps its place.
 * `forUid` is for screens that hold a list (the wishlist page): the press is for the account that list came from, and
 * does nothing (`STALE_SESSION`) if anyone else is signed in now.
 */
export async function setWishlisted(
  locale: string,
  slug: string,
  on: boolean,
  addedAt?: string,
  forUid?: string,
): Promise<string | null> {
  return (await press(locale, slug, on, addedAt, forUid)).code;
}

/** `setWishlisted` with the API's `Retry-After` (for Undo of many products, which waits out a 429). */
export const setWishlistedDetailed = (
  locale: string,
  slug: string,
  on: boolean,
  addedAt?: string,
  forUid?: string,
) => press(locale, slug, on, addedAt, forUid);

/**
 * The heart's press: the product goes on the list if it is not there and off if it is, decided at the moment the
 * account is known (two quick presses before the first list read still flip on, then off). `applied` is called with the
 * new state right after the screen changed, before the server answers (the heart's pop).
 */
export function toggleWishlisted(
  locale: string,
  slug: string,
  applied?: (on: boolean) => void,
): Promise<PressResult> {
  return press(locale, slug, 'toggle', undefined, undefined, applied);
}

interface PressResult {
  code: string | null;
  on: boolean;
  /** From a 429's Retry-After. */
  retryAfterSeconds?: number;
}

async function press(
  locale: string,
  slug: string,
  want: boolean | 'toggle',
  addedAt?: string,
  forUid?: string,
  applied?: (on: boolean) => void,
): Promise<PressResult> {
  // A heart pressed before the list was read waits for the account to be known; with nobody signed in it is refused.
  const acct = account ?? (await currentAccount(locale));
  if (accountSwitchPending()) return { code: STALE_SESSION, on: want === true };
  if (!acct) return { code: refusal(), on: want === true };
  if (forUid !== undefined && forUid !== acct.uid) return { code: STALE_SESSION, on: want === true };
  const on = want === 'toggle' ? !acct.slugs.has(slug) : want;
  acct.presses += 1;
  const mine = acct.presses;
  acct.lastPress.set(slug, { n: mine, on });
  const next = new Set(acct.slugs);
  if (on) next.add(slug);
  else next.delete(slug);
  acct.slugs = next;
  acct.ready = true;
  acct.stamp += 1;
  publish();
  applied?.(on);
  const earlier = acct.inFlight.get(slug) ?? Promise.resolve();
  const run = earlier.then(() => (isCurrent(acct) ? sendChange(locale, acct, slug, on, addedAt) : null));
  acct.inFlight.set(
    slug,
    run.catch(() => undefined),
  );
  const res = await run;
  acct.stamp += 1;
  if (acct.lastPress.get(slug)?.n === mine) {
    acct.lastPress.delete(slug);
    acct.inFlight.delete(slug);
  }
  // The account was discarded while this waited (or the token named someone else): nothing changes, nothing is said.
  if (res === null || !isCurrent(acct)) return { code: STALE_SESSION, on };
  if (!res.ok && res.code === STALE_SESSION) {
    void currentAccount(locale);
    return { code: STALE_SESSION, on };
  }
  if (res.ok) {
    // If the server's count is not ours, another device changed the list too: leave the version unknown so the next
    // refresh reads the list instead of trusting this answer.
    acct.version = res.data.count === acct.slugs.size ? res.data.version : -1;
    publish();
    return { code: null, on };
  }
  const later = acct.lastPress.get(slug)?.n;
  if (later === undefined || later === mine) {
    const back = new Set(acct.slugs);
    if (on) back.delete(slug);
    else back.add(slug);
    acct.slugs = back;
    acct.version = -1;
    publish();
  }
  return {
    code: res.code,
    on,
    ...(res.retryAfterSeconds === undefined ? {} : { retryAfterSeconds: res.retryAfterSeconds }),
  };
}
