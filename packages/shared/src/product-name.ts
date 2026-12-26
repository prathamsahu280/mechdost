/**
 * The one way a brand and a product's name are put together (live cart 2026-12-26: "Exide Exide Epiq EPIQ35R"; imported
 * names often start with their brand). The brand is left out when the name already begins with it: whole words, any
 * case, punctuation ignored ("Tata-Green" is "TATA GREEN"; "MRFX" is not "MRF").
 */

/** Letters, their vowel signs (Hindi) and digits, lower-case. */
const key = (s: string) =>
  s
    .normalize()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '');

function startsWithBrand(name: string, brand: string): boolean {
  const wanted = key(brand);
  let seen = '';
  for (const word of name.split(/\s+/)) {
    seen += key(word);
    if (seen === wanted) return true;
    if (!wanted.startsWith(seen)) break;
  }
  return false;
}

/**
 * The brand to print beside the name, where the two are styled apart; empty when the name already says it.
 * `hindiBrand`: the brand's Devanagari spelling, for a Hindi name that starts with it (the Latin one counts too).
 */
export function brandToShow(brand: string, name: string, hindiBrand?: string): string {
  if (key(brand) === '') return '';
  if (startsWithBrand(name, brand)) return '';
  return hindiBrand && startsWithBrand(name, hindiBrand) ? '' : brand;
}

/** "<brand> <name>" for titles, labels and messages. */
export function productFullName(brand: string, name: string, hindiBrand?: string): string {
  const shown = brandToShow(brand, name, hindiBrand);
  return shown === '' ? name : `${shown} ${name}`;
}
