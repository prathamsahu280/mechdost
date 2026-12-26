import { shiftDate } from '@mechdost/shared/analytics-range';
import { SMALL_SAMPLE, type GrowthGranularity } from '@mechdost/shared/growth';
import type { Growth } from '@mechdost/shared/growth-api';
import { istDateString } from '@mechdost/shared/time';

/**
 * Pure helpers of Admin → Analytics → Growth (founder 2026-12-01): range presets in IST, basis points as whole
 * percentages, cohort cell state, and the CSV export (built in the browser from the loaded answer: no extra request).
 */
export const GROWTH_PRESETS = ['today', '7d', '30d', 'month', 'custom'] as const;
export type GrowthPreset = (typeof GROWTH_PRESETS)[number];

export interface GrowthQuery {
  preset: GrowthPreset;
  from: string;
  to: string;
  granularity: GrowthGranularity;
}

/** The IST date range of a preset (custom keeps the given dates). */
export function growthRange(
  preset: Exclude<GrowthPreset, 'custom'>,
  now: Date,
): { from: string; to: string } {
  const to = istDateString(now);
  if (preset === 'today') return { from: to, to };
  if (preset === 'month') return { from: `${to.slice(0, 7)}-01`, to };
  return { from: shiftDate(to, preset === '7d' ? -6 : -29), to };
}

/** The preset whose days these are, for the event of a view; anything else is `custom`. */
export function growthPresetOf(range: { from: string; to: string }, now: Date): GrowthPreset {
  const same = (p: Exclude<GrowthPreset, 'custom'>) => {
    const r = growthRange(p, now);
    return r.from === range.from && r.to === range.to;
  };
  return (['today', '7d', '30d', 'month'] as const).find(same) ?? 'custom';
}

/** Basis points → whole percent (one decimal under 10 %), or null. */
export function bpPercent(bp: number | null): string | null {
  if (bp === null) return null;
  const pct = bp / 100;
  return pct < 10 && pct > 0 ? pct.toFixed(1).replace(/\.0$/u, '') : String(Math.round(pct));
}

/** A cohort cell: hidden while too young, greyed when the cohort is too small to judge. */
export function cohortCell(
  size: number,
  bp: number | null,
): { kind: 'young' } | { kind: 'value'; small: boolean; bp: number } {
  if (bp === null) return { kind: 'young' };
  return { kind: 'value', small: size < SMALL_SAMPLE, bp };
}

/** True when the range had no visits and no sign-ups at all (the empty state). */
export function growthIsEmpty(g: Growth): boolean {
  return (
    g.tiles.visitors === 0 && g.tiles.signups === 0 && g.tiles.activeUsers === 0 && g.network.members === 0
  );
}

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/u.test(s) ? `"${s.replace(/"/gu, '""')}"` : s;
};

/** The series as CSV (one row per period), with headers in the admin's language. */
export function growthCsv(g: Growth, headers: readonly string[]): string {
  const lines = [headers.map(csvCell).join(',')];
  for (const p of g.series)
    lines.push(
      [p.period, p.visitors, p.newVisitors, p.signups, p.activated, p.activeUsers].map(csvCell).join(','),
    );
  return `${lines.join('\n')}\n`;
}
