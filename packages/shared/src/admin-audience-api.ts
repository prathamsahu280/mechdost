/**
 * Admin → Analytics → Audience (founder 2026-12-03: "how many users signed in today, and how many visitors we had").
 * Response of `GET /v1/admin/analytics/audience`: visitors (unique devices = distinct pseudonymous `anonymous_id` of
 * consented web/app page views), page views, sign-ins (server `auth_signin_completed`), sign-ups, active users, the
 * sign-in role split, an hourly (one day) or daily (7/30 days) series, top pages and traffic sources. Counts only; no
 * personal data. Site-wide (web events carry no city), so only staff with an all-cities analytics grant may read it.
 */
import { z } from 'zod';
import { addDays, TRAFFIC_GROUPS } from './growth';
import { istStartOfDay } from './time';

export const AUDIENCE_RANGES = ['today', 'yesterday', '7d', '30d'] as const;
export type AudiencePreset = (typeof AUDIENCE_RANGES)[number];
/** A preset, or `custom` for an explicit `from`/`to` (founder 2026-12-20: one date range for the whole Analytics tab). */
export type AudienceRange = AudiencePreset | 'custom';

/** Sign-in role buckets (the account's current roles; staff wins, then shop, workshop, mechanic, delivery). */
export const AUDIENCE_ROLES = ['customer', 'shop', 'workshop', 'mechanic', 'delivery', 'staff'] as const;
export type AudienceRole = (typeof AUDIENCE_ROLES)[number];

/** A page path or traffic source is listed only when at least this many visitors reached it (paths can carry codes). */
export const AUDIENCE_MIN_VISITORS = 3;
export const AUDIENCE_TOP_LIMIT = 10;

const Count = z.number().int().min(0);
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Either a preset `range`, or an explicit `from` + `to` (IST days, at most 180 days: checked by the route). */
export const AudienceQuerySchema = z
  .object({ range: z.enum(AUDIENCE_RANGES).optional(), from: Day.optional(), to: Day.optional() })
  .strict()
  .refine((q) => (q.from === undefined) === (q.to === undefined), { error: 'from and to go together' })
  .refine((q) => q.range === undefined || q.from === undefined, {
    error: 'use range or from/to, not both',
  });

export const AudienceDto = z.object({
  range: z.enum([...AUDIENCE_RANGES, 'custom']),
  from: Day,
  to: Day,
  /** `hour` for one day (24 IST hours, 0–23), `day` for 7 and 30 days. */
  bucket: z.enum(['hour', 'day']),
  totals: z.object({
    visitors: Count,
    pageViews: Count,
    /** No page view in the 30 days before the range; returning = the rest. Always filled today (kept nullable). */
    newVisitors: Count.nullable(),
    returningVisitors: Count.nullable(),
    signIns: Count,
    signedInUsers: Count,
    signUps: Count,
    /** Signed-in non-staff accounts that made any request; 7/30 days are the rolling figures up to yesterday. */
    activeUsers: Count.nullable(),
  }),
  signInsByRole: z.array(z.object({ role: z.enum(AUDIENCE_ROLES), signIns: Count, users: Count })),
  /** `signUps` per bucket since 2026-12-25 (Home's seven days); its sum is `totals.signUps`. */
  series: z.array(z.object({ key: z.string().max(10), visitors: Count, signIns: Count, signUps: Count })),
  topPages: z.array(z.object({ path: z.string().max(200), views: Count, visitors: Count })),
  sources: z.array(
    z.object({
      group: z.enum(TRAFFIC_GROUPS),
      /** Referrer host or UTM source; null groups every visit of the group without one. */
      source: z.string().max(80).nullable(),
      visitors: Count,
    }),
  ),
});
export type Audience = z.infer<typeof AudienceDto>;

/**
 * IST days and instants of a range at `now`: today and yesterday are one day; 7d and 30d end today; `custom` is the
 * given inclusive days.
 */
export function audienceWindow(
  range: AudienceRange,
  today: string,
  custom?: { from: string; to: string },
): { from: string; to: string; days: number; fromInstant: Date; toInstant: Date } {
  const to = custom?.to ?? (range === 'yesterday' ? addDays(today, -1) : today);
  const from = custom?.from ?? addDays(to, -((range === '7d' ? 7 : range === '30d' ? 30 : 1) - 1));
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
  return {
    from,
    to,
    days,
    fromInstant: istStartOfDay(from),
    toInstant: istStartOfDay(addDays(to, 1)),
  };
}
