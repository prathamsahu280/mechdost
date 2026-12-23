/**
 * `/admin` looks like it does not exist to anyone who is not staff (founder 2026-12-22). Pure rules, shared by the
 * proxy and the pages. Secrecy only, never access: the hint is a plain cookie (`STAFF_HINT`), and the API checks every
 * `/v1/admin/*` call.
 */

/** Without the exact hint value the console is hidden. */
export const adminHidden = (hint: string | undefined): boolean => hint !== '1';

/**
 * For the console's address, as it is about to be served, the address the proxy routes to instead: the same words with a
 * capital A, which no page has (routes are case-sensitive), so the site's catch-all answers its normal 404. Null for
 * every other address, other spellings included: `/ad%09min` or `/%61dmin` has no page of its own and is answered as
 * what it is, to the byte like any unknown address (rewriting it made the answer shorter, a tell).
 */
export function missingTwin(served: string): string | null {
  const console = /^\/(?:(hi|en)\/)?admin(?=\/|$)/.exec(served);
  return console ? `/${console[1] ?? 'en'}/Admin${served.slice(console[0].length)}` : null;
}
