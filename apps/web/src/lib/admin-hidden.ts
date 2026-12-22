/**
 * `/admin` looks like it does not exist to anyone who is not staff (founder 2026-12-22). Pure rules, shared by the
 * proxy and the pages. Secrecy only, never access: the hint is a plain cookie (`STAFF_HINT`), and the API checks every
 * `/v1/admin/*` call.
 */

/** Without the exact hint value the console is hidden. */
export const adminHidden = (hint: string | undefined): boolean => hint !== '1';

/**
 * For an `/admin` address, the address the proxy routes to instead: the same words with a capital A, which no page has
 * (routes are case-sensitive), so the site's catch-all answers its normal 404. Null for every other address.
 */
export function missingTwin(pathname: string): string | null {
  const m = /^(\/hi)?\/admin(\/.*)?$/.exec(pathname);
  return m ? `${m[1] ?? '/en'}/Admin${m[2] ?? ''}` : null;
}
