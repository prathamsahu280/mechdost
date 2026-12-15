/**
 * Last good answer of a network list, kept for this tab (module memory, not storage), so a screen the member comes
 * back to shows what it showed before and refreshes quietly instead of flashing skeletons (founder video 2026-11-30:
 * "Today at the garages" turned into three grey circles every time Home was opened again). It belongs to the signed-in
 * member: sign-out and a session that ended clear it (`forgetAccountOnDevice`, security review 2026-11-30).
 *
 * Each entry is one stable `{ state: 'ok', data }` object, so a screen that reads it on every render gets the same
 * reference until the answer changes (effects keyed on it do not loop).
 */
type Remembered = { state: 'ok'; data: unknown };
const last = new Map<string, Remembered>();

const slot = (locale: string, key: string) => `${locale}:${key}`;

export function rememberSocial(locale: string, key: string, data: unknown): void {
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

/** The key a feed list is remembered under (`feed-for_you`, `feed-following`): what `forgetSocialFeeds` clears. */
export const FEED_KEY_PREFIX = 'feed-';

/**
 * Forget every remembered post list (founder 2026-12-15, tab switch: a remembered tab shows at once, so it must never
 * show a member who was blocked or muted, or a post that was deleted or hidden, in the meantime). Called when any
 * such action succeeds (`social-client.ts`); the next visit to a tab then loads it fresh.
 */
export function forgetSocialFeeds(): void {
  for (const k of [...last.keys()])
    if (k.slice(k.indexOf(':') + 1).startsWith(FEED_KEY_PREFIX)) last.delete(k);
}
