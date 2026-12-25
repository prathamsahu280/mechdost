import { shiftDate } from '@mechdost/shared/analytics-range';
import {
  ORDER_CANCEL_REASONS,
  ORDER_REJECT_REASONS,
  type OrderCancelReason,
  type OrderRejectReason,
} from '@mechdost/shared/state';
import { istDateString } from '@mechdost/shared/time';

/**
 * Pure view helpers for Admin → Analytics (spec 08 "Analytics"): date presets in IST, percentages, funnel rows,
 * chart ticks, number and duration formatting, reason labels and localised names. No React, no Zod.
 */
export type RangePreset = 7 | 30 | 90;

/** The last `days` IST calendar days, ending today. */
export function rangePreset(days: RangePreset, now: Date): { from: string; to: string } {
  const to = istDateString(now);
  return { from: shiftDate(to, -(days - 1)), to };
}

/** The one range control of Admin → Analytics (founder 2026-12-20): these five presets, or custom dates. */
export type AnalyticsPreset = 'today' | 'yesterday' | RangePreset;
export const ANALYTICS_PRESETS: readonly AnalyticsPreset[] = ['today', 'yesterday', 7, 30, 90];

/** The IST days of a preset: today and yesterday are one day, the others end today. */
export function analyticsPreset(preset: AnalyticsPreset, now: Date): { from: string; to: string } {
  if (preset === 'today') {
    const d = istDateString(now);
    return { from: d, to: d };
  }
  if (preset === 'yesterday') {
    const d = shiftDate(istDateString(now), -1);
    return { from: d, to: d };
  }
  return rangePreset(preset, now);
}

/** The preset an address names (`/admin/analytics?range=today`: Home's figures open the day they show). */
export function presetFromAddress(value: string | null): AnalyticsPreset | null {
  return ANALYTICS_PRESETS.find((p) => String(p) === value) ?? null;
}

/** The preset whose days are exactly `from`..`to`, or null for a custom range. */
export function matchPreset(range: { from: string; to: string }, now: Date): AnalyticsPreset | null {
  return (
    ANALYTICS_PRESETS.find((p) => {
      const r = analyticsPreset(p, now);
      return r.from === range.from && r.to === range.to;
    }) ?? null
  );
}

/**
 * What to ask the Audience API for: its own preset when the range is one of today / yesterday / 7 / 30 days (cached
 * per preset), explicit from/to otherwise (90 days, custom).
 */
export type AudienceRequest = { range: 'today' | 'yesterday' | '7d' | '30d' } | { from: string; to: string };
const AUDIENCE_PRESET = { today: 'today', yesterday: 'yesterday', 7: '7d', 30: '30d' } as const;
export function audienceRequestFor(range: { from: string; to: string }, now: Date): AudienceRequest {
  const m = matchPreset(range, now);
  return m !== null && m !== 90 ? { range: AUDIENCE_PRESET[m] } : { from: range.from, to: range.to };
}

export const ANALYTICS_TABS = ['overview', 'workshops', 'growth', 'links', 'whatsapp'] as const;
export type AnalyticsTab = (typeof ANALYTICS_TABS)[number];
/**
 * What stands on each tab: the shared date control, the city choice (website visits and WhatsApp numbers belong to no city), the dashboard's answer
 * (Workshops takes its list of cities from it) and the visitors box. A tab loads and records nothing it does not show.
 */
export const TAB_SHOWS = {
  overview: { range: true, city: true, dashboard: true, audience: true },
  workshops: { range: true, city: true, dashboard: true, audience: false },
  growth: { range: false, city: false, dashboard: false, audience: false },
  links: { range: true, city: false, dashboard: false, audience: false },
  whatsapp: { range: true, city: false, dashboard: false, audience: false },
} as const satisfies Record<AnalyticsTab, Record<'range' | 'city' | 'dashboard' | 'audience', boolean>>;

/** `admin_audience_view` for a press on a date preset: null where the visitors box is not on screen. */
export function audienceViewed(tab: AnalyticsTab, allowed: boolean, preset: AnalyticsPreset) {
  if (!allowed || !TAB_SHOWS[tab].audience) return null;
  return { range: preset === 90 ? 'custom' : AUDIENCE_PRESET[preset], from: 'analytics' } as const;
}

/** "20 Dec 2026" for one day, "21 Nov – 20 Dec 2026" for a range (IST calendar days, locale aware). */
export function rangeLabel(from: string, to: string, locale: string): string {
  const f = new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
    numberingSystem: 'latn',
  });
  const at = (d: string) => new Date(`${d}T12:00:00+05:30`);
  return from === to ? f.format(at(from)) : f.formatRange(at(from), at(to));
}

/** Whole percentage of `part` in `whole`; null when `whole` is 0 (no "0 %" from nothing). */
export function sharePercent(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part * 100) / whole) : null;
}

/** Visitor steps (distinct visitor ids) and order steps (orders) are different units: never divided across. */
const VISITOR_STEPS = new Set(['product_view', 'add_to_cart', 'checkout_started']);

export interface FunnelRow<S extends string> {
  step: S;
  count: number;
  /**
   * % of the previous step when both count the same thing (visitors or orders) and this step is not larger; null
   * otherwise. Never above 100: visitors can add to the cart from a product list without opening a product page.
   */
  ofPrevious: number | null;
  /** True when this visitor step counts more than the one before (shown as words, not as a percentage). */
  morePrevious: boolean;
  /** Bar width, % of the largest step. */
  width: number;
}

export function funnelRows<S extends string>(funnel: readonly { step: S; count: number }[]): FunnelRow<S>[] {
  const max = Math.max(0, ...funnel.map((f) => f.count));
  return funnel.map((f, i) => {
    const prev = i > 0 ? funnel[i - 1] : undefined;
    const sameUnit = prev !== undefined && VISITOR_STEPS.has(prev.step) === VISITOR_STEPS.has(f.step);
    const more = prev !== undefined && sameUnit && f.count > prev.count;
    return {
      step: f.step,
      count: f.count,
      ofPrevious: prev && sameUnit && !more ? (sharePercent(f.count, prev.count) ?? 0) : null,
      morePrevious: more,
      width: max > 0 ? Math.round((f.count * 100) / max) : 0,
    };
  });
}

/** The smallest 1, 2 or 5 × 10ⁿ that is ≥ x (whole numbers only: counts and paise). */
function niceStep(x: number): number {
  if (x <= 1) return 1;
  const power = 10 ** Math.floor(Math.log10(x));
  for (const m of [1, 2, 5, 10]) if (m * power >= x) return m * power;
  return 10 * power;
}

/** Axis ticks from 0: two round steps covering the largest value (calm axes, one gridline in between). */
export function chartTicks(values: readonly number[]): number[] {
  const max = Math.max(0, ...values);
  if (max <= 0) return [0, 1];
  const step = niceStep(max / 2);
  return [0, step, step * 2];
}

/** A count with Indian digit grouping (12,34,567), Latin digits in both languages like the rest of the site. */
export function formatCount(n: number, locale: string): string {
  return new Intl.NumberFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', { numberingSystem: 'latn' }).format(n);
}

/** A duration as one unit for the locale strings: seconds under a minute, minutes under an hour, then hours. */
export function durationParts(seconds: number): { unit: 's' | 'min' | 'h'; value: number } {
  if (seconds < 60) return { unit: 's', value: Math.round(seconds) };
  if (seconds < 3600) return { unit: 'min', value: Math.round(seconds / 60) };
  return { unit: 'h', value: Math.round(seconds / 3600) };
}

/** "1 Nov" for an IST calendar date (YYYY-MM-DD). */
export function shortDay(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(`${date}T12:00:00+05:30`));
}

const CANCEL: readonly string[] = ORDER_CANCEL_REASONS;
const REJECT: readonly string[] = ORDER_REJECT_REASONS;
const isCancel = (code: string): code is OrderCancelReason => CANCEL.includes(code);
const isReject = (code: string): code is OrderRejectReason => REJECT.includes(code);

/** The `order` namespace key for a cancel/reject reason code; codes the web does not know read as "other". */
export function reasonLabelKey(
  kind: 'cancelled' | 'rejected',
  code: string,
): `cancelReason_${OrderCancelReason}` | `rejectReason_${OrderRejectReason}` {
  if (kind === 'cancelled') return `cancelReason_${isCancel(code) ? code : 'other'}`;
  return `rejectReason_${isReject(code) ? code : 'other'}`;
}

/** Hindi name on /hi when there is one (hard rule 10), else the English name. */
export function localName(row: { name: string; nameHi: string | null }, locale: string): string {
  return locale === 'hi' && row.nameHi ? row.nameHi : row.name;
}
