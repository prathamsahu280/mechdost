import type { GarageDto, PartHealthDto } from '@mechdost/shared/garage';
import { PART_STATUS_GOOD_MIN, STALE_DAYS } from '@mechdost/shared/garage';
import type { GarageAiUpsellNoteDto, QuoteVerdict } from '@mechdost/shared/garage-ai-tools';
import type { TypicalPrice } from '@mechdost/db/repo';
import { maskNumbers } from './mask';

/**
 * The decisions of the second batch of My Garage AI, all in CODE (founder 2026-11-29: "the model only phrases").
 * Pure functions over plain data, so each rule has a unit test and no model can change a verdict.
 */

const DAY_MS = 86_400_000;
const daysBetween = (fromIso: string, toIso: string) =>
  Math.round(
    (Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`) - Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`)) /
      DAY_MS,
  );

/** A service entry this recent (days) or this close (km) to the odometer counts as "done recently". */
export const RECENT_DAYS = 90;
export const RECENT_KM = 1_500;
/** "Not due yet" needs at least this many km left to the maker's replace-by mark and 45 days to its date. */
export const NOT_DUE_MIN_KM = 1_500;
export const NOT_DUE_MIN_DAYS = 45;

const words = (s: string) => s.toLowerCase();

function mentions(text: string, part: PartHealthDto): boolean {
  const t = words(text);
  return t.includes(words(part.nameEn)) || t.includes(part.code.replace(/_/g, ' '));
}

/**
 * Notes about ONE quoted line that maps to a catalogue part, each citing the record it comes from. Neutral facts,
 * never a verdict. Safety-critical parts (brakes, tyres) get only "done recently": a note must never talk a customer
 * out of a safety job on the strength of an old check.
 */
export function upsellNotes(partCode: string | null, g: GarageDto, today: string): GarageAiUpsellNoteDto[] {
  if (!partCode) return [];
  const part = g.parts.find((p) => p.code === partCode);
  if (!part) return [];
  const odo = g.vehicle.odometerKm;
  const notes: GarageAiUpsellNoteDto[] = [];

  const recent = g.history.find((h) => {
    const named = mentions(h.title, part) || h.items.some((i) => mentions(i.name, part));
    if (!named) return false;
    const days = daysBetween(h.date, today);
    const km = odo !== null && h.km !== null ? odo - h.km : null;
    return (days >= 0 && days <= RECENT_DAYS) || (km !== null && km >= 0 && km <= RECENT_KM);
  });
  if (recent) {
    notes.push({
      reason: 'recently_done',
      partCode,
      recordId: recent.id,
      params: {
        kmAgo: odo !== null && recent.km !== null && odo >= recent.km ? odo - recent.km : null,
        daysAgo: Math.max(0, daysBetween(recent.date, today)),
        lifeLeftPct: null,
        kmLeft: null,
      },
    });
  }
  if (part.safetyCritical) return notes;

  if (
    part.checkId !== null &&
    part.lastCheckedAt !== null &&
    part.lifeLeftPct !== null &&
    part.lifeLeftPct >= PART_STATUS_GOOD_MIN &&
    daysBetween(part.lastCheckedAt, today) <= STALE_DAYS
  ) {
    notes.push({
      reason: 'checked_good',
      partCode,
      recordId: part.checkId,
      params: {
        kmAgo: null,
        daysAgo: daysBetween(part.lastCheckedAt, today),
        lifeLeftPct: part.lifeLeftPct,
        kmLeft: null,
      },
    });
  }
  const dueKm = part.replaceBy.km;
  if (
    dueKm !== null &&
    odo !== null &&
    dueKm - odo >= NOT_DUE_MIN_KM &&
    (part.replaceBy.date === null || daysBetween(today, part.replaceBy.date) >= NOT_DUE_MIN_DAYS) &&
    part.status !== 'due' &&
    part.status !== 'watch'
  ) {
    notes.push({
      reason: 'not_due_yet',
      partCode,
      recordId: `odometer:${g.vehicle.id}`,
      params: { kmAgo: null, daysAgo: null, lifeLeftPct: null, kmLeft: dueKm - odo },
    });
  }
  return notes.slice(0, 4);
}

/** Most pages of a quote PDF we read (a workshop estimate is one or two pages). */
export const PDF_MAX_PAGES = 3;

/**
 * Largest quote PDF we read (security review round 3, 2026-11-29): the byte size, not our page count, bounds the cost.
 * A one to three page quote is a few tens of KB; 400 KB leaves room for a logo or a scanned page. The page count is
 * only a refusal rule (a regex can be fooled by comments or hidden objects), never what the budget is based on.
 */
export const PDF_MAX_BYTES = 400 * 1024;

/**
 * Pages of a PDF, or `null` = refuse (security review 2026-11-29: a regex count can be fooled, because a PDF reader and
 * a regex disagree about objects hidden in streams, updates and name escapes). No PDF library is added; instead only a
 * plain, single-revision PDF is accepted, so the file has one reading:
 *  - refused: object streams (`/ObjStm`), cross-reference streams (`/XRef`), incremental updates (`/Prev`, more
 *    than one `%%EOF`), encryption, embedded files, JavaScript / launch actions, and hex-escaped names (`#xx`);
 *  - the page objects (`/Type /Page`) must be at least one, and agree with the page tree's `/Count` when it has one.
 * A Word or browser "save as PDF" of a one- or two-page quote fits; anything cleverer is refused with "send a photo".
 * The model itself is also billed per page it really reads, and the budget is settled with that actual usage.
 */
export function countPdfPages(pdf: Uint8Array): number | null {
  const text = Buffer.from(pdf).toString('latin1');
  if (!text.startsWith('%PDF-')) return null;
  if (
    /\/(ObjStm|XRef|Prev|Encrypt|EmbeddedFile|JavaScript|JS|Launch|AcroForm|OpenAction)(?![A-Za-z])/.test(
      text,
    )
  )
    return null;
  if (/\/[A-Za-z]*#[0-9A-Fa-f]{2}/.test(text)) return null;
  if ((text.match(/%%EOF/g)?.length ?? 0) !== 1) return null;
  const objects = text.match(/\/Type\s*\/Page(?![A-Za-z])/g)?.length ?? 0;
  if (objects < 1) return null;
  const counts = [...text.matchAll(/\/Count\s+(\d{1,5})(?!\d)/g)].map((m) => Number(m[1]));
  if (counts.length > 1) return null; // one page tree only
  if (counts.length === 1 && counts[0] !== objects) return null; // the readings disagree: do not guess
  return objects;
}

/** Tolerance around the typical range before a line is called above or below it. */
export const PRICE_TOLERANCE_PCT = 10;

/** The verdict is computed here from data, never by a model. `typical` is null unless enough comparable jobs exist. */
export function compareUnitPrice(
  unitPaise: number | null,
  typical: TypicalPrice | undefined,
): { verdict: QuoteVerdict; typical: TypicalPrice | null } {
  if (!typical) return { verdict: 'not_enough_data', typical: null };
  if (unitPaise === null) return { verdict: 'no_price', typical };
  const high = Math.round((typical.highPaise * (100 + PRICE_TOLERANCE_PCT)) / 100);
  const low = Math.round((typical.lowPaise * (100 - PRICE_TOLERANCE_PCT)) / 100);
  if (unitPaise > high) return { verdict: 'above', typical };
  if (unitPaise < low) return { verdict: 'below', typical };
  return { verdict: 'within', typical };
}

/** A rupee figure a model read, as whole paise: integers 1..100,000 rupees only; anything else is "no price". */
export function rupeesToPaise(rupees: number | null): number | null {
  if (rupees === null || !Number.isFinite(rupees)) return null;
  const r = Math.round(rupees);
  return r >= 1 && r <= 100_000 ? r * 100 : null;
}

/** One quoted line's unit price in paise from what the model read (unit price first, else total / qty). */
export function unitPaiseOf(line: {
  qty: number;
  unit_price_rupees: number | null;
  line_total_rupees: number | null;
}): number | null {
  const unit = rupeesToPaise(line.unit_price_rupees);
  if (unit !== null) return unit;
  const total = rupeesToPaise(line.line_total_rupees);
  return total === null ? null : Math.round(total / clampQty(line.qty));
}

export const clampQty = (q: number) => (Number.isFinite(q) ? Math.min(99, Math.max(1, Math.round(q))) : 1);

/** A description from a model or a workshop: one line, no delimiters, numbers masked, at most 80 characters. */
export function cleanLine(text: string): string {
  return maskNumbers(
    text
      .replace(/[\p{Cc}\p{Cf}]+/gu, ' ')
      .replace(/<<<|>>>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  )
    .slice(0, 80)
    .trim();
}

/** Work that is due or overdue, from the garage's own reminders and part statuses (names by code, in `lang`). */
export function dueParts(g: GarageDto, lang: 'en' | 'hi'): { code: string; name: string }[] {
  const codes = new Set<string>();
  for (const r of g.reminders) if (r.kind === 'part' && r.status !== 'upcoming') codes.add(r.refCode);
  for (const p of g.parts) if (p.status === 'due') codes.add(p.code);
  const out: { code: string; name: string }[] = [];
  for (const c of codes) {
    const p = g.parts.find((x) => x.code === c);
    if (p) out.push({ code: c, name: lang === 'hi' ? p.nameHi : p.nameEn });
  }
  return out.slice(0, 8);
}

// [[name]], not {{name}}: the web build parses every locale string as ICU, where "{{" is malformed (CI 2026-11-29).
const PLACEHOLDER = /\[\[(\w+)\]\]/g;

/**
 * A reworded template is accepted only when it keeps exactly the placeholders of the template (each once, no extra),
 * adds no digit, link or currency sign, and stays short. Otherwise the plain template is used.
 */
export function rewordIsSafe(template: string, reworded: string): boolean {
  if (reworded.length < 10 || reworded.length > 600) return false;
  if (/\d|https?:|www\.|₹|\brs\b|\binr\b|@/i.test(reworded)) return false;
  const want = [...template.matchAll(PLACEHOLDER)].map((m) => m[1] ?? '').sort();
  const got = [...reworded.matchAll(PLACEHOLDER)].map((m) => m[1] ?? '').sort();
  return want.length === got.length && want.every((w, i) => w === got[i]);
}

/** Fill placeholders from fields only (names are trimmed single words, work is a plain list). */
export function fillTemplate(template: string, values: Record<string, string>): string {
  return template
    .replace(PLACEHOLDER, (_m, key: string) => values[key] ?? '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
