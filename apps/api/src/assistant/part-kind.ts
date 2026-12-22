import { stripPersonalIds } from './part-numbers';

/**
 * What a typed code usually is (founder 2026-12-15 "make it smart": "6203 is usually a bearing size, is this for a wheel
 * or an alternator?"). One typed list of well-known patterns, checked in code, so the model is told a GUESS and the
 * question that narrows it most; it never states fitment, interchange or a vehicle for a number. Also the spoken and
 * mistyped words of real typing ("eksaid betri", "breakpad").
 */
export const PART_KINDS = ['bearing', 'oil_grade', 'tyre_size', 'battery'] as const;
export type PartKind = (typeof PART_KINDS)[number];

export interface PartGuess {
  kind: PartKind;
  /** The code as the customer wrote it (trimmed). */
  code: string;
  /** The shop category to search (`/shop?category=<slug>`). */
  category: 'bearings' | 'lubricants' | 'tyres' | 'batteries';
  /** Which narrowing question fits (`assistant.srv_wa_unmatched_q_<question>`). */
  question: 'bearing' | 'oil' | 'tyre' | 'battery';
}

const DEVANAGARI_DIGITS = '०१२३४५६७८९';
const ascii = (text: string): string =>
  text.replace(/[०-९]/gu, (d) => String(DEVANAGARI_DIGITS.indexOf(d))).normalize('NFKC');

const BEARING = /^6[0-3]\d{2}(?:-?(?:2RSH?1?|ZZ|2Z|RS|Z|C3|LLU|DDU))?$/iu;
const BATTERY: readonly RegExp[] = [
  /^\d{2}[A-H]\d{2}[LR]?S?$/iu,
  /^DIN\d{2,3}$/iu,
  /^(?:XLTZ|ETZ|YTZ|YTX|YB)\d{1,2}[A-Z]{0,3}$/iu,
  /^NS\d{2}[LZ]{0,2}$/iu,
];
const OIL = /\b(\d{1,2})\s?W[\s-]?(\d{2,3})\b/iu;
const TYRE = /\b(\d{2,3})\/(\d{2,3})[\s-]?(?:Z?R)?\s?-?(\d{2})\b/iu;

/** The kind of part a code in the text usually is, or null. Tyre sizes and oil grades are read in the whole text. */
export function guessPartKind(text: string): PartGuess | null {
  const t = stripPersonalIds(ascii(text.slice(0, 300)));
  const tyre = TYRE.exec(t);
  if (tyre) return { kind: 'tyre_size', code: tyre[0].trim(), category: 'tyres', question: 'tyre' };
  const oil = OIL.exec(t);
  if (oil) return { kind: 'oil_grade', code: oil[0].trim(), category: 'lubricants', question: 'oil' };
  // Bearing codes may be written "6205 2RS": the number and its suffix are joined before the check.
  const joined = t.replace(/\b(6[0-3]\d{2})\s+(2RSH?1?|ZZ|2Z|RS|Z|C3)\b/giu, '$1$2');
  for (const raw of joined.split(/\s+/u)) {
    const token = raw.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/gu, '');
    if (BEARING.test(token))
      return { kind: 'bearing', code: token, category: 'bearings', question: 'bearing' };
    if (BATTERY.some((re) => re.test(token)))
      return { kind: 'battery', code: token, category: 'batteries', question: 'battery' };
  }
  return null;
}

/** Spoken and mistyped product words → the written word (voice-to-text spellings, no spaces, Hinglish). */
const SPOKEN: readonly (readonly [RegExp, string])[] = [
  [/\b(?:eksaid|exaid|eksayd|ekside|exside)\b/giu, 'exide'],
  [/\b(?:betri|battry|bettery|battary|baatri|batri|bateri)\b/giu, 'battery'],
  [
    /\b(?:breakpad|brekpad|break pad|brek pad|brake-pad|brk\s?pad+s?|brek\s?pad+s?|brake\s?padd+s?)\b/giu,
    'brake pad',
  ],
  [/\b(?:moblil|mobill|mobl)\b/giu, 'mobil'],
  [/\b(?:clach|klach|cluch)\b/giu, 'clutch'],
  [/\b(?:baring|bering|bearin)\b/giu, 'bearing'],
  [/\b(?:batery|batry|batary)\b/giu, 'battery'],
  [/\b(?:enjin|engin)\b/giu, 'engine'],
  [/\b(?:btao|btaao)\b/giu, 'batao'],
  [/\btyer(s?)\b/giu, 'tyre$1'],
  [/\btay[ae]rs\b/giu, 'tyres'],
  // "Tayar", "tayer" also mean "ready": a tyre only beside a tyre brand or a word about its price or size.
  [
    /(?<=\b(?:mrf|ceat|apollo|jk)\s+)tay[ae]r\b|\btay[ae]r\b(?=\s+(?:price|rate|size|ka\s+(?:rate|price|daam|size)))/giu,
    'tyre',
  ],
  [/बैट्री|बेटरी/gu, 'बैटरी'],
];

/** "Tayar chahiye" is a tyre to buy, unless the message is about something being ready: a vehicle, an order, a time. */
const TAYAR_TO_BUY = /\btay[ae]r\b(?=\s+(?:chahiye|dikhao|lena))/giu;
const BEING_READY =
  /\b(?:gaa?di|gaari|gari|car|bike|scooty|scooter|order|kab|kal|tak|aaj|parso|subah|shaam|sham|din|ghante|jaldi|time|kaam|service)\b|गाड़ी|कार|बाइक|ऑर्डर|कब|कल|तक|आज/iu;

export function normaliseSpoken(text: string): string {
  const t = SPOKEN.reduce((said, [re, word]) => said.replace(re, word), text);
  return BEING_READY.test(t) ? t : t.replace(TAYAR_TO_BUY, 'tyre');
}
