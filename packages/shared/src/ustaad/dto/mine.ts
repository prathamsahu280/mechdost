/**
 * "My posts" and "Liked / Kaam ka" on the network's Me page (founder 2026-11-30, spec 23 § 21z.8). Private to the
 * member: the API answers only for the caller (the member id comes from the session, never from the request).
 *
 * - My posts mixes my posts (every kind but stories), my questions and my answers, newest first, with the status the
 *   author may see (live, held for review, removed with the moderation reason code). Hidden-by-me (deleted) and
 *   expired items are not listed. Counts are the post's likes (null while `feed.show_like_counts` is off), kaam ka and
 *   replies; a question counts its visible answers, an answer its helpful votes.
 * - Liked / Kaam ka lists the live posts I reacted to, newest reaction first, as full post views (`FeedPage`).
 */
import { z } from 'zod';
import { POST_KINDS, POST_TEMPLATES } from '../codes';
import { PostViewDto } from './feed';

/** What My posts lists; `all` mixes the three. */
export const MY_CONTENT_KINDS = ['post', 'question', 'answer'] as const;
export type MyContentKind = (typeof MY_CONTENT_KINDS)[number];
export const MY_CONTENT_FILTERS = ['all', ...MY_CONTENT_KINDS] as const;
export type MyContentFilter = (typeof MY_CONTENT_FILTERS)[number];

/** The status the author sees: on the network, waiting for a moderator, or taken down (with a reason). */
export const MY_CONTENT_STATUSES = ['live', 'held', 'removed'] as const;
export type MyContentStatus = (typeof MY_CONTENT_STATUSES)[number];

/** Reactions with their own list: a like, or kaam ka (`useful`). */
export const MY_REACTION_TYPES = ['like', 'useful'] as const;
export type MyReactionType = (typeof MY_REACTION_TYPES)[number];

/** The most words of an item a row shows (the item itself opens for the rest). */
export const MY_CONTENT_TEXT_MAX = 2000;

const cursor = z.string().max(300).optional();
const limit = z.coerce.number().int().min(1).max(30).default(20);

export const MyContentQueryDto = z.strictObject({
  kind: z.enum(MY_CONTENT_FILTERS).default('all'),
  cursor,
  limit,
});
export type MyContentQuery = z.infer<typeof MyContentQueryDto>;

export const MyContentItemDto = z.object({
  kind: z.enum(MY_CONTENT_KINDS),
  id: z.uuid(),
  createdAt: z.string(),
  /** A post's kind code (`photo`, `poll`, `document` …); null for questions and answers. */
  postKind: z.enum(POST_KINDS).nullable(),
  /** A post's template (`fix_log`, `tip`, `before_after`); null otherwise. */
  template: z.enum(POST_TEMPLATES).nullable(),
  /** My own words in full, up to 2,000 characters (a question's title, an answer's body, a post's body or fix symptom); may be empty. The screen clamps long text with "Read more". */
  text: z.string(),
  /** The question's public code (`UQ-…`) for a question or an answer; null for a post. */
  code: z.string().nullable(),
  status: z.enum(MY_CONTENT_STATUSES),
  /** A question's own stage while live (`open`, `answered`, `solved`, `closed`); null otherwise. */
  questionStatus: z.enum(['open', 'answered', 'solved', 'closed']).nullable(),
  /** The moderation reason code of a removal (`spam`, `abuse` …); null unless removed. */
  removedReason: z.string().nullable(),
  counts: z.object({
    /** Likes; null when like counts are switched off (`feed.show_like_counts`) or for questions and answers. */
    likes: z.number().int().nullable(),
    /** Kaam ka on a post, helpful votes on an answer; 0 for a question. */
    useful: z.number().int(),
    /** Replies on a post, answers on a question; 0 for an answer. */
    replies: z.number().int(),
  }),
  /** Only a live or held post can be deleted by its author (spec 23 § 7.4); questions and answers have no delete. */
  canDelete: z.boolean(),
  /** A live or held post, a question that is not removed, or an answer of mine: the words can be edited (Q-U-MINE1). */
  canEdit: z.boolean(),
  /** True after an edit: the row shows "Edited". */
  edited: z.boolean(),
  /**
   * The same post view the feed uses, for my live or held posts (founder 2026-12-01: "if it properly even renders the
   * whole post"): the screen renders the real post card with its menu. Null for questions, answers and removed posts.
   */
  post: PostViewDto.nullable(),
});
export type MyContentItem = z.infer<typeof MyContentItemDto>;

export const MyContentCountsDto = z.object({
  post: z.number().int(),
  question: z.number().int(),
  answer: z.number().int(),
});
export type MyContentCounts = z.infer<typeof MyContentCountsDto>;

export const MyContentPageDto = z.object({
  items: z.array(MyContentItemDto),
  nextCursor: z.string().nullable(),
  /** How many of each kind I have (live + held + removed); on the first page only, so the tabs can hide empty kinds. */
  counts: MyContentCountsDto.nullable(),
});
export type MyContentPage = z.infer<typeof MyContentPageDto>;

export const MyReactionsQueryDto = z.strictObject({
  type: z.enum(MY_REACTION_TYPES).default('like'),
  cursor,
  limit,
});
export type MyReactionsQuery = z.infer<typeof MyReactionsQueryDto>;
