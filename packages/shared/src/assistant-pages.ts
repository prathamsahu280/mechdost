/**
 * Page links in assistant answers (founder 2026-12-06: "it said go to /workshops … can u navigate me to that page" and
 * it could not). The model cites pages by destination id (`[[page:workshops]]`, or `[[open:workshops]]` when the
 * person asked to go there); any literal path that exactly equals a registry path (`/workshops`, `(/workshops)`,
 * `/hi/workshops`) is treated the same way. Both become the page NAME in the reply text plus a structured link the web
 * renders, so a raw path is never shown. Only ids and paths of the site destinations registry (`SITE_DESTINATIONS`)
 * can ever become links (prompt-injection safety: nothing from the model is used as a URL); admin pages never; partner
 * portals and account pages only for people who can open them (`canSeeDestination`). Everything else is left as text.
 * Server side only (the API); the web gets the resolved text and the links.
 */
import {
  SITE_DESTINATIONS,
  canSeeDestination,
  destinationAudience,
  isMechanicNetworkPath,
  type NavRole,
} from './search/site-nav';

export interface AssistantPageLink {
  /** Destination id (`siteSearch.dest_<id>`, analytics id). */
  id: string;
  /** Site path with the locale prefix (`/hi/workshops` on the Hindi site). */
  href: string;
  /** The page name as written into the reply text. */
  label: string;
  /** Index of `label` in the resolved reply text (the web links it in place); null = not in the text. */
  start: number | null;
  /** The person asked to go there: the web shows an "Open {page}" button (never navigates by itself). */
  open: boolean;
}

/** At most this many links per answer (the reply is ≤ 80 words). */
export const ASSISTANT_PAGE_LINKS_MAX = 8;

const BY_ID: ReadonlyMap<string, string> = new Map(SITE_DESTINATIONS.map((d) => [d.id, d.href]));
const BY_PATH: ReadonlyMap<string, string> = new Map(
  SITE_DESTINATIONS.filter((d) => d.href !== '/').map((d) => [d.href, d.id]),
);

/** The destination id of an exact registry path (with or without `/hi`, trailing slash allowed), else null. */
export function destinationIdOfPath(path: string): string | null {
  let p = path.replace(/\/+$/u, '');
  if (p === '/hi' || p === '') return null;
  if (p.startsWith('/hi/')) p = p.slice(3);
  return BY_PATH.get(p) ?? null;
}

/** May this viewer be sent to this destination? Guests = no roles. Admin pages never (permissions live in the web). */
export function canOfferPage(href: string, roles: readonly NavRole[]): boolean {
  if (destinationAudience(href) === 'admin') return false;
  if (roles.length === 0) return canSeeDestination(href, null);
  // Every account is also a customer: a workshop account must not reach the Mechanic Network through that (2026-12-06).
  if (roles.includes('workshop') && isMechanicNetworkPath(href)) return false;
  return roles.some((r) => r !== 'admin' && canSeeDestination(href, r));
}

/**
 * "Take me there" in English, Hinglish and Hindi: the person wants to go to a page, so the answer offers the Open button
 * (still a tap; the app never navigates by itself).
 */
export function wantsToOpenPage(text: string): boolean {
  return /\b(navigate|take me|bring me|go to|goto|redirect|open (?:it|that|this|the|my|page)|link (?:to|for|of)|le ?chalo|le ?jao|le ?chal|khol ?do|kholo|kholiye|wahan bhejo|page (?:pe|par) (?:bhejo|le))\b|ले चलो|ले जाओ|ले चलिए|खोलो|खोल दो|खोलिए|पर भेजो|पेज पर ले/iu.test(
    text,
  );
}

export interface ResolveInput {
  /** Site language: the href gets `/hi` on the Hindi site. */
  locale: 'en' | 'hi';
  /** The signed-in person's roles (`customer`, partner roles); empty for a guest. */
  roles: readonly NavRole[];
  /** The page name in the reply's language, or null when the id has none. */
  labelOf: (id: string) => string | null;
  /** The latest user message asked to go somewhere: the first offered page gets `open` too. */
  openRequested?: boolean;
}

const localise = (href: string, locale: 'en' | 'hi') =>
  locale === 'hi' ? (href === '/' ? '/hi' : `/hi${href}`) : href;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

/**
 * One pass over the text: `[[page:id]]` / `[[open:id]]` citations and exact registry paths (alone or in brackets).
 * A path is matched only as a whole token: not inside a URL (`https://x/workshops`), not followed by more path, query
 * or letters (`/workshops/x`, `/workshops?a`), never `//host`. A known page the viewer may open becomes its name and a
 * link; a known page they may not open becomes its name as plain text; an unknown citation becomes its words; an
 * unknown path stays as written.
 */
const TOKEN =
  /\[\[\s*(page|open)\s*:\s*([a-z0-9_]{1,60})\s*\]\]|(\()?(?<=^|[\s("'“‘])(\/(?!\/)[a-z0-9][a-z0-9/_-]*)(\))?(?![\w/?#=&%\\-]|\.[\w./])/giu;

export function resolvePageLinks(
  text: string,
  input: ResolveInput,
): { text: string; links: AssistantPageLink[] } {
  const links: AssistantPageLink[] = [];
  let out = '';
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const at = m.index;
    const [whole, kind, citedId, openParen, path, closeParen] = m;
    let id: string | null;
    let open = kind?.toLowerCase() === 'open';
    if (citedId) id = BY_ID.has(citedId.toLowerCase()) ? citedId.toLowerCase() : null;
    else id = path ? destinationIdOfPath(path) : null;
    // Unknown path: leave every character as written.
    if (!citedId && id === null) continue;
    out += text.slice(last, at);
    last = at + whole.length;
    if (id === null) {
      // Unknown citation: its words, never the marker.
      out += (citedId ?? '').replace(/_/gu, ' ');
      continue;
    }
    const href = BY_ID.get(id) ?? '/';
    const label = input.labelOf(id) ?? id.replace(/_/gu, ' ');
    const allowed = canOfferPage(href, input.roles);
    // "Find workshops page (/workshops)": the name is already there, so link it and drop the bracket.
    let start: number | null = null;
    if (!citedId && openParen && closeParen) {
      const before = new RegExp(`${escape(label)}(?:\\s+(?:page|पेज|पृष्ठ))?\\s*$`, 'iu').exec(out);
      if (before) {
        start = before.index;
        out = out.replace(/\s+$/u, '');
      }
    }
    if (start === null) {
      // Brackets stay around the name: "the workshops page (Find workshops)".
      out += openParen ?? '';
      start = out.length;
      out += label + (closeParen ?? '');
    } else if (out.slice(start, start + label.length) !== label) {
      // Same words in another case ("find workshops"): written in the page's own case so the link matches.
      out = out.slice(0, start) + label + out.slice(start + label.length);
    }
    if (!allowed || links.length >= ASSISTANT_PAGE_LINKS_MAX) continue;
    if (open && links.some((l) => l.open && l.id === id)) open = false;
    links.push({ id, href: localise(href, input.locale), label, start, open });
  }
  out += text.slice(last);
  if (input.openRequested && !links.some((l) => l.open)) {
    const first = links[0];
    if (first) first.open = true;
  }
  return { text: out, links };
}
