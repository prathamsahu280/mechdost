/**
 * Part numbers and SKUs inside a chat message (founder 2026-12-15, spec 18 "Part numbers"). The catalogue search takes a
 * number only as the whole query; people write "bhai EXD-123 ka rate?" or just "6203". This finds the tokens that may be
 * a part number so the exact lookup (`matchPartNumbers`) can run first. A false candidate is harmless (the exact lookup
 * finds nothing and the normal search goes on), but the things that look like numbers and are not are cut out first:
 * PIN codes, phone numbers, prices and budgets, years, order / service / ticket codes, tyre sizes, oil grades, battery
 * capacities and voltages, pack sizes.
 */
export interface PartCandidates {
  /** Normalised (upper-case letters and digits only), the form `part_numbers.normalised` holds. */
  numbers: string[];
  /** The token as written, upper-cased, for the SKU column (dashes kept). */
  skus: string[];
}

const MAX = 4;

/** Upper-case letters and digits only (the shared `compactAlnum`, kept local: the shared package exports no search path). */
const compactAlnum = (text: string): string =>
  text
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[^A-Z0-9]/gu, '');
const DEVANAGARI_DIGITS = '०१२३४५६७८९';

/** Words that say the next number is a part number, so a year-like or six-digit number is accepted after them. */
const PART_WORD =
  /^(bearing|bearings|baring|part|parts|no|number|nbr|num|sku|code|model|pn|नंबर|नम्बर|बेयरिंग|बियरिंग|पार्ट)$/iu;

const PERSONAL_IDS: readonly RegExp[] = [
  // A mobile number written whole or as 5 + 5 digits goes first, so a part number beside it ("6203 98765 43210") is not swallowed
  // by the long-run rule below.
  /(?<!\d)(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/gu,
  // Personal identifiers are never part numbers (security review 2026-12-15): e-mail and UPI ids, GSTINs, vehicle
  // registrations (CG04AB1234, "CG 04 AB 1234", BH series), phone and Aadhaar-style numbers in any grouping.
  /\S+@\S+/gu,
  /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/giu,
  /\b[A-Z]{2}[\s-]?\d{1,2}[\s-]?[A-Z]{1,3}[\s-]?\d{4}\b/giu,
  /\b\d{2}[\s-]?BH[\s-]?\d{4}[\s-]?[A-Z]{1,2}\b/giu,
  // PAN, IFSC and a driving licence (state + RTO + year + serial); a phone number also when letters are glued to it.
  /\b[A-Z]{5}\d{4}[A-Z]\b/giu,
  /\b[A-Z]{4}0[A-Z0-9]{6}\b/giu,
  /\b[A-Z]{2}[\s-]?\d{2}[\s-]?(?:19|20)\d{2}[\s-]?\d{7}\b/giu,
  /(?<!\d)\+?(?:\d[\s-]?){9,}\d(?!\d)/gu,
];

/** The text with personal identifiers removed: e-mail and UPI ids, GSTINs, registrations, phone and Aadhaar-style numbers. */
export function stripPersonalIds(text: string): string {
  return PERSONAL_IDS.reduce((t, re) => t.replace(re, ' '), text);
}

const CUT: readonly RegExp[] = [
  // Order, service and ticket codes (public codes, CLAUDE.md "Conventions").
  /\b(?:MD|SR|REQ)-[A-Z0-9][A-Z0-9-]{3,}/giu,
  // Phone numbers: 10 digits starting 6-9, with or without +91 / 0.
  /(?:\+?91[\s-]?|0)?\b[6-9]\d{4}[\s-]?\d{5}\b/gu,
  // A PIN code with its word.
  /(?:pin\s?code|pincode|pin|पिन\s?कोड|पिनकोड|पिन)\s*[:-]?\s*\d{6}\b/giu,
  // Tyre sizes (radial, bias, spaced), oil grades, capacity / voltage / pack units.
  /\b\d{2,3}\/\d{2,3}(?:[\s-]?(?:ZR|R|-)?\s?\d{2})?\b/giu,
  /\b\d{1,2}\s?W[\s-]?\d{2,3}\b/giu,
  /(?<![A-Za-z0-9-])\d+(?:\.\d+)?\s?(?:ah|v|ml|ltr|litres?|liters?|l|kg|g|cc|km|kmph|hp|mm|inch)\b/giu,
  // Prices and budgets.
  /(?:₹|rs\.?|inr)\s?\d[\d,]*/giu,
  /(?<![A-Za-z0-9-])\d[\d,]*\s?(?:rs\.?|rupees?|rupaye|rupay|₹|\/-)(?![A-Za-z0-9])/giu,
  /\b(?:under|below|upto|up to|within|budget|max|maximum|around|about)\s+(?:₹|rs\.?)?\s?\d[\d,]*/giu,
  // A vehicle class word that carries a digit ("4wheeler").
  /\b\d\s?(?:wheeler|wheelers|w)\b/giu,
];

const toAscii = (text: string): string =>
  text.replace(/[०-९]/gu, (d) => String(DEVANAGARI_DIGITS.indexOf(d))).normalize('NFKC');

export function partNumberCandidates(text: string): PartCandidates {
  let rest = ` ${stripPersonalIds(toAscii(text.slice(0, 300)))} `;
  for (const re of CUT) rest = rest.replace(re, ' ');
  const tokens = rest.split(/\s+/u).filter((t) => t !== '');
  const numbers: string[] = [];
  const skus: string[] = [];
  tokens.forEach((raw, i) => {
    const token = raw.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/gu, '');
    if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/u.test(token)) return;
    const c = compactAlnum(token);
    const afterPartWord = PART_WORD.test((tokens[i - 1] ?? '').replace(/[^\p{L}]/gu, ''));
    const hasLetter = /[A-Z]/u.test(c);
    const hasDigit = /\d/u.test(c);
    let ok = false;
    if (hasLetter && hasDigit) ok = c.length >= 4 && c.length <= 40;
    else if (!hasLetter && hasDigit && /^\d+$/u.test(token.replaceAll(/[-.]/gu, ''))) {
      const year = c.length === 4 && Number(c) >= 1950 && Number(c) <= 2099;
      if (c.length === 6) ok = afterPartWord;
      else if (year) ok = afterPartWord;
      else ok = c.length >= 4 && c.length <= 9;
    }
    if (!ok || numbers.includes(c) || numbers.length >= MAX) return;
    numbers.push(c);
    if (token.length >= 3 && token.length <= 60) skus.push(token.toUpperCase());
  });
  return { numbers, skus };
}

/** A phone number standing alone ("9876543210", "+91 98765 43210", "98765 43210"): never a part, never looked up. */
const PURE_PHONE = /^(?:\+?91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}$/u;

/**
 * A phone number or an Aadhaar-style run in any form is never a lookup: 12 digits in a row, a country-code phone, a phone with
 * a scheme (`tel:`, `wa.me/`, `whatsapp`) or with letters glued to it ("ph9876543210"). Review 2026-12-16.
 */
const PHONE_WORDS = /https?|tel|wa\.me|whatsapp|mobile|mob|phone|ph|call|contact|number|num|no|text|hi/gu;
function phoneLike(raw: string): boolean {
  const letters = raw
    .toLowerCase()
    .replace(PHONE_WORDS, '')
    .replace(/[^a-z]/gu, '');
  const digits = raw.replace(/\?.*$/u, '').replace(/\D/gu, '');
  // A phone is written as one run or in at most three groups (9876543210, 98765 43210, 9876-5432-10); a tyre code such as
  // 928-405-70-20 has four.
  const groups = raw.replace(/\?.*$/u, '').match(/\d+/gu)?.length ?? 0;
  return (
    letters === '' &&
    groups <= 3 &&
    (/^(?:91)?[6-9]\d{9}$/u.test(digits) || /^\d{12}$/u.test(raw.replace(/\D*$|^\D*/gu, '')))
  );
}

/**
 * Tokens of the message that look like a personal id (a PAN, an IFSC, a long digit run, grouped digits) and would be stripped,
 * but may be a real catalogue code ("EXIDE1234A", "TATA0GREEN1", "EXD1234567890", the tyre code "928-405-70-20"). They are
 * offered to the catalogue's exact lookup first (`confirmedCodes`); what the catalogue does not know stays stripped. A phone
 * number on its own, an e-mail and a UPI id are never offered. At most three tokens, so a message cannot cause many lookups.
 */
export function personalIdTokens(text: string): string[] {
  const out: string[] = [];
  for (const raw of toAscii(text.slice(0, 300)).split(/\s+/u)) {
    const token = raw.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/gu, '');
    if (
      token.length < 5 ||
      token.length > 40 ||
      token.includes('@') ||
      PURE_PHONE.test(token) ||
      phoneLike(raw)
    )
      continue;
    if (stripPersonalIds(token).trim() !== token) out.push(token);
    if (out.length >= 3) break;
  }
  return out;
}
