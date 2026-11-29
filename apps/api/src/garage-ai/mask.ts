/**
 * Masking done in CODE, never left to a prompt (docs/research/my-garage-ai-features.md section 2): a model reply or a
 * record text is cut down before it is shown, stored or sent on. Only the last four characters of a number survive.
 * It runs on what goes TO the model and on everything that comes BACK from it.
 */

/** The last four letters or digits of a number (spaces, dashes and case ignored), or `null` when there are none. */
export function last4(value: string | null | undefined): string | null {
  if (!value) return null;
  const clean = value.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return clean.length === 0 ? null : clean.slice(-4);
}

// Dates are kept as they are: 2026-12-03, 03/12/2026, 03.12.2026.
const DATE = String.raw`\d{4}-\d{2}-\d{2}|\d{1,2}[/.]\d{1,2}[/.]\d{4}`;
// Indian registration: 2 letters, 1-2 digits, 1-3 letters, 4 digits (MH12AB1234, CG 04 AB 1234, cg-04-ab-1234).
// Spaces are allowed only in capitals, so "on 22 Dec 2026" is never read as a registration.
const REG = String.raw`[A-Z]{2}[\s-]?\d{1,2}[\s-]?[A-Z]{1,3}[\s-]?\d{4}|[A-Za-z]{2}-?\d{1,2}-?[A-Za-z]{1,3}-?\d{4}`;
// PAN: 5 capitals, 4 digits, 1 capital.
const PAN = String.raw`[A-Z]{5}\d{4}[A-Z]`;
// A number-like run: starts at a digit (optionally after a short letter prefix such as CG or POL-) and continues
// through letters and digits, and through spaces, dots, slashes or hyphens when a digit follows them.
const NUMBER = String.raw`(?:[A-Za-z]{1,4}[/-]?)?\d(?:[A-Za-z0-9]|[\s/.-](?=\d))*`;
// Catch-all: any letters-and-digits token (joined by dots, slashes or hyphens) whatever its letter prefix.
const ANY = String.raw`[A-Za-z0-9]+(?:[./-][A-Za-z0-9]+)*`;
const TOKEN = new RegExp(
  String.raw`(?<![A-Za-z0-9])(?:(${DATE})(?![A-Za-z0-9])|(?:${REG}|${PAN})(?![A-Za-z0-9])|(${NUMBER})|(${ANY}))`,
  'g',
);
const MONEY_BEFORE = /(?:₹|\bRs\.?|\bINR)\s*$/i;

/**
 * Replace every long number in free text (policy, registration, PAN, chassis, phone, licence, Aadhaar-shaped numbers,
 * also when split by spaces, dots, slashes or hyphens) by `••••` and its last four characters. A run counts as a
 * number when it has at least 9 letters or digits and a digit (6 digits for runs that may contain spaces); an Indian
 * registration or PAN shape always counts. Dates, money (₹28,400), odometer readings ("24,100 km") and model names
 * ("Activa 125") are kept.
 */
export function maskNumbers(text: string): string {
  return text.replace(
    TOKEN,
    (
      match: string,
      date: string | undefined,
      spaced: string | undefined,
      any: string | undefined,
      offset: number,
    ) => {
      if (date) return match;
      if (MONEY_BEFORE.test(text.slice(0, offset))) return match;
      // The run may have swallowed a trailing separator.
      const token = match.replace(/[\s/.-]+$/, '');
      const trailing = match.slice(token.length);
      const compact = token.replace(/[^A-Za-z0-9]/g, '');
      const digits = compact.replace(/\D/g, '').length;
      const isShape = spaced === undefined && any === undefined; // a registration or PAN
      if (!isShape && !(compact.length >= 9 && digits >= (any === undefined ? 6 : 1))) return match;
      return `••••${last4(token) ?? ''}${trailing}`;
    },
  );
}

// Twelve digits in groups of four, with optional spaces, dots or dashes: the shape of an Aadhaar number.
const AADHAAR_SHAPE = /(?<!\d)\d{4}[\s.-]?\d{4}[\s.-]?\d{4}(?!\d)/;

export function looksLikeAadhaar(text: string | null | undefined): boolean {
  return !!text && AADHAAR_SHAPE.test(text);
}

/** Devanagari digits to ASCII; the Indian and Western thousands commas (`1,20,000`, `24,100`) removed. */
export function normaliseDigits(text: string): string {
  return text.replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d))).replace(/(?<=\d),(?=\d)/g, '');
}

/** `YYYY-MM-DD` that is a real calendar date between 1990 and 40 years from `now`; else `null`. */
export function validIsoDate(value: string | null | undefined, now: Date): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  if (y < 1990 || y > now.getUTCFullYear() + 40) return null;
  return value;
}
