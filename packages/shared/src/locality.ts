/**
 * Area names for PIN codes (spec 15 "Area names", decision 2026-12-13): customers often know their area, not the PIN.
 * One normaliser used by the seed, the search repository and the tests, so a typed name and a stored name always meet
 * on the same key. Pure, no dependencies.
 */
export const LOCALITY_KINDS = ['post_office', 'neighbourhood', 'alias'] as const;
export type LocalityKind = (typeof LOCALITY_KINDS)[number];
export const LOCALITY_SOURCES = ['india_post_2026', 'mechdost_seed', 'mechdost_alias', 'admin'] as const;
export type LocalitySource = (typeof LOCALITY_SOURCES)[number];
/** `official` = reviewed Hindi (our PIN seed), `curated` = written by hand, `transliterated` = rule-based, unreviewed. */
export const LOCALITY_HI_SOURCES = ['official', 'curated', 'transliterated', 'admin'] as const;
export type LocalityHiSource = (typeof LOCALITY_HI_SOURCES)[number];
/** How a curated alias got its PIN: inside the PIN's polygon, or the nearest PIN centre when no polygon holds it. */
export const LOCALITY_VIA = ['polygon', 'nearest_centre'] as const;

export const LOCALITY_QUERY_MIN = 2;
export const LOCALITY_QUERY_MAX = 40;
export const LOCALITY_LIMIT_DEFAULT = 8;
export const LOCALITY_LIMIT_MAX = 12;
export const LOCALITY_NAME_MAX = 120;

const COMBINING = /[̀-ͯ]/g;

/** Latin spelling folded to a sound key: "Mowa" and "Mova", "Shanker" and "Shankar", "Chhattisgarh" and "Chattisgarh" meet. */
export function latinKey(text: string): string {
  let s = text.normalize('NFKD').replace(COMBINING, '').toLowerCase();
  s = s.replace(/[^a-z0-9]+/g, ' ').trim();
  s = s
    .replace(/chh/g, 'c')
    .replace(/ch/g, 'c')
    .replace(/sh/g, 's')
    .replace(/([kgjtdpb])h/g, '$1')
    .replace(/ph/g, 'f')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/q/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/ee|ii/g, 'i')
    .replace(/oo|uu/g, 'u')
    .replace(/aa/g, 'a')
    .replace(/(.)\1+/g, '$1');
  return s;
}

/** Devanagari spelling folded: nasal and nukta variants, long/short vowels and the three sibilants meet. */
export function devanagariKey(text: string): string {
  return text
    .normalize('NFC')
    .replace(/\u200c|\u200d|\u093c/g, '') // joiners and the nukta
    .replace(/\u0901/g, '\u0902') // chandrabindu -> anusvara
    .replace(/\u0940/g, '\u093f') // long ii matra -> short
    .replace(/\u0942/g, '\u0941') // long uu matra -> short
    .replace(/\u0908/g, '\u0907')
    .replace(/\u090a/g, '\u0909')
    .replace(/[\u0936\u0937]/g, '\u0938') // sha, ssa -> sa
    .replace(/\u0923/g, '\u0928') // retroflex na -> na
    .replace(/\u095c/g, '\u0921')
    .replace(/\u095d/g, '\u0922')
    .replace(/[^\u0900-\u097f0-9]+/g, ' ')
    .trim();
}

const DEVANAGARI = /[ऀ-ॿ]/;
const LETTER = /\p{L}/u;

/** A PIN field value that is a name to look up: it holds a letter. Digits only (or empty) stay a PIN. */
export function isAreaQuery(value: string): boolean {
  return LETTER.test(value);
}

export interface LocalityQueryKeys {
  script: 'latin' | 'devanagari';
  /** Spaceless folded key, compared with the stored key (prefix, exact, fuzzy). */
  key: string;
  /** Folded key with single spaces, for "a word starts with" matching. */
  words: string;
}

/** The keys to search with, or null when the text is too short or has no usable letters. */
export function localityQueryKeys(raw: string): LocalityQueryKeys | null {
  const text = raw.trim().slice(0, LOCALITY_QUERY_MAX);
  const dev = DEVANAGARI.test(text);
  const words = dev ? devanagariKey(text) : latinKey(text);
  const key = words.replace(/\s+/g, '');
  if (key.length < LOCALITY_QUERY_MIN) return null;
  return { script: dev ? 'devanagari' : 'latin', key, words };
}

/** The keys to store for a locality name. */
export function localityStoredKeys(nameEn: string, nameHi: string | null) {
  const en = latinKey(nameEn);
  const hi = nameHi ? devanagariKey(nameHi) : null;
  return {
    keyEn: en.replace(/\s+/g, ''),
    wordsEn: en,
    keyHi: hi ? hi.replace(/\s+/g, '') : null,
    wordsHi: hi,
  };
}
