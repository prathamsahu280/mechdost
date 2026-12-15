import { partNumberCandidates } from './part-numbers';

/**
 * What a typed code usually is (founder 2026-12-15 "make it smart": "6203 is usually a bearing size, is this for a wheel
 * or an alternator?"). One typed list of well-known patterns, checked in code, so the model is told a GUESS and the
 * question that narrows it most; it never states fitment, interchange or a vehicle for a number. Also the spoken and
 * mistyped words of real typing ("eksaid betri", "breakpad") and the `term` of a missed search (a normalised part number
 * or a short word slug: codes only, never free text, so it can sit in a link tag and an analytics prop).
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
  const t = ascii(text.slice(0, 300));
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
  [/\b(?:breakpad|brekpad|break pad|brek pad|brake-pad)\b/giu, 'brake pad'],
  [/\b(?:moblil|mobill|mobl)\b/giu, 'mobil'],
  [/\b(?:clach|klach|cluch)\b/giu, 'clutch'],
  [/\b(?:baring|bering|bearin)\b/giu, 'bearing'],
];

export function normaliseSpoken(text: string): string {
  return SPOKEN.reduce((t, [re, word]) => t.replace(re, word), text);
}

/**
 * The term of a missed search: the first part number (compact, upper-case) else up to three plain Latin words as a
 * slug, else null. Never a phone number or any text with a name in it.
 */
export function termOf(text: string): string | null {
  const t = ascii(text.slice(0, 200));
  if (/(?<!\d)[6-9]\d{9}(?!\d)/u.test(t)) return null;
  const part = partNumberCandidates(t).numbers[0];
  if (part) return part.slice(0, 24);
  const words = normaliseSpoken(t)
    .toLowerCase()
    .split(/\s+/u)
    .map((w) => w.replace(/[^a-z0-9]/gu, ''))
    .filter((w) => w.length >= 3);
  const slug = words.slice(0, 3).join('-');
  return slug.length >= 3 ? slug.slice(0, 30) : null;
}
