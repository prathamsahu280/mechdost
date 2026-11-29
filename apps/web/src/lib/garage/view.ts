import {
  BUCKET_LIFE_PCT,
  PAPER_KINDS,
  PAPER_LEAD_DAYS as SHARED_LEAD_DAYS,
} from '@mechdost/shared/garage/codes';
import type {
  GarageVehicleDto,
  GarageCostDto,
  HealthScoreDto,
  PaperDto,
  PaperKind,
  PaperStatus,
  PartHealthDto,
  PartStatus,
  ServiceLogDto,
} from './types';

/** Pure view helpers for My Garage: no React, no clock except what is passed in (design 2026-11-29). */
const DAY_MS = 86_400_000;

/** Whole days from a date (YYYY-MM-DD or ISO) to `now`; 0 for today. */
export function daysSince(date: string, now: Date = new Date()): number {
  const day = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return Math.max(0, Math.round((day(now) - day(new Date(date))) / DAY_MS));
}

/** "•••• 4821": only the last four characters are ever shown (and printed). */
export function maskedNumber(last4: string | null): string | null {
  return last4 ? `•••• ${last4}` : null;
}

export type PartFilter = 'all' | 'due' | 'watch' | 'good' | 'not_checked';
export const PART_FILTERS: readonly PartFilter[] = ['all', 'due', 'watch', 'good', 'not_checked'];

export function partCounts(parts: readonly PartHealthDto[]): Record<PartFilter, number> {
  const counts: Record<PartFilter, number> = { all: parts.length, due: 0, watch: 0, good: 0, not_checked: 0 };
  for (const p of parts) counts[p.status] += 1;
  return counts;
}

export function filterParts(parts: readonly PartHealthDto[], filter: PartFilter): PartHealthDto[] {
  return filter === 'all' ? [...parts] : parts.filter((p) => p.status === filter);
}

export interface AttentionItem {
  kind: 'paper' | 'part';
  /** Paper kind or part code. */
  subject: string;
  level: 'due' | 'watch';
  daysLeft: number | null;
  lifeLeftPct: number | null;
}

const LEVEL_RANK = { due: 0, watch: 1 } as const;

/**
 * "Needs your attention": papers expired or close, parts due or watch. Due before watch; inside a level the one
 * that runs out first (days left, then life left). Good, "add" and not-checked rows never appear here.
 */
export function attentionItems(v: {
  papers: readonly PaperDto[];
  parts: readonly PartHealthDto[];
}): AttentionItem[] {
  const items: AttentionItem[] = [];
  for (const p of v.papers) {
    if (p.status === 'due' || p.status === 'watch') {
      items.push({
        kind: 'paper',
        subject: p.kind,
        level: p.status,
        daysLeft: p.daysLeft,
        lifeLeftPct: null,
      });
    }
  }
  for (const p of v.parts) {
    if (p.status === 'due' || p.status === 'watch') {
      items.push({
        kind: 'part',
        subject: p.code,
        level: p.status,
        daysLeft: null,
        lifeLeftPct: p.lifeLeftPct,
      });
    }
  }
  return items.sort(
    (a, b) =>
      LEVEL_RANK[a.level] - LEVEL_RANK[b.level] ||
      (a.daysLeft ?? Number.POSITIVE_INFINITY) - (b.daysLeft ?? Number.POSITIVE_INFINITY) ||
      (a.lifeLeftPct ?? 100) - (b.lifeLeftPct ?? 100),
  );
}

export interface ScoreLine {
  key: 'parts' | 'papers' | 'servicing';
  score: number | null;
  /** The founder's fixed weight (50 / 25 / 25). */
  baseWeight: number;
  included: boolean;
  /** The weight after leaving out components that could not be worked out (adds up to 100). */
  weight: number;
  /** score x weight / 100: this component's points in the total. */
  points: number;
  reason: 'not_enough_checked' | 'no_papers' | 'no_history' | null;
}

/** The actual sum behind the health score, shown under "How is this worked out?". */
export function scoreWorkings(score: HealthScoreDto): {
  lines: ScoreLine[];
  sum: number;
  cap: HealthScoreDto['cap'];
} {
  const parts = [
    ['parts', score.parts],
    ['papers', score.papers],
    ['servicing', score.servicing],
  ] as const;
  const used = parts.filter(([, c]) => c.score !== null);
  const usedWeight = used.reduce((n, [, c]) => n + c.weight, 0);
  const lines = parts.map(([key, c]): ScoreLine => {
    const included = c.score !== null;
    const weight = included && usedWeight > 0 ? Math.round((c.weight / usedWeight) * 100) : 0;
    return {
      key,
      score: c.score,
      baseWeight: c.weight,
      included,
      weight,
      points: included && c.score !== null ? Math.round((c.score * weight) / 100) : 0,
      reason: c.reason,
    };
  });
  return { lines, sum: lines.reduce((n, l) => n + l.points, 0), cap: score.cap };
}

/** Paise per km over the last 12 months; null when there is no km to divide by. */
export function costPerKmPaise(cost: GarageCostDto): number | null {
  if (cost.km12m === null || cost.km12m <= 0) return null;
  return Math.round((cost.labourPaise + cost.partsPaise + cost.insurancePaise) / cost.km12m);
}

export function costTotalPaise(cost: GarageCostDto): number {
  return cost.labourPaise + cost.partsPaise + cost.insurancePaise;
}

/** Strengths and shortcomings come only from parts with a dated check (never guessed). */
export function strengthsAndShortcomings(parts: readonly PartHealthDto[]): {
  strengths: PartHealthDto[];
  shortcomings: PartHealthDto[];
} {
  const dated = parts.filter((p) => p.lastCheckedAt !== null);
  return {
    strengths: dated.filter((p) => p.status === 'good'),
    shortcomings: dated.filter((p) => p.status === 'due' || p.status === 'watch'),
  };
}

export interface RoadStop {
  kind: 'service' | 'part';
  /** `service` or a part code. */
  subject: string;
  km: number;
  /** Kilometres from the meter to this stop; 0 when it is already reached. */
  away: number;
}

/** "Road ahead": the next service and the parts' replace-by km, nearest first (the founder-approved demo's km ruler). */
export function roadAhead(
  v: { odometerKm: number; nextService: GarageVehicleDto['nextService']; parts: readonly PartHealthDto[] },
  limit = 5,
): RoadStop[] {
  const stops: RoadStop[] = [];
  const add = (kind: RoadStop['kind'], subject: string, km: number | null | undefined) => {
    if (km === null || km === undefined) return;
    stops.push({ kind, subject, km, away: Math.max(0, km - v.odometerKm) });
  };
  add('service', 'service', v.nextService?.dueKm);
  for (const p of v.parts) {
    if (p.lifeLeftPct !== null) add('part', p.code, p.replaceBy?.km);
  }
  return stops.sort((a, b) => a.km - b.km).slice(0, limit);
}

/** Service history, newest first; MechDost jobs and owner entries sit in one list. */
export function timeline(services: readonly ServiceLogDto[]): ServiceLogDto[] {
  return [...services].sort((a, b) => b.date.localeCompare(a.date));
}

/** Parts a usual service touches, offered first as "done at this visit" chips; the rest follow in catalogue order. */
const SERVICE_FIRST = ['engine_oil', 'oil_filter', 'air_filter', 'spark_plug', 'brake_pads'] as const;

export function partsDoneChoices(parts: readonly PartHealthDto[]): PartHealthDto[] {
  const rank = (code: string) => {
    const i = (SERVICE_FIRST as readonly string[]).indexOf(code);
    return i === -1 ? SERVICE_FIRST.length : i;
  };
  return parts
    .map((p, i) => ({ p, i }))
    .sort((a, b) => rank(a.p.code) - rank(b.p.code) || a.i - b.i)
    .map(({ p }) => p);
}

/**
 * The parts the owner ticked as done at a logged service, as the server records them (simulation I1, 2026-11-29):
 * an owner check in condition good on the service day. Used by the demo so it behaves like the real garage.
 */
export function markPartsDone(
  parts: readonly PartHealthDto[],
  codes: readonly string[],
  date: string,
): PartHealthDto[] {
  const done = new Set(codes);
  return parts.map((p) =>
    done.has(p.code)
      ? {
          ...p,
          status: 'good',
          lifeLeftPct: BUCKET_LIFE_PCT.good,
          measurement: null,
          lastCheckedAt: date,
          source: 'owner',
          workshopName: null,
          flagged: false,
          checkId: `log-${p.code}-${date}`,
        }
      : p,
  );
}

/** The core papers every owner should keep; the print sheet lists them even when not added yet. */
const PRINT_CORE: readonly PaperKind[] = ['insurance_tp', 'puc', 'rc', 'road_tax'];

export interface PrintPaperRow {
  kind: PaperKind;
  added: boolean;
  paper: PaperDto | null;
}

/**
 * The printable record (simulation I8, 2026-11-29): the plate masked to its last four, the core papers always (added
 * or "not added"), only the parts that were checked plus a count of the rest, and the service log.
 */
export function printModel(v: Pick<GarageVehicleDto, 'registration' | 'parts' | 'papers' | 'services'>): {
  plate: string | null;
  papers: PrintPaperRow[];
  checkedParts: PartHealthDto[];
  notCheckedCount: number;
  history: ServiceLogDto[];
} {
  const plate = v.registration.replace(/\s+/g, '');
  const byKind = new Map(v.papers.map((p) => [p.kind, p]));
  const kinds = PAPER_ORDER.filter((k) => {
    const p = byKind.get(k);
    if (p?.status === 'not_needed') return false;
    return PRINT_CORE.includes(k) || (p !== undefined && p.status !== 'add');
  });
  const papers = kinds.map((kind) => {
    const p = byKind.get(kind) ?? null;
    const added = p !== null && p.status !== 'add';
    return { kind, added, paper: added ? p : null };
  });
  const checkedParts = v.parts.filter((p) => p.lifeLeftPct !== null);
  return {
    plate: plate.length >= 4 ? maskedNumber(plate.slice(-4)) : null,
    papers,
    checkedParts,
    notCheckedCount: v.parts.length - checkedParts.length,
    history: timeline(v.services),
  };
}

/** Papers shown as one card per kind, in a fixed order. */
export const PAPER_ORDER: readonly PaperKind[] = [
  'insurance_tp',
  'insurance_od',
  'puc',
  'rc',
  'road_tax',
  'licence',
  'fitness',
  'permit',
];

export function sortPapers(papers: readonly PaperDto[]): PaperDto[] {
  return [...papers].sort((a, b) => PAPER_ORDER.indexOf(a.kind) - PAPER_ORDER.indexOf(b.kind));
}

/** The one action a paper card offers, by kind and status (label from `garage.paperAction_<code>`). */
export function paperAction(
  kind: PaperKind,
  status: PaperStatus,
): 'edit' | 'add' | 'book_puc' | 'renew' | null {
  if (status === 'not_needed') return null;
  if (status === 'add') return 'add';
  if (status === 'good') return 'edit';
  return kind === 'puc' ? 'book_puc' : 'renew';
}

/** Chip text key suffix and the tone used for colour (colour is never the only signal; the chip has words). */
export function statusTone(status: PartStatus | PaperStatus): 'danger' | 'warn' | 'ok' | 'quiet' {
  if (status === 'due') return 'danger';
  if (status === 'watch') return 'warn';
  if (status === 'good') return 'ok';
  return 'quiet';
}

/** Today as YYYY-MM-DD in IST (the form's date `max`). */
export function todayIst(now: Date = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

/** The "Watch" window in days before a paper's printed valid-until date (design 2026-11-29; the API owns the real rule). */
export const PAPER_LEAD_DAYS = Object.fromEntries(
  PAPER_KINDS.map((k) => [k, SHARED_LEAD_DAYS[k][0] ?? 0]),
) as Record<PaperKind, number>;

/** Whole days from today (IST) to a YYYY-MM-DD date; negative when it has passed. */
export function daysUntil(date: string, now: Date = new Date()): number {
  const today = Date.parse(todayIst(now));
  return Math.round((Date.parse(date) - today) / DAY_MS);
}
