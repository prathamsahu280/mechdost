/**
 * `GET /v1/admin/ustaad/analytics` (founder 2026-12-02; spec 23 § 21-AN). Counts only; top-contributor handles only
 * for `ustaad:read` holders (marketing and city managers without it see the counts, `handle: null`).
 */
import { z } from 'zod';

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Count = z.number().int().min(0);

export const UstaadAnalyticsQueryDto = z
  .object({
    from: Day.optional(),
    to: Day.optional(),
    /** A city code (`RPR`); omitted = every city the grant covers. */
    city: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
  })
  .strict();
export type UstaadAnalyticsQuery = z.infer<typeof UstaadAnalyticsQueryDto>;

/** The day series the charts draw (one measure per chart, decision 2026-11-14). */
export const USTAAD_ANALYTICS_SERIES = [
  'members_new',
  'active_members',
  'posts',
  'questions',
  'answers',
  'comments',
  'likes',
  'dms_sent',
  'reports_opened',
] as const;
export type UstaadAnalyticsSeries = (typeof USTAAD_ANALYTICS_SERIES)[number];

const Breakdown = z.array(z.object({ key: z.string(), value: Count }));

export const UstaadAnalyticsReportDto = z.object({
  from: Day,
  to: Day,
  /** The last IST day the nightly roll-up wrote; days after it show zeros until it runs. */
  rolledUpTo: Day.nullable(),
  cities: z.array(z.string()),
  /** Live today: members who used the network today (one indexed count, not cached past five minutes). */
  activeToday: Count,
  totals: z.record(z.string(), Count),
  /** Weighted medians over the range in minutes; null without data. */
  firstAnswerMedianMin: Count.nullable(),
  actionMedianMin: Count.nullable(),
  /** End-of-range snapshots. */
  membersTotal: Count,
  activeR7: Count,
  activeR30: Count,
  pinnedPosts: Count,
  featuredPosts: Count,
  series: z.array(z.object({ day: Day, values: z.record(z.string(), Count) })),
  byLevel: Breakdown,
  bySpeciality: Breakdown,
  byPincode: Breakdown,
  /** Hashtags with their English and Hindi names (content data carries Hindi, hard rule 10). */
  topTags: z.array(z.object({ key: z.string(), value: Count, nameEn: z.string(), nameHi: z.string() })),
  reportReasons: Breakdown,
  /** Ordered by Izzat gained; `memberId` and `handle` are null for counts-only viewers (no `ustaad:read`). */
  topContributors: z.array(
    z.object({ memberId: z.string().nullable(), handle: z.string().nullable(), izzat: Count }),
  ),
  retention: z.object({
    cohortMembers: Count,
    /** Basis points of the cohorts old enough for that day; null when none are. */
    d1Bp: Count.nullable(),
    d7Bp: Count.nullable(),
    d30Bp: Count.nullable(),
  }),
});
export type UstaadAnalyticsReport = z.infer<typeof UstaadAnalyticsReportDto>;
