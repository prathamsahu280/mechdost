/**
 * `/admin` looks like it does not exist to anyone who is not staff (founder 2026-12-22). Pure rules, shared by the
 * proxy and the pages. Secrecy only, never access: the hint is a plain cookie (`STAFF_HINT`), and the API checks every
 * `/v1/admin/*` call.
 */

/** Without the exact hint value the console is hidden. */
export const adminHidden = (hint: string | undefined): boolean => hint !== '1';

/**
 * For an `/admin` address, the address the proxy routes to instead: the same words with a capital A, which no page has
 * (routes are case-sensitive), so the site's catch-all answers its normal 404. Null for every other address. However it
 * is written: `/%61dmin`, `/ad%09min` and `/hi/%09/admin` are `/admin` too (`plain`). The rest stays as it was typed.
 */
export function missingTwin(pathname: string): string | null {
  const parts = pathname.split('/');
  const [first, second] = parts.flatMap((part, at) => (plain(part) ? [{ word: plain(part), at }] : []));
  const prefixed = first?.word === 'hi' || first?.word === 'en';
  const section = prefixed ? second : first;
  if (section?.word !== 'admin') return null;
  return [`/${first?.word === 'hi' ? 'hi' : 'en'}/Admin`, ...parts.slice(section.at + 1)].join('/');
}

/** A path as the language routing reads it: percent-decoded, without tabs, line breaks and doubled slashes. */
export const plainPath = (pathname: string): string =>
  `/${pathname.split('/').map(plain).filter(Boolean).join('/')}`;

/**
 * One path segment, decoded once (`%2561` stays `%61`, as in the router); a malformed escape is left as it is. Tabs and
 * line breaks go, because URL parsers drop them and next-intl does before it matches (review 2026-12-22).
 */
function plain(segment: string): string {
  let word = segment;
  try {
    word = decodeURIComponent(segment);
  } catch {
    // Not ours to answer: the router refuses it.
  }
  return word.replace(/[\t\n\r]/g, '');
}
