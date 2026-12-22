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
 * - `reader`: readers see it and the alert does not: any value sends Publish to the console.
 * - `special`: has its own rule in `heldPostShowsMore`.
 */
export type HeldFieldClass = 'alert' | 'internal' | 'reader' | 'special';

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
  segmentCode: 'reader',
  vehicleModelId: 'reader',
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
  pinnedAt: 'internal',
  pinUntil: 'internal',
  pinnedBy: 'internal',
  featuredUntil: 'internal',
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
  ustaad_post_tags: 'reader',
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
      or exists (select 1 from ustaad_post_tags where post_id = ${postId})) as more`),
  );
  return rows?.more !== false;
}
