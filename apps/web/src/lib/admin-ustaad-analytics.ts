/**
 * View model for Admin → Ustaad → Analytics (founder 2026-12-02; spec 23 § 21-AN). Pure functions so node tests cover
 * them: the ranges, the tile groups (what each number is, how it is derived), and the CSV. Text lives in
 * `ustaad.console.an_*` (every tile key has a label and a "what to improve" hint: unit test).
 */
import type { UstaadAnalyticsReport } from '@mechdost/shared/ustaad/dto/network-analytics';
import { USTAAD_ANALYTICS_SERIES } from '@mechdost/shared/ustaad/dto/network-analytics';
import { addDays } from '@mechdost/shared/growth';
import { istDateString } from '@mechdost/shared/time';

export const ANALYTICS_RANGES = ['7d', '30d', '90d'] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

const DAYS: Record<AnalyticsRange, number> = { '7d': 7, '30d': 30, '90d': 90 };

/** The IST day range ending today. */
export function rangeFor(range: AnalyticsRange, now: Date): { from: string; to: string; days: number } {
  const to = istDateString(now);
  const days = DAYS[range];
  return { from: addDays(to, -(days - 1)), to, days };
}

export interface Tile {
  key: string;
  kind: 'count' | 'bp' | 'min';
  value: number | null;
}

export const TILE_GROUPS = [
  'members',
  'activity',
  'content',
  'engagement',
  'retention',
  'moderation',
  'funnel',
  'pinned',
] as const;

const ratio = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 10_000) : null);

/** Tiles per group, in reading order. Snapshots are end-of-range; the rest are sums over the range. */
export function analyticsTiles(
  d: UstaadAnalyticsReport,
): { key: (typeof TILE_GROUPS)[number]; tiles: Tile[] }[] {
  const n = (k: string) => d.totals[k] ?? 0;
  const count = (key: string, value: number): Tile => ({ key, kind: 'count', value });
  const days = Math.max(1, d.series.length);
  const avgDau = Math.round(n('active_members') / days);
  return [
    {
      key: 'members',
      tiles: [
        count('members_total', d.membersTotal),
        count('members_new', n('members_new')),
        count('members_left', n('members_left')),
        count('members_verified_new', n('members_verified_new')),
      ],
    },
    {
      key: 'activity',
      tiles: [
        count('active_today', d.activeToday),
        count('avg_dau', avgDau),
        count('active_r7', d.activeR7),
        count('active_r30', d.activeR30),
        { key: 'stickiness', kind: 'bp', value: ratio(avgDau, d.activeR30) },
      ],
    },
    {
      key: 'content',
      tiles: [
        count('posts', n('posts')),
        count('questions', n('questions')),
        count('answers', n('answers')),
        count('comments', n('comments')),
        count('voice', n('posts_voice') + n('questions_voice') + n('answers_voice')),
        count('photo', n('posts_photo')),
        count('video', n('posts_video')),
        count('stories', n('stories')),
      ],
    },
    {
      key: 'engagement',
      tiles: [
        count('likes', n('likes')),
        count('useful_marks', n('useful_marks')),
        count('saves', n('saves')),
        count('shares', n('shares')),
        count('follows', n('follows')),
        count('dms_sent', n('dms_sent')),
        { key: 'answer_rate', kind: 'bp', value: ratio(n('questions_answered'), n('questions')) },
        { key: 'first_answer', kind: 'min', value: d.firstAnswerMedianMin },
        { key: 'best_rate', kind: 'bp', value: ratio(n('best_answers'), n('questions_answered')) },
        count('izzat_gained', n('izzat_gained')),
      ],
    },
    {
      key: 'retention',
      tiles: [
        count('cohort_members', d.retention.cohortMembers),
        { key: 'ret_d1', kind: 'bp', value: d.retention.d1Bp },
        { key: 'ret_d7', kind: 'bp', value: d.retention.d7Bp },
        { key: 'ret_d30', kind: 'bp', value: d.retention.d30Bp },
      ],
    },
    {
      key: 'moderation',
      tiles: [
        count('reports_opened', n('reports_opened')),
        count('reports_auto', n('reports_auto')),
        count('removals', n('removals')),
        count('sanctions', n('sanctions')),
        { key: 'action_time', kind: 'min', value: d.actionMedianMin },
        {
          key: 'report_rate',
          kind: 'count',
          value: n('posts') > 0 ? Math.round((n('reports_opened') / n('posts')) * 1000) : 0,
        },
      ],
    },
    {
      key: 'funnel',
      tiles: [
        count('applications', n('applications')),
        count('applications_approved', n('applications_approved')),
        count('joined', n('joined')),
        count('first_post', n('first_post')),
        count('first_answer_people', n('first_answer')),
      ],
    },
    {
      key: 'pinned',
      tiles: [
        count('pinned_posts', d.pinnedPosts),
        count('featured_posts', d.featuredPosts),
        count('pinned_likes', n('pinned_featured_likes')),
        count('pinned_comments', n('pinned_featured_comments')),
      ],
    },
  ];
}

/** Every tile key (the i18n test checks each has a label and a hint in both languages). */
export const TILE_KEYS = [
  'members_total',
  'members_new',
  'members_left',
  'members_verified_new',
  'active_today',
  'avg_dau',
  'active_r7',
  'active_r30',
  'stickiness',
  'posts',
  'questions',
  'answers',
  'comments',
  'voice',
  'photo',
  'video',
  'stories',
  'likes',
  'useful_marks',
  'saves',
  'shares',
  'follows',
  'dms_sent',
  'answer_rate',
  'first_answer',
  'best_rate',
  'izzat_gained',
  'cohort_members',
  'ret_d1',
  'ret_d7',
  'ret_d30',
  'reports_opened',
  'reports_auto',
  'removals',
  'sanctions',
  'action_time',
  'report_rate',
  'applications',
  'applications_approved',
  'joined',
  'first_post',
  'first_answer_people',
  'pinned_posts',
  'featured_posts',
  'pinned_likes',
  'pinned_comments',
] as const;

const cell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The day series and the range totals as CSV (counts only; no handles, even for staff who see them). */
export function analyticsCsv(d: UstaadAnalyticsReport): string {
  const head = ['day', ...USTAAD_ANALYTICS_SERIES];
  const lines = [head.join(',')];
  for (const day of d.series)
    lines.push([day.day, ...USTAAD_ANALYTICS_SERIES.map((k) => day.values[k] ?? 0)].map(cell).join(','));
  lines.push('');
  lines.push('metric,total');
  for (const [k, v] of Object.entries(d.totals).sort(([a], [b]) => (a < b ? -1 : 1)))
    lines.push(`${cell(k)},${cell(v)}`);
  return `${lines.join('\n')}\n`;
}
