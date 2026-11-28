/**
 * Masking done in CODE, never left to a prompt (docs/research/my-garage-ai-features.md section 2): a model reply or a
 * record text is cut down before it is shown, stored or sent on. Only the last four characters of a number survive.
 */

/** The last four letters or digits of a number (spaces, dashes and case ignored), or `null` when there are none. */
export function last4(value: string | null | undefined): string | null {
  if (!value) return null;
  const clean = value.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return clean.length === 0 ? null : clean.slice(-4);
}

// A number-like token: 9 or more letters/digits (joined by - or /) with at least one digit.
const NUMBER_TOKEN = /(?<![A-Za-z0-9])(?=[A-Za-z0-9/-]*\d)[A-Za-z0-9][A-Za-z0-9/-]{8,}(?![A-Za-z0-9])/g;

/**
 * Replace every long number in free text (policy, registration, chassis, phone, licence numbers) by `••••` and its
 * last four characters. Dates (`2026-11-29` is 10 characters but its parts are short) are kept by the date check.
 */
export function maskNumbers(text: string): string {
  return text.replace(NUMBER_TOKEN, (token) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(token)) return token;
    return `••••${last4(token) ?? ''}`;
  });
}

// Twelve digits in groups of four, with optional spaces or dashes: the shape of an Aadhaar number.
const AADHAAR_SHAPE = /(?<!\d)\d{4}[\s-]?\d{4}[\s-]?\d{4}(?!\d)/;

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
