/**
 * Response of `GET /v1/admin/analytics/growth` (Admin → Analytics → Growth, founder 2026-12-01). Read from the nightly
 * rollup `analytics_daily` plus a small "today so far" query; integers only (counts, whole seconds, basis points).
 * No personal data: counts per day, device, traffic group or page section.
 */
import { z } from 'zod';
import { DEVICE_KINDS } from './devices';
import { GROWTH_GRANULARITIES, PAGE_SECTIONS, TRAFFIC_GROUPS } from './growth';

const Count = z.number().int().min(0);
const Bp = z.number().int().min(0).nullable();
const Seconds = z.number().int().min(0).nullable();
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const GrowthQuerySchema = z
  .object({
    from: Day.optional(),
    to: Day.optional(),
    granularity: z.enum(GROWTH_GRANULARITIES).optional(),
  })
  .strict();

export const SHOPPING_STEPS = ['visit', 'product_view', 'cart', 'checkout', 'order'] as const;
export const SIGNUP_STEPS = ['auth_view', 'code_sent', 'code_verified', 'signup'] as const;

const Step = <T extends readonly [string, ...string[]]>(keys: T) =>
  z.object({ step: z.enum(keys), count: Count, dropBp: Bp });
const Funnel = <T extends readonly [string, ...string[]]>(keys: T) =>
  z.object({ steps: z.array(Step(keys)), worst: z.enum(keys).nullable() });

/** Cohort size and the share seen again N days later (basis points), over the cohort days old enough; null when none
 * is old enough yet. */
const Ret = z.object({ size: Count, d1: Bp, d7: Bp, d14: Bp, d30: Bp });

export const GrowthDto = z.object({
  range: z.object({ from: Day, to: Day, days: z.number().int().min(1) }),
  granularity: z.enum(GROWTH_GRANULARITIES),
  /** Last IST day the nightly roll-up finished; days after it (except today) show zeros until it runs. */
  rolledUpTo: Day.nullable(),
  /** The range includes today: today's visitors, sign-ups and active users are live; the rest after tonight. */
  includesToday: z.boolean(),
  tiles: z.object({
    /** Exact distinct visitors when the range is one day, the last 7/30 days or one calendar month; else the sum of
     * daily visitors (`visitorsExact` false: people on several days are counted on each). */
    visitors: Count,
    visitorsExact: z.boolean(),
    newVisitors: Count,
    returningVisitors: Count,
    signups: Count,
    conversionBp: Bp,
    dau: Count,
    wau: Count,
    mau: Count,
    stickinessBp: Bp,
    activated: Count,
    activeUsers: Count,
    sessions: Count,
    pagesPerSessionX100: z.number().int().min(0).nullable(),
    bounceBp: Bp,
    sessionSecondsP50: Seconds,
    sessionSecondsP75: Seconds,
    signupSecondsP50: Seconds,
    activationHoursP50: Seconds,
    checkoutSecondsP50: Seconds,
    returningBp: Bp,
    churnBp: Bp,
    repeatPurchaseBp: Bp,
    secondOrderDaysP50: Seconds,
  }),
  series: z.array(
    z.object({
      period: Day,
      visitors: Count,
      newVisitors: Count,
      signups: Count,
      activated: Count,
      activeUsers: Count,
    }),
  ),
  funnels: z.object({
    shopping: Funnel(SHOPPING_STEPS),
    signup: Funnel(SIGNUP_STEPS),
    shoppingByDevice: z.array(z.object({ device: z.enum(DEVICE_KINDS), funnel: Funnel(SHOPPING_STEPS) })),
    signupByDevice: z.array(z.object({ device: z.enum(DEVICE_KINDS), funnel: Funnel(SIGNUP_STEPS) })),
  }),
  /** Weekly cohorts (Monday IST), newest first: new visitors and new users, seen again exactly N days later. */
  cohorts: z.array(z.object({ week: Day, visitors: Ret, users: Ret })),
  breakdowns: z.object({
    source: z.array(z.object({ key: z.enum(TRAFFIC_GROUPS), visitors: Count, sessions: Count })),
    device: z.array(
      z.object({ key: z.enum(DEVICE_KINDS), visitors: Count, sessions: Count, bounces: Count }),
    ),
    section: z.array(z.object({ key: z.enum(PAGE_SECTIONS), engagedSecondsP50: Seconds, views: Count })),
  }),
  network: z.object({
    members: Count,
    newMembers: Count,
    memberDau: Count,
    posts: Count,
    cohortMembers: Count,
    retD7Bp: Bp,
    retD30Bp: Bp,
  }),
});
export type Growth = z.infer<typeof GrowthDto>;
export type GrowthTiles = Growth['tiles'];
