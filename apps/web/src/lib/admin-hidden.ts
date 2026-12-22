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
 * Compared decoded, because the router decodes too: `/%61dmin` is `/admin`. The rest of the path stays as it was typed.
 */
export function missingTwin(pathname: string): string | null {
  const [, ...parts] = pathname.split('/');
  const locale = plain(parts[0]) === 'hi' ? 'hi' : 'en';
  const at = locale === 'hi' ? 1 : 0;
  return plain(parts[at]) === 'admin' ? [`/${locale}/Admin`, ...parts.slice(at + 1)].join('/') : null;
}

/** One path segment, percent-decoded; a malformed escape is left as it is. */
function plain(segment = ''): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}
