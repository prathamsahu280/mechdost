/**
 * Price history of one pack in one city (founder 2026-12-15, "Price history" panel + "Lowest price in the last 30 days"
 * line; Consumer Protection (E-Commerce) rules: the 30-day prior price). Pure: the API returns day + price records, the
 * website and the tests build everything from them with these functions, so the line and the panel can never disagree.
 *
 * Rules (decisions 2026-12-15):
 * - A missing day is unknown, not a price. A gap is bridged only when the price is the same on both sides of it;
 *   otherwise the line breaks.
 * - Today's point is the live price (never the morning's record).
 * - The "lowest in 30 days" line is true only with a real record for each of the 30 days before today (no gap counts,
 *   bridged or not), some day higher than today, and today the lowest. Otherwise no line.
 * - Days are IST calendar days (`YYYY-MM-DD`); money is integer paise.
 */

export interface PriceRecord {
  /** IST calendar day, `YYYY-MM-DD`. */
  day: string;
  pricePaise: number;
}

export const PRICE_HISTORY_MAX_DAYS = 90;
export const PRICE_HISTORY_LINE_DAYS = 30;
export const PRICE_HISTORY_RANGES = [30, 90] as const;
export type PriceHistoryRange = (typeof PRICE_HISTORY_RANGES)[number];

const DAY_MS = 86_400_000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function dayNumber(day: string): number {
  if (!DAY_RE.test(day)) throw new RangeError(`Invalid day: ${day}`);
  return Math.floor(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
}

/** `day` moved by `delta` calendar days. */
export function addDays(day: string, delta: number): string {
  return new Date((dayNumber(day) + delta) * DAY_MS).toISOString().slice(0, 10);
}

export interface PricePoint {
  day: string;
  /** null = unknown (no record, not bridgeable): the line breaks here. */
  pricePaise: number | null;
}

/**
 * Every day from the first record to today: recorded price, a price bridged across a gap whose two sides agree, today's
 * live price, or null. Records on or after today are ignored (today is the live price).
 */
function fill(records: readonly PriceRecord[], today: string, todayPaise: number): PricePoint[] {
  const byDay = new Map<string, number>();
  for (const r of records)
    if (r.day < today && Number.isSafeInteger(r.pricePaise)) byDay.set(r.day, r.pricePaise);
  const first = [...byDay.keys()].sort()[0];
  if (first === undefined) return [];
  const n = dayNumber(today) - dayNumber(first);
  const out: PricePoint[] = [];
  for (let i = 0; i <= n; i++) {
    const day = addDays(first, i);
    out.push({ day, pricePaise: day === today ? todayPaise : (byDay.get(day) ?? null) });
  }
  let i = 0;
  while (i < out.length) {
    if (out[i]?.pricePaise !== null) {
      i += 1;
      continue;
    }
    let j = i;
    while (j < out.length && out[j]?.pricePaise === null) j += 1;
    const before = out[i - 1]?.pricePaise ?? null;
    const after = out[j]?.pricePaise ?? null;
    if (before !== null && before === after)
      for (let k = i; k < j; k++) out[k] = { day: addDays(first, k), pricePaise: before };
    i = j;
  }
  return out;
}

/**
 * "Lowest price in the last 30 days": true only when each of the 30 days before `today` has a REAL record (a bridged gap
 * is for drawing the chart, never for this claim), at least one was higher than today's live price, and none was lower.
 * Today's own recorded low (`todayLowPaise`, null = none) must not be below the live price either: a pack that sold at
 * 90 this morning and costs 100 now is not at its lowest. `todayPaise` null (no live price) = false.
 */
export function isLowestIn30Days(
  records: readonly PriceRecord[],
  today: string,
  todayPaise: number | null,
  todayLowPaise: number | null = null,
): boolean {
  if (todayPaise === null) return false;
  if (todayLowPaise !== null && todayLowPaise < todayPaise) return false;
  const recorded = new Map(records.map((r) => [r.day, r.pricePaise]));
  let higher = false;
  for (let ago = 1; ago <= PRICE_HISTORY_LINE_DAYS; ago++) {
    const p = recorded.get(addDays(today, -ago));
    if (p === undefined) return false;
    if (p < todayPaise) return false;
    if (p > todayPaise) higher = true;
  }
  return higher;
}

export type PriceSentence =
  | { kind: 'lowest'; days: number }
  | { kind: 'above'; days: number; abovePaise: number }
  | { kind: 'flat'; days: number }
  | { kind: 'since'; day: string };

export interface PriceChange {
  day: string;
  pricePaise: number;
  /** Against the previous known price; null for the start of the period and after an unknown gap. */
  diffPaise: number | null;
}

export interface PriceHistoryView {
  /** false = nothing to show (no records or no live price): no link at all. */
  available: boolean;
  range: PriceHistoryRange;
  /** Days of the window from the first record on; unknown days are `null` (the line breaks). */
  points: PricePoint[];
  low: number;
  high: number;
  now: number;
  sentence: PriceSentence;
  /** Day of the latest change in the window; null when the price never changed. */
  lastChangeDay: string | null;
  /** Oldest change first; the first entry is the start of the period. */
  changes: PriceChange[];
  /** Fewer than 30 days of records ("we started recording this price then"). */
  young: boolean;
  /** A chart is drawn: 30+ days of records and the price changed in the window. */
  chart: boolean;
  /** The 90-day choice is offered: more than 30 days of records and the 90-day view holds a change. */
  canNinety: boolean;
}

const EMPTY: PriceHistoryView = {
  available: false,
  range: 30,
  points: [],
  low: 0,
  high: 0,
  now: 0,
  sentence: { kind: 'flat', days: 30 },
  lastChangeDay: null,
  changes: [],
  young: false,
  chart: false,
  canNinety: false,
};

function windowOf(filled: readonly PricePoint[], today: string, range: number): PricePoint[] {
  const from = addDays(today, -(range - 1));
  return filled.filter((p) => p.day >= from);
}

function spread(points: readonly PricePoint[]): { low: number; high: number } {
  const known = points.flatMap((p) => (p.pricePaise === null ? [] : [p.pricePaise]));
  return { low: Math.min(...known), high: Math.max(...known) };
}

function changesOf(points: readonly PricePoint[]): PriceChange[] {
  const changes: PriceChange[] = [];
  let prev: PricePoint | null = null;
  let gap = false;
  for (const p of points) {
    if (p.pricePaise === null) {
      gap = true;
      continue;
    }
    if (prev === null) changes.push({ day: p.day, pricePaise: p.pricePaise, diffPaise: null });
    else if (prev.pricePaise !== p.pricePaise)
      changes.push({
        day: p.day,
        pricePaise: p.pricePaise,
        diffPaise: gap ? null : p.pricePaise - (prev.pricePaise ?? 0),
      });
    prev = p;
    gap = false;
  }
  return changes;
}

/** Everything the panel shows for one range, from the records and the live price. */
export function buildPriceHistory(
  records: readonly PriceRecord[],
  today: string,
  todayPaise: number | null,
  range: PriceHistoryRange,
): PriceHistoryView {
  if (todayPaise === null) return { ...EMPTY, range };
  const filled = fill(records, today, todayPaise);
  if (filled.length === 0) return { ...EMPTY, range };
  const span = filled.length;
  const points = windowOf(filled, today, range);
  const { low, high } = spread(points);
  const changes = changesOf(points);
  const days = Math.min(range, span);
  const sentence: PriceSentence =
    low === high
      ? span < PRICE_HISTORY_LINE_DAYS
        ? { kind: 'since', day: filled[0]?.day ?? today }
        : { kind: 'flat', days }
      : todayPaise === low
        ? { kind: 'lowest', days }
        : { kind: 'above', days, abovePaise: todayPaise - low };
  const view30 = range === 30 ? points : windowOf(filled, today, 30);
  const view90 = range === 90 ? points : windowOf(filled, today, 90);
  const s30 = spread(view30);
  const s90 = spread(view90);
  // Offered only when 90 days shows something 30 does not: an older low or high, or an older change.
  const more =
    s90.low !== s30.low || s90.high !== s30.high || changesOf(view90).length !== changesOf(view30).length;
  return {
    available: true,
    range,
    points,
    low,
    high,
    now: todayPaise,
    sentence,
    lastChangeDay: changes.length > 1 ? (changes.at(-1)?.day ?? null) : null,
    changes,
    young: span < PRICE_HISTORY_LINE_DAYS,
    chart: span >= PRICE_HISTORY_LINE_DAYS && low !== high,
    canNinety: span > PRICE_HISTORY_LINE_DAYS && s90.low !== s90.high && more,
  };
}

/** The range the panel opens on: 30 days, unless the last 30 never changed and 90 holds the change. */
export function defaultPriceRange(
  records: readonly PriceRecord[],
  today: string,
  todayPaise: number,
): PriceHistoryRange {
  const thirty = buildPriceHistory(records, today, todayPaise, 30);
  if (!thirty.available) return 30;
  if (thirty.young || thirty.low !== thirty.high) return 30;
  return buildPriceHistory(records, today, todayPaise, 90).canNinety ? 90 : 30;
}
