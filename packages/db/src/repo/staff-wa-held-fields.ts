import { eq, sql } from 'drizzle-orm';
import { ustaadPosts } from '../schema';
import type { HeldPostFile } from './staff-wa-photo';
import type { Tx } from './orders';
import { rowsOf } from './sql-rows';

/**
 * What the held-post WhatsApp alert shows of a post, column by column (review 2026-12-22). Publish from WhatsApp works only if
 * everything readers would see is in the alert, so this is an allow-list: a column that is not classified does not compile, and
 * `staff-wa-ustaad.test.ts` lists the columns of the post, its files and every table hanging off a post.
 *
 * - `alert`: the alert carries it (words cut at 60 characters are fine).
 * - `internal`: readers never see it, or it only says how the post is laid out or counted.
 * - `curated`: readers see it and the alert does not, but nobody can write in it: a fixed list or rows only staff make (lead
 *   2026-12-22), so it cannot carry words staff did not see. Publish stays possible.
 * - `reader`: readers see it and the alert does not: any value sends Publish to the console.
 * - `special`: has its own rule in `heldPostShowsMore`.
 */
export type HeldFieldClass = 'alert' | 'internal' | 'curated' | 'reader' | 'special';

type PostRow = typeof ustaadPosts.$inferSelect;

export const HELD_POST_COLUMNS = {
  id: 'internal',
  authorId: 'alert',
  cityId: 'alert',
  kind: 'internal',
  template: 'internal',
  /** "Sponsored" is a label readers see: only an ordinary member post passes. */
  contentType: 'special',
  body: 'alert',
  /** Shown under "see original": only the same words as `body` pass. */
  bodyOriginal: 'special',
  correction: 'internal',
  /** The alert shows it only when the post has no body. */
  fixSymptom: 'special',
  fixCause: 'reader',
  fixFix: 'reader',
  /** A code from `USTAAD_SEGMENT_CODES` (CHECK in the database). */
  segmentCode: 'curated',
  /** A row of the admin vehicle catalogue. */
  vehicleModelId: 'curated',
  linkUrl: 'reader',
  videoProvider: 'reader',
  videoId: 'reader',
  videoStartS: 'internal',
  linkTitle: 'reader',
  linkAuthor: 'reader',
  aiGenerated: 'reader',
  status: 'internal',
  heldReasonCode: 'internal',
  expiresAt: 'internal',
  editedAt: 'internal',
  /**
   * "Pinned by MechDost" and "Featured" are labels in our name. The database clears both when a post is held (trigger and CHECK,
   * migration 0140), so a held post has neither; if that ever changes, Publish must not bring the label back unseen.
   */
  pinnedAt: 'reader',
  pinUntil: 'internal',
  pinnedBy: 'internal',
  featuredUntil: 'reader',
  featuredBy: 'internal',
  idemKey: 'internal',
  version: 'internal',
  createdAt: 'alert',
  updatedAt: 'internal',
} as const satisfies Record<keyof PostRow, HeldFieldClass>;

/** Tables with a row per post: `reader` ones send Publish to the console as soon as the post has a row there. */
export const HELD_POST_TABLES = {
  /** Compared file by file with the photo the person was shown (`publishNeedsView`). */
  ustaad_post_media: 'special',
  ustaad_polls: 'reader',
  /** Tags come from the admin list; `heldPostShowsMore` still checks that staff made each one. */
  ustaad_post_tags: 'special',
  // Written by others after the post is out, or numbers.
  ustaad_reactions: 'internal',
  ustaad_saves: 'internal',
  ustaad_comments: 'internal',
  ustaad_story_views: 'internal',
  ustaad_post_counters: 'internal',
  // They point at a post from elsewhere (a shared card in a message, a monthly award); not part of it.
  ustaad_messages: 'internal',
  ustaad_month_awards: 'internal',
} as const satisfies Record<string, HeldFieldClass>;

const filled = (v: unknown): boolean => v !== null && v !== undefined && v !== false && v !== '';

/** Does the post carry anything readers would see that the alert did not say? Files are compared by the caller. */
export async function heldPostShowsMore(
  tx: Tx,
  postId: string,
  files: readonly HeldPostFile[],
): Promise<boolean> {
  const [post] = await tx.select().from(ustaadPosts).where(eq(ustaadPosts.id, postId)).limit(1);
  if (!post) return true;
  const readerColumns = (Object.keys(HELD_POST_COLUMNS) as (keyof PostRow)[]).filter(
    (k) => HELD_POST_COLUMNS[k] === 'reader',
  );
  if (readerColumns.some((k) => filled(post[k]))) return true;
  if (post.contentType !== 'ugc') return true;
  if (filled(post.bodyOriginal) && post.bodyOriginal !== post.body) return true;
  if (filled(post.body) && filled(post.fixSymptom)) return true;
  // A file's own words: a voice or video summary, captions, a before / after label.
  if (files.some((f) => f.hasWords)) return true;
  const [rows] = rowsOf<{ more: boolean }>(
    await tx.execute(sql`select (exists (select 1 from ustaad_polls where post_id = ${postId})
      -- A tag passes only while it is live and ours: from the starter list (nobody's name on it) or last written by a person who
      -- edits tags in the console (their audit rows stay when they leave).
      or exists (select 1 from ustaad_post_tags pt join ustaad_tags g on g.id = pt.tag_id
        where pt.post_id = ${postId} and not (g.active and g.merged_into_id is null
          and (g.updated_by is null or exists (select 1 from audit_log a where a.actor_user_id = g.updated_by
            and a.entity = 'ustaad_tag' and a.actor_role = 'staff'))))) as more`),
  );
  return rows?.more !== false;
}
