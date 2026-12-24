/**
 * Rate rules for every Ustaad route family of spec 23 § 8 (SR-43): per member unless the name says IP. Workstreams
 * B–G use these constants (never inline numbers); 429 answers carry `Retry-After` and the RateLimit headers. Daily
 * caps that are admin settings (`posts.per_day`, `limits.*`, `media.*_per_day`) are enforced in the repositories: the rule in
 * front of such a cap is only a flood guard and sits above the highest value an admin can set, so the setting always wins.
 */
import type { RateRule } from './limiter';

const H = 3600;
const DAY = 86_400;

export const USTAAD_RATE_RULES = {
  // Membership (A)
  membershipWrites: { name: 'ustaad_member_writes', limit: 30, windowSeconds: 600 },
  /** The limit is the admin setting `ustaad.limits.joins_per_day` (read in `routes/ustaad/members.ts`); 3 is its default. */
  join: { name: 'ustaad_join', limit: 3, windowSeconds: DAY },
  memberReads: { name: 'ustaad_member_reads', limit: 120, windowSeconds: 60 },
  // Verification (B)
  vouches: { name: 'ustaad_vouches', limit: 5, windowSeconds: DAY },
  attestPerIp: { name: 'ustaad_attest_ip', limit: 10, windowSeconds: H },
  workshopAttest: { name: 'ustaad_workshop_attest', limit: 60, windowSeconds: 600 },
  // Media (A)
  /**
   * A flood guard, not the member's cap: `ustaad.media.uploads_per_day` (admin 1–200) and `videos_per_day` are enforced as
   * conditional counters in `declareUstaadMedia`. This sits above the setting's maximum so the admin value always wins.
   */
  mediaUploads: { name: 'ustaad_media_uploads', limit: 300, windowSeconds: DAY },
  mediaReadsPerIp: { name: 'ustaad_media_reads_ip', limit: 600, windowSeconds: 60 },
  // Feed and posts (D)
  /** A flood guard: `ustaad.posts.per_day` (admin 1–100) is the member's cap. */
  posts: { name: 'ustaad_posts', limit: 150, windowSeconds: DAY },
  comments: { name: 'ustaad_comments', limit: 30, windowSeconds: H },
  likes: { name: 'ustaad_likes', limit: 100, windowSeconds: DAY },
  /** Saved (2026-11-28): save/unsave of questions, answers, jobs, lessons and collection add/remove. */
  saves: { name: 'ustaad_saves', limit: 200, windowSeconds: DAY },
  stories: { name: 'ustaad_stories', limit: 10, windowSeconds: DAY },
  // Q&A (C)
  questions: { name: 'ustaad_questions', limit: 10, windowSeconds: DAY },
  answers: { name: 'ustaad_answers', limit: 30, windowSeconds: DAY },
  votes: { name: 'ustaad_votes', limit: 100, windowSeconds: DAY },
  // Graph, mentorship, messages (D)
  /** Flood guards, like `newThreads`: `ustaad.limits.follows_per_day` (5–200) and `connect_requests_per_day` (5–100) are the caps. */
  follows: { name: 'ustaad_follows', limit: 300, windowSeconds: DAY },
  connects: { name: 'ustaad_connects', limit: 150, windowSeconds: DAY },
  /** Following and unfollowing hashtags: no setting and no cap of its own in the repository, so this is the limit. */
  tagFollows: { name: 'ustaad_tag_follows', limit: 20, windowSeconds: DAY },
  mentorships: { name: 'ustaad_mentorships', limit: 5, windowSeconds: DAY },
  /** A flood guard: `ustaad.limits.new_threads_per_day` (5–50) is the cap. */
  newThreads: { name: 'ustaad_new_threads', limit: 75, windowSeconds: DAY },
  messages: { name: 'ustaad_messages', limit: 120, windowSeconds: H },
  // Discover (D)
  search: { name: 'ustaad_search', limit: 60, windowSeconds: 60 },
  /** Autocomplete while typing (debounced ~200 ms in the app): its own budget, so typing never eats the search one. */
  suggest: { name: 'ustaad_suggest', limit: 40, windowSeconds: 60 },
  profileViews: { name: 'ustaad_profile_views', limit: 200, windowSeconds: DAY },
  // Location and jobs (E)
  location: { name: 'ustaad_location', limit: 10, windowSeconds: DAY },
  jobs: { name: 'ustaad_jobs', limit: 5, windowSeconds: DAY },
  applications: { name: 'ustaad_applications', limit: 20, windowSeconds: DAY },
  // Learn (C), correction and reports (F)
  learn: { name: 'ustaad_learn', limit: 120, windowSeconds: H },
  correction: { name: 'ustaad_correction', limit: 30, windowSeconds: 600 },
  reports: { name: 'ustaad_reports', limit: 20, windowSeconds: DAY },
  // Share teaser (D), staff (G)
  sharePerIp: { name: 'ustaad_share_ip', limit: 60, windowSeconds: 60 },
  staff: { name: 'ustaad_staff', limit: 300, windowSeconds: 60 },
  /**
   * Member cards a staff reader may see a day in Discover and its suggestions (security review 2026-12-03, L3: no
   * directory scraping from the read-only view; the console's capped search is the bulk tool). Fail closed.
   */
  staffMemberCards: { name: 'ustaad_staff_member_cards', limit: 200, windowSeconds: DAY, failClosed: true },
} as const satisfies Record<string, RateRule>;
