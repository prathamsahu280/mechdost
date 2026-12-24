/**
 * The Hindi gate and the visitor's own words (audit 2026-11-15): search words typed into the page ("zzzz",
 * "battery") are shown back on `/hi` ("No results for zzzz"). They are user text, allowed in Latin script by
 * hard rule 10, so the gate removes them from the text it checks. Pure: runs in Node, unit-tested.
 */

/** Address segments that are someone's own words: a member handle and a tag name typed into the URL. */
const TYPED_SEGMENT = /^[^?]*\/ustaad\/(?:u|tags)\/([^/?#]+)/;

const queryOf = (path: string) => new URLSearchParams(/\?(.*)$/s.exec(path)?.[1] ?? '');
const longestFirst = (words: Iterable<string>) =>
  [...new Set([...words].map((w) => w.trim()))]
    .filter((w) => w.length >= 2)
    .sort((a, b) => b.length - a.length);

/**
 * What a person typed into the address: the search (`/hi/shop?q=zzzz`) and a handle or tag (`/ustaad/u/somebody`,
 * `/ustaad/messages?to=somebody`, `/ustaad/tags/battery`: an unknown tag shows `#battery` back). Every other value is a code of
 * ours (`?tab=blocked`): the page has to translate it.
 */
export function typedWords(path: string): string[] {
  const values = queryOf(path);
  const segment = decodeURIComponent(TYPED_SEGMENT.exec(path)?.[1] ?? '');
  return longestFirst([segment, values.get('q') ?? '', values.get('to') ?? '']);
}

/**
 * The same for the UI audit, more loosely: every value of the query string (`/hi/shop?q=zzzz&sort=price` gives `zzzz` and
 * `price`), and the words a case types into the page itself (the search palette's `query` row parameter).
 */
export function echoedWords(path: string, typed: readonly string[] = []): string[] {
  return longestFirst([...typed, ...typedWords(path), ...queryOf(path).values()]);
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The page text with every echoed word removed (case-insensitive, longest first). */
export function withoutEcho(text: string, words: readonly string[]): string {
  let out = text;
  for (const w of words) out = out.replace(new RegExp(escape(w), 'gi'), ' ');
  return out;
}
