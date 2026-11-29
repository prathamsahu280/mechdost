import { createHash } from 'node:crypto';
import type { GarageAiAnswerDto, GarageAiLocaleCode, GarageAiSummaryDto } from '@mechdost/shared/garage-ai';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { maskNumbers, normaliseDigits } from './mask';
import type { RawAnswerDto, RawSummaryDto } from './provider';
import type { PromptRecord } from './prompts';
import type { GarageRecord } from './records';

/** Most records sent to the model; newest first. Keeps the prompt (and its cost) bounded. */
export const MAX_PROMPT_RECORDS = 60;

/** Records as the model sees them (short refs, numbers masked) and the map back to the real ids. */
export interface GroundingSet {
  prompt: PromptRecord[];
  byRef: Map<string, GarageRecord>;
}

export function groundingSet(records: readonly GarageRecord[]): GroundingSet {
  const sorted = [...records].sort(
    (a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.id.localeCompare(b.id),
  );
  const used = sorted.slice(0, MAX_PROMPT_RECORDS);
  const byRef = new Map<string, GarageRecord>();
  const prompt = used.map((r, i): PromptRecord => {
    const ref = `R${i + 1}`;
    byRef.set(ref, r);
    return { ref, kind: r.kind, date: r.date, text: maskNumbers(r.text).slice(0, 300) };
  });
  return { prompt, byRef };
}

/** Same records, same hash: the summary cache key (a changed record changes it, so nothing is ever stale). */
export function recordsHash(records: readonly GarageRecord[]): string {
  const canonical = [...records]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((r) => [r.id, r.kind, r.date, r.text]);
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex').slice(0, 32);
}

/** The real ids behind the refs the model cited; refs that do not exist are dropped, duplicates collapse. */
export function citedIds(refs: readonly string[], set: GroundingSet): string[] {
  const out = new Set<string>();
  for (const ref of refs) {
    const record = set.byRef.get(ref.trim().toUpperCase());
    if (record) out.add(record.id);
  }
  return [...out].slice(0, 8);
}

/**
 * Keep only sentences that cite at least one real record. A sentence without a valid citation is dropped by the
 * server, whatever the model did (the guarantee is here, not in the prompt).
 */
export function groundSummary(
  raw: RawSummaryDto,
  set: GroundingSet,
  locale: GarageAiLocaleCode,
): Omit<GarageAiSummaryDto, 'cached'> {
  const sentences = raw.sentences
    .map((s) => ({ text: maskNumbers(s.text.trim()).slice(0, 280), recordIds: citedIds(s.record_ids, set) }))
    .filter((s) => s.text.length > 0 && s.recordIds.length > 0)
    .slice(0, 8);
  return {
    aiGenerated: true,
    status: sentences.length > 0 ? 'ok' : 'not_grounded',
    locale,
    sentences,
  };
}

const FIXED = { en: en.garageAi, hi: hi.garageAi } as const;

export const fixedAnswer = {
  notInRecords: (locale: GarageAiLocaleCode): GarageAiAnswerDto => ({
    aiGenerated: true,
    status: 'not_in_records',
    answer: FIXED[locale].notFound,
    citedRecordIds: [],
    suggestInspection: false,
  }),
  diagnosis: (locale: GarageAiLocaleCode): GarageAiAnswerDto => ({
    aiGenerated: true,
    status: 'refused_diagnosis',
    answer: FIXED[locale].refusedDiagnosis,
    citedRecordIds: [],
    suggestInspection: true,
  }),
};

// ── The answer check (research how-to 6.2 option B, decision 2026-11-29) ─────────────────────────────────────────

const MONTHS = [
  ['january', 'jan', 'जनवरी'],
  ['february', 'feb', 'फरवरी', 'फ़रवरी'],
  ['march', 'mar', 'मार्च'],
  ['april', 'apr', 'अप्रैल'],
  ['may', 'मई'],
  ['june', 'jun', 'जून'],
  ['july', 'jul', 'जुलाई'],
  ['august', 'aug', 'अगस्त'],
  ['september', 'sept', 'sep', 'सितंबर', 'सितम्बर'],
  ['october', 'oct', 'अक्टूबर'],
  ['november', 'nov', 'नवंबर', 'नवम्बर'],
  ['december', 'dec', 'दिसंबर', 'दिसम्बर'],
] as const;
const monthNumber = (word: string): number | null => {
  const w = word.toLowerCase().replace(/\.$/, '');
  const i = MONTHS.findIndex((names) => (names as readonly string[]).includes(w));
  return i < 0 ? null : i + 1;
};
const MONTH_WORDS = MONTHS.flat()
  .sort((a, b) => b.length - a.length)
  .join('|');

export { normaliseDigits };

const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (y: number, m: number, d: number): string | null => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d
    ? `${String(y)}-${pad(m)}-${pad(d)}`
    : null;
};

/** Calendar dates written in the usual ways, as ISO strings, and the text left over once they are cut out. */
export function datesIn(input: string): { dates: string[]; rest: string } {
  const text = normaliseDigits(input);
  const dates: string[] = [];
  const take = (re: RegExp, toIso: (m: string[]) => string | null, from: string) =>
    from.replace(re, (match: string, ...groups: unknown[]) => {
      // The groups are followed by the match offset and the whole string: keep only the capture groups.
      const m = [match, ...(groups.slice(0, -2) as string[])];
      const iso = toIso(m);
      if (iso) dates.push(iso);
      return iso ? ' ' : match;
    });
  const edge = String.raw`(?<![\p{L}\d])`;
  const end = String.raw`(?![\p{L}\d])`;
  let rest = text;
  rest = take(
    new RegExp(`${edge}(\\d{4})-(\\d{2})-(\\d{2})${end}`, 'gu'),
    (m) => isoOf(Number(m[1]), Number(m[2]), Number(m[3])),
    rest,
  );
  rest = take(
    new RegExp(`${edge}(\\d{1,2})[/.-](\\d{1,2})[/.-](\\d{4})${end}`, 'gu'),
    (m) => isoOf(Number(m[3]), Number(m[2]), Number(m[1])),
    rest,
  );
  rest = take(
    new RegExp(`${edge}(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_WORDS})\\.?,?\\s+(\\d{4})${end}`, 'giu'),
    (m) => {
      const mo = monthNumber(m[2] ?? '');
      return mo === null ? null : isoOf(Number(m[3]), mo, Number(m[1]));
    },
    rest,
  );
  rest = take(
    new RegExp(`${edge}(${MONTH_WORDS})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})${end}`, 'giu'),
    (m) => {
      const mo = monthNumber(m[1] ?? '');
      return mo === null ? null : isoOf(Number(m[3]), mo, Number(m[2]));
    },
    rest,
  );
  return { dates, rest };
}

/** Plain numbers in text (masked fragments like `••••4821` are not claims and are skipped). */
export function numbersIn(input: string): number[] {
  const text = normaliseDigits(input).replace(/••••[A-Za-z0-9]*/g, ' ');
  return [...text.matchAll(/(?<![\d.])\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
}

const dayNumber = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);

/**
 * Every number and date a cited record can honestly support, computed by code (never by the model): the numbers and
 * dates written in the records, their year / month / day parts, differences and sums of those numbers, the days between
 * two of the record dates and between a record date and today. An answer that states anything else is refused.
 */
export function allowedFacts(
  cited: readonly { date: string | null; text: string }[],
  today: string | undefined,
): { numbers: Set<number>; dates: Set<string> } {
  const dates = new Set<string>();
  const base: number[] = [];
  for (const r of cited) {
    const found = datesIn(r.text);
    for (const d of found.dates) dates.add(d);
    base.push(...numbersIn(found.rest));
    if (r.date) dates.add(r.date);
  }
  const numbers = new Set<number>(base);
  for (const d of dates) {
    const [y, m, day] = d.split('-').map(Number) as [number, number, number];
    for (const part of [y, m, day]) numbers.add(part);
  }
  const list = [...new Set(base)].slice(0, 40);
  for (const [i, a] of list.entries()) {
    for (const b of list.slice(i + 1)) {
      numbers.add(Math.abs(a - b));
      numbers.add(a + b);
    }
  }
  if (list.length > 2) numbers.add(list.reduce((sum, n) => sum + n, 0));
  const days = [...dates].map(dayNumber);
  if (today) days.push(dayNumber(today));
  const sortedDays = days.slice(0, 40);
  for (const [i, a] of sortedDays.entries())
    for (const b of sortedDays.slice(i + 1)) numbers.add(Math.abs(a - b));
  return { numbers, dates };
}

/** Whether every date and number the answer states is supported by the cited records (see {@link allowedFacts}). */
export function answerFactsSupported(
  answer: string,
  cited: readonly { date: string | null; text: string }[],
  today?: string,
): boolean {
  const allowed = allowedFacts(cited, today);
  const stated = datesIn(answer);
  if (stated.dates.some((d) => !allowed.dates.has(d))) return false;
  return numbersIn(stated.rest).every((n) => allowed.numbers.has(n));
}

const squash = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Citations whose quote is a verbatim piece of the record the model was shown (its masked text, or its date). Any
 * citation that names a record that does not exist, or whose quote is not in that record, makes the whole answer
 * untrustworthy: `null`. At most eight records.
 */
export function verifiedCitations(
  citations: RawAnswerDto['citations'],
  set: GroundingSet,
): PromptRecord[] | null {
  if (citations.length === 0) return null;
  const used = new Map<string, PromptRecord>();
  for (const c of citations) {
    const ref = c.record_id.trim().toUpperCase();
    const prompt = set.prompt.find((p) => p.ref === ref);
    const quote = squash(c.quote);
    if (!prompt || quote.length < 3) return null;
    const inText = squash(prompt.text).includes(quote);
    const inDate = prompt.date?.toLowerCase().includes(quote) ?? false;
    if (!inText && !inDate) return null;
    used.set(prompt.ref, prompt);
  }
  return used.size > 8 ? null : [...used.values()];
}

/**
 * Accept the model's answer only when ALL of this holds, checked in code: it says it is answerable; every citation names
 * a real record and carries a quote that is verbatim in that record; every number and date in the answer appears in
 * (or is computed by code from) the cited records. Anything else is the fixed "I can't find that in your records"
 * answer; a diagnosis question gets the fixed inspection suggestion. `today` (IST date) lets "in 12 days" be checked.
 */
export function groundAnswer(
  raw: RawAnswerDto,
  set: GroundingSet,
  locale: GarageAiLocaleCode,
  today?: string,
): GarageAiAnswerDto {
  if (raw.refusal === 'diagnosis') return fixedAnswer.diagnosis(locale);
  const text = maskNumbers(raw.answer.trim()).slice(0, 600);
  if (raw.refusal !== 'none' || !raw.answerable || text.length === 0) return fixedAnswer.notInRecords(locale);
  const cited = verifiedCitations(raw.citations, set);
  if (!cited || !answerFactsSupported(text, cited, today)) return fixedAnswer.notInRecords(locale);
  const ids = citedIds(
    cited.map((c) => c.ref),
    set,
  );
  return {
    aiGenerated: true,
    status: 'answered',
    answer: text,
    citedRecordIds: ids,
    suggestInspection: false,
  };
}
