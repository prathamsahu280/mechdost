/**
 * Mechanic network analytics (founder 2026-12-02: "we need a separate mechanic network analytics too for everything
 * to see how much users are engaging and interacting"). The nightly worker writes one row per IST day × city × metric ×
 * dimension value into `ustaad_analytics_daily`; Admin → Ustaad → Analytics reads only those rows (plus a today-only
 * activity count), cached five minutes. Counts only: no text, no names except the top-contributor handles that
 * `ustaad:read` holders see. Definitions: `docs/specs/23-ustaad-network.md` § 21-AN.
 */

/** Dimensions a row may carry (`all` = the city total). */
export const USTAAD_ANALYTICS_DIMS = [
  'all',
  'level',
  'speciality',
  'pincode',
  'tag',
  'member',
  'reason',
] as const;
export type UstaadAnalyticsDim = (typeof USTAAD_ANALYTICS_DIMS)[number];

/** Retention days measured on daily join cohorts (row on the cohort day). */
export const USTAAD_RETENTION_DAYS = [1, 7, 30] as const;

/**
 * Every metric the rollup writes. `members_*` are end-of-day snapshots; the rest are counts of the day. `*_min` are
 * medians in minutes (null days are not written).
 */
export const USTAAD_ANALYTICS_METRICS = [
  // Members
  'members_total',
  'members_new',
  'members_left',
  'members_verified_new',
  // Activity (from `ustaad_member_active_days`)
  'active_members',
  'active_r7',
  'active_r30',
  // Content
  'posts',
  'posts_photo',
  'posts_video',
  'posts_voice',
  'posts_text',
  'posts_other',
  'stories',
  'questions',
  'questions_voice',
  'answers',
  'answers_voice',
  'comments',
  // Engagement
  'likes',
  'useful_marks',
  'saves',
  'shares',
  'follows',
  'dms_sent',
  'dm_senders',
  'questions_answered',
  'first_answer_median_min',
  'best_answers',
  'izzat_gained',
  // Pinned and featured posts (founder 2026-12-02)
  'pinned_posts',
  'featured_posts',
  'pinned_featured_likes',
  'pinned_featured_comments',
  'pinned_featured_views',
  // Retention (cohort rows: new members of the day, and how many came back on day N)
  'cohort_members',
  'ret_d1',
  'ret_d7',
  'ret_d30',
  // Moderation workload
  'reports_opened',
  'reports_auto',
  'reports_decided',
  'removals',
  'sanctions',
  'action_median_min',
  'reports_overdue',
  // Funnel
  'applications',
  'applications_approved',
  'joined',
  'first_post',
  'first_answer',
] as const;
export type UstaadAnalyticsMetric = (typeof USTAAD_ANALYTICS_METRICS)[number];

/** How many dimension values one day keeps per dimension (top N by value); the rest are dropped, never "other". */
export const USTAAD_ANALYTICS_TOP_N = 20;

/** One run recomputes this many past days (late answers and reports mature), oldest first. */
export const USTAAD_ANALYTICS_RECOMPUTE_DAYS = 7;
/** Longest range the report accepts (days). */
export const USTAAD_ANALYTICS_MAX_RANGE_DAYS = 120;

/** Stickiness in basis points (DAU ÷ MAU), null without monthly actives. */
export function stickinessBp(dau: number, mau: number): number | null {
  if (mau <= 0) return null;
  return Math.round((Math.max(0, dau) / mau) * 10_000);
}

/** A share in basis points, null when the base is zero. */
export function shareBp(part: number, whole: number): number | null {
  if (whole <= 0) return null;
  return Math.round((Math.max(0, part) / whole) * 10_000);
}

/** Median of a list (null when empty); used by tests and the report's fallback. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? (s[mid] ?? null) : Math.round(((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2);
}
