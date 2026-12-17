/**
 * Last good answer of a network list, kept for this tab (module memory, not storage), so a screen the member comes
 * back to shows what it showed before and refreshes quietly instead of flashing skeletons (founder video 2026-11-30:
 * "Today at the garages" turned into three grey circles every time Home was opened again). It belongs to the signed-in
 * member: sign-out and a session that ended clear it (`forgetAccountOnDevice`, security review 2026-11-30).
 *
 * Each entry is one stable `{ state: 'ok', data }` object, so a screen that reads it on every render gets the same
 * reference until the answer changes (effects keyed on it do not loop).
 */
import { onSocialOwnerChange, socialOwner } from './social-owner';

interface Remembered {
  state: 'ok';
  data: unknown;
}
const last = new Map<string, Remembered>();

/**
 * Whose answers these are lives in `social-owner.ts` (bound by the session on every page). Every entry belongs to the
 * bound account: the moment it changes everything remembered is dropped, so one account never sees another's lists.
 */
onSocialOwnerChange(() => {
  last.clear();
});

const slot = (locale: string, key: string) => `${locale}:${key}`;

export function rememberSocial(locale: string, key: string, data: unknown, owner?: string | null): void {
  // Signed out: nothing is kept (there is no one to keep it for). An answer asked for by another account (`owner` is
  // the one who asked, taken when the request started) is never kept for this one.
  if (socialOwner() === null || (owner !== undefined && owner !== socialOwner())) return;
  last.set(slot(locale, key), { state: 'ok', data });
}

const LOADING = { state: 'loading' } as const;

/** The first state of a loader: the remembered answer when there is one, else "loading". */
export function initialSocial(locale: string, key: string): { state: 'loading' } | Remembered {
  return last.get(slot(locale, key)) ?? LOADING;
}

/** Clears every remembered answer (sign-out, session ended; tests). */
export function forgetSocial(): void {
  last.clear();
}

/** Key prefixes of remembered lists (Home feed tabs, a profile's posts: `feed-`; My network tabs: `net-`). */
export const FEED_KEY_PREFIX = 'feed-';
export const NETWORK_KEY_PREFIX = 'net-';
const LIST_PREFIXES = [FEED_KEY_PREFIX, NETWORK_KEY_PREFIX];

/**
 * Forget every remembered list (founder 2026-12-15, tab switch: a remembered tab shows at once, so it must never show a
 * member who was blocked or muted, a post that was deleted or hidden, or a follower who was removed). Called when any
 * such action succeeds (`clearingLists`); the next visit to a tab then loads it fresh.
 */
export function forgetSocialFeeds(): void {
  for (const k of [...last.keys()]) {
    const key = k.slice(k.indexOf(':') + 1);
    if (LIST_PREFIXES.some((p) => key.startsWith(p))) last.delete(k);
  }
}

/**
 * The client with the named write methods clearing the remembered lists when they succeed. Works for both network
 * clients (`social-client.ts`, `messages-api.ts`).
 */
export function clearingLists<C extends object>(client: C, names: readonly (keyof C & string)[]): C {
  const wrapped: Record<string, unknown> = {};
  for (const name of names) {
    const original = client[name];
    if (typeof original !== 'function') continue;
    wrapped[name] = async (...args: unknown[]) => {
      const r: unknown = await (original as (...a: unknown[]) => Promise<unknown>).apply(client, args);
      if (typeof r === 'object' && r !== null && 'ok' in r && r.ok === true) forgetSocialFeeds();
      return r;
    };
  }
  return { ...client, ...wrapped };
}
