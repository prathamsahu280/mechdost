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
// A number-like run: starts at a digit (optionally after a short letter prefix such as CG or POL-) and continues
// through letters and digits, and through spaces, dots, slashes or hyphens when a digit follows them.
const NUMBER = String.raw`(?:[A-Za-z]{1,4}[/-]?)?\d(?:[A-Za-z0-9]|[\s/.-](?=\d))*`;
const TOKEN = new RegExp(String.raw`(?<![A-Za-z0-9])(?:(${DATE})(?![A-Za-z0-9])|(${NUMBER}))`, 'g');

/**
 * Replace every long number in free text (policy, registration, chassis, phone, licence, Aadhaar-shaped numbers,
 * also when split by spaces, dots, slashes or hyphens) by `••••` and its last four characters. A run counts as a
 * number when it has at least 9 letters or digits and at least 6 digits; dates, odometer readings ("24,100 km") and
 * model names ("Activa 125") are kept.
 */
export function maskNumbers(text: string): string {
  return text.replace(TOKEN, (match: string, date: string | undefined) => {
    if (date) return match;
    // The run may have swallowed a trailing separator.
    const token = match.replace(/[\s/.-]+$/, '');
    const trailing = match.slice(token.length);
    const compact = token.replace(/[^A-Za-z0-9]/g, '');
    const digits = compact.replace(/\D/g, '').length;
    if (compact.length < 9 || digits < 6) return match;
    return `••••${last4(token) ?? ''}${trailing}`;
  });
}

// Twelve digits in groups of four, with optional spaces, dots or dashes: the shape of an Aadhaar number.
const AADHAAR_SHAPE = /(?<!\d)\d{4}[\s.-]?\d{4}[\s.-]?\d{4}(?!\d)/;

export function looksLikeAadhaar(text: string | null | undefined): boolean {
  return !!text && AADHAAR_SHAPE.test(text);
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
