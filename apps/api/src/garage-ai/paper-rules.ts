/**
 * Validators for what the paper reader says (research how-to 2.2, decision 2026-11-29), all deterministic and run AFTER
 * the model: the model reads, code decides what is plausible. A paper that fails a check is never rejected: the field is
 * returned empty and listed for the person to look at (the result is a draft they confirm, nothing is saved).
 *
 * UNVERIFIED against the gazette (flagged in the research): the state / UT code list, the licence number shape and the
 * long-term insurance spans. They only ever ask the customer to check a field, so a wrong entry costs a second look.
 */

/** State and union territory registration codes (`OR` is the old Odisha code, `DN` merged into `DD`). */
export const STATE_UT_CODES: ReadonlySet<string> = new Set(
  'AN AP AR AS BR CG CH DD DL DN GA GJ HP HR JH JK KA KL LA LD MH ML MN MP MZ NL OD OR PB PY RJ SK TN TR TS UK UP WB'.split(
    ' ',
  ),
);

// What an OCR confuses; used only when the plain reading is not a valid shape.
const TO_DIGIT: Record<string, string> = { O: '0', I: '1', S: '5', B: '8', Z: '2' };
const TO_LETTER: Record<string, string> = { '0': 'O', '1': 'I', '5': 'S', '8': 'B', '2': 'Z' };

const isDigit = (c: string) => c >= '0' && c <= '9';
const isLetter = (c: string) => c >= 'A' && c <= 'Z';

/** Fit `compact` to a template of character classes (`L` letter, `D` digit), mapping the usual confusions. */
function fit(compact: string, template: string): string | null {
  if (compact.length !== template.length) return null;
  let out = '';
  for (const [i, want] of Array.from(template).entries()) {
    const c = compact[i] ?? '';
    if (want === 'D') {
      if (isDigit(c)) out += c;
      else if (TO_DIGIT[c]) out += TO_DIGIT[c];
      else return null;
    } else if (isLetter(c)) out += c;
    else if (TO_LETTER[c]) out += TO_LETTER[c];
    else return null;
  }
  return out;
}

/**
 * A registration number as printed, normalised (upper case, no spaces or hyphens), or `null` when it is not a valid
 * shape: standard `SS RR [A-Z]{0,3} NNNN` with a real state / UT code, or the BH series `YY BH NNNN XX`.
 */
export function normaliseRegistration(printed: string | null | undefined): string | null {
  if (!printed) return null;
  const compact = printed.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (compact.length < 6 || compact.length > 11) return null;
  if (/^\d{2}BH\d{4}[A-Z]{2}$/.test(compact)) return compact;
  const bh = fit(compact, 'DDLLDDDDLL');
  if (bh?.slice(2, 4) === 'BH') return bh;
  if (/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}$/.test(compact) && STATE_UT_CODES.has(compact.slice(0, 2)))
    return compact;
  // Confusions: a four-digit serial (what a plate carries), as few changed characters as possible, at most two.
  let best: { value: string; changes: number } | null = null;
  for (const rto of [2, 1])
    for (let series = 0; series <= 3; series++) {
      const mapped = fit(compact, `LL${'D'.repeat(rto)}${'L'.repeat(series)}DDDD`);
      if (!mapped || !STATE_UT_CODES.has(mapped.slice(0, 2))) continue;
      const changes = Array.from(mapped).filter((c, i) => c !== compact[i]).length;
      if (changes <= 2 && (best === null || changes < best.changes)) best = { value: mapped, changes };
    }
  return best?.value ?? null;
}

/** Whole days from `fromIso` to `toIso` (calendar dates). */
export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000);
}

/**
 * Whether the validity span is plausible for the paper (the printed dates are always trusted over a rule: a span that is
 * only unusual is returned to the customer to confirm, never silently corrected):
 *  - insurance: up to one year and a month; a longer span (long-term cover) is for the customer to confirm;
 *  - PUC: 3 months to 3 years (the 2026 rule change is secondary-press only, so the printed dates are what counts);
 *  - driving licence: at most 40 years from issue;
 *  - other papers: any span the date checks already accept.
 */
export function spanPlausible(kind: string, validFrom: string, validUntil: string): boolean {
  const days = daysBetween(validFrom, validUntil);
  if (days <= 0) return false;
  if (kind === 'insurance') return days <= 365 + 31;
  if (kind === 'puc') return days >= 80 && days <= 3 * 365 + 31;
  if (kind === 'driving_licence') return days <= 40 * 366;
  return true;
}

/**
 * Whether a paper number has a believable shape for its kind. Insurers have no standard policy number, so insurance only
 * needs 6 to 30 letters, digits and `/ -`; a driving-licence number is 2 letters and 13 digits once spaces and hyphens
 * are gone. Other kinds are not checked (`true`).
 */
export function numberPlausible(kind: string, printed: string | null | undefined): boolean {
  if (!printed) return true;
  if (kind === 'insurance') return /^[A-Za-z0-9/ -]{6,30}$/.test(printed.trim());
  if (kind === 'driving_licence') return /^[A-Z]{2}\d{13}$/.test(printed.toUpperCase().replace(/[\s-]/g, ''));
  return true;
}
