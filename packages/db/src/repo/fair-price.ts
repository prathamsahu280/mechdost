/**
 * The "usual range" statistics behind the quote check (research how-to section 5.2, decision 2026-11-29). Pure functions
 * over plain numbers so every rule has a unit test and no model can move a number:
 *  - the sample must be at least {@link FAIR_MIN_SAMPLE} lines from at least {@link FAIR_MIN_WORKSHOPS} different
 *    workshops, and no workshop may be more than {@link FAIR_MAX_SHARE} of it (its extra rows are dropped, newest kept);
 *  - prices are compared on a log scale and a line beyond Tukey's outer fences (3 x IQR) is dropped as an outlier;
 *  - the range is p25 to p75 of what is left (median in the middle), rounded to whole tens of rupees;
 *  - under the minimum there is NO range: the caller shows "not enough local data", never a guess.
 */
export const FAIR_MIN_SAMPLE = 10;
export const FAIR_MIN_WORKSHOPS = 3;
export const FAIR_MAX_SHARE = 0.4;
export const FAIR_FENCE_IQR = 3;

/** One approved estimate line: the unit price and who quoted it. Callers pass them newest first. */
export interface FairPriceRow {
  unitPaise: number;
  workshopId: string;
}

export interface FairPriceRange {
  /** Lines in the range after the outlier and share rules. */
  sample: number;
  workshops: number;
  lowPaise: number;
  medianPaise: number;
  highPaise: number;
  /** Lines dropped as extreme outliers (for review; never silently invisible). */
  outliers: number;
}

/** Percentile with linear interpolation between ranks (the same definition as SQL `percentile_cont`). */
export function percentile(sorted: readonly number[], p: number): number {
  const first = sorted[0];
  if (first === undefined) return Number.NaN;
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const a = sorted[lo] ?? first;
  const b = sorted[hi] ?? a;
  return a + (b - a) * (pos - lo);
}

/** Rows within Tukey's outer fences on the log scale; the rest are the outliers. */
function dropOutliers(rows: readonly FairPriceRow[]): { kept: FairPriceRow[]; dropped: number } {
  const logs = rows.map((r) => Math.log(r.unitPaise)).sort((a, b) => a - b);
  const q1 = percentile(logs, 0.25);
  const q3 = percentile(logs, 0.75);
  const iqr = q3 - q1;
  const lo = q1 - FAIR_FENCE_IQR * iqr;
  const hi = q3 + FAIR_FENCE_IQR * iqr;
  // A tiny epsilon keeps equal prices (IQR 0) from dropping themselves through rounding.
  const kept = rows.filter((r) => {
    const l = Math.log(r.unitPaise);
    return l >= lo - 1e-9 && l <= hi + 1e-9;
  });
  return { kept, dropped: rows.length - kept.length };
}

/** Keep each workshop to at most 40 % of the sample (newest rows win), repeating until the shares settle. */
function capShares(rows: readonly FairPriceRow[]): FairPriceRow[] {
  let current = [...rows];
  for (let i = 0; i < 20; i++) {
    const cap = Math.max(1, Math.floor(FAIR_MAX_SHARE * current.length));
    const seen = new Map<string, number>();
    const next = current.filter((r) => {
      const n = (seen.get(r.workshopId) ?? 0) + 1;
      seen.set(r.workshopId, n);
      return n <= cap;
    });
    if (next.length === current.length) return next;
    current = next;
  }
  return current;
}

/** Whole tens of rupees from INR 100 up; whole rupees below (so a small part's range is not rounded to nothing). */
export function roundPaise(paise: number): number {
  const step = paise < 10_000 ? 100 : 1_000;
  return Math.max(step, Math.round(paise / step) * step);
}

/**
 * The usual range for one service, or `null` when the evidence is thin: `minSample` is the admin's number but never
 * below {@link FAIR_MIN_SAMPLE} (the floor is code, so a mistaken setting cannot lower it).
 */
export function fairPriceRange(
  rows: readonly FairPriceRow[],
  minSample: number = FAIR_MIN_SAMPLE,
): FairPriceRange | null {
  const need = Math.max(minSample, FAIR_MIN_SAMPLE);
  const valid = rows.filter((r) => Number.isInteger(r.unitPaise) && r.unitPaise > 0);
  if (valid.length < need) return null;
  const { kept: inFences, dropped } = dropOutliers(valid);
  const kept = capShares(inFences);
  if (kept.length < need) return null;
  const workshops = new Set(kept.map((r) => r.workshopId)).size;
  if (workshops < FAIR_MIN_WORKSHOPS) return null;
  const sorted = kept.map((r) => r.unitPaise).sort((a, b) => a - b);
  return {
    sample: kept.length,
    workshops,
    lowPaise: roundPaise(percentile(sorted, 0.25)),
    medianPaise: roundPaise(percentile(sorted, 0.5)),
    highPaise: roundPaise(percentile(sorted, 0.75)),
    outliers: dropped,
  };
}
