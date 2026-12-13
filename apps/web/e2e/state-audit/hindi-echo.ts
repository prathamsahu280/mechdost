/**
 * The Hindi gate and the visitor's own words (audit 2026-11-15): search words typed into the page ("zzzz",
 * "battery") are shown back on `/hi` ("No results for zzzz"). They are user text, allowed in Latin script by
 * hard rule 10, so the gate removes them from the text it checks. Pure: runs in Node, unit-tested.
 */

/** Address segments that are someone's own words: a member handle and a tag name typed into the URL. */
const TYPED_SEGMENT = /\/ustaad\/(?:u|tags)\/([^/?#]+)/;

/**
 * Values of the query string of an audited path (`/hi/shop?q=zzzz&sort=price` gives `zzzz`, `price`), and a handle or
 * tag typed into the address (`/ustaad/u/somebody`, `/ustaad/tags/battery`: an unknown tag shows `#battery` back).
 */
export function echoedWords(path: string, typed: readonly string[] = []): string[] {
  const at = path.indexOf('?');
  const out = new Set<string>();
  // Words a case types into the page itself (the search palette's `query` row parameter) are shown back too.
  for (const t of typed) if (t.trim().length >= 2) out.add(t.trim());
  const segment = TYPED_SEGMENT.exec(at < 0 ? path : path.slice(0, at))?.[1];
  if (segment && segment.length >= 2) out.add(decodeURIComponent(segment));
  if (at < 0) return [...out].sort((a, b) => b.length - a.length);
  for (const [, value] of new URLSearchParams(path.slice(at + 1))) {
    const v = value.trim();
    if (v.length >= 2) out.add(v);
  }
  return [...out].sort((a, b) => b.length - a.length);
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The page text with every echoed word removed (case-insensitive, longest first). */
export function withoutEcho(text: string, words: readonly string[]): string {
  let out = text;
  for (const w of words) out = out.replace(new RegExp(escape(w), 'gi'), ' ');
  return out;
}
