/**
 * First-post reward (founder 2026-12-08; spec 23 § 9.1). The empty feed promises "post first and earn N Hunar Points",
 * so the promise is a ledger rule (code name Izzat), all inside the caller's transaction:
 * - a member's first visible UGC post ever earns `ustaad.izzat.first_post` (default 50, 0 = off), once per member
 *   (idem key `first_post:<member>`; two posts racing both try the same key, the unique index keeps one);
 * - "first" = the author has no other visible or author-hidden post (stories excluded), so members who posted before
 *   the rule existed do not earn it later; stories and sponsored/staff content (`content_type` other than `ugc`) never
 *   earn; a post held by the screen earns when staff release it to visible;
 * - staff removing (or holding) that post writes one reversal row (`first_post-rev:<member>`); the reward is not given
 *   again, because the grant key already exists. The author hiding their own post keeps the points.
 */
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { ustaadIzzatLedger, ustaadPosts } from '../../schema';
import type { Tx } from '../orders';
import { recordIzzat } from './izzat';
import { readUstaadSettingValues } from './settings';

const grantKey = (memberId: string) => `first_post:${memberId}`;
const reversalKey = (memberId: string) => `first_post-rev:${memberId}`;

interface PostForFirst {
  id: string;
  authorId: string;
  kind: string;
  contentType: string;
  status: string;
}

/** The points a member's first post would earn now: 0 once granted (or reversed), after an earlier visible post, or off. */
export async function ustaadFirstPostReward(tx: Tx, memberId: string): Promise<number> {
  const v = await readUstaadSettingValues(tx, ['ustaad.izzat.first_post']);
  const points = Number(v['ustaad.izzat.first_post']);
  if (!Number.isInteger(points) || points <= 0) return 0;
  const [granted] = await tx
    .select({ id: ustaadIzzatLedger.id })
    .from(ustaadIzzatLedger)
    .where(eq(ustaadIzzatLedger.idemKey, grantKey(memberId)))
    .limit(1);
  if (granted) return 0;
  const [earlier] = await tx
    .select({ id: ustaadPosts.id })
    .from(ustaadPosts)
    .where(
      and(
        eq(ustaadPosts.authorId, memberId),
        ne(ustaadPosts.kind, 'story'),
        inArray(ustaadPosts.status, ['visible', 'hidden_author']),
      ),
    )
    .limit(1);
  return earlier ? 0 : points;
}

/** Grant the first-post points for a post that is visible now. Returns the points written (0 when not earned). */
export async function grantUstaadFirstPostIzzat(
  tx: Tx,
  actor: { userId: string | null },
  post: PostForFirst,
): Promise<number> {
  if (post.status !== 'visible' || post.kind === 'story' || post.contentType !== 'ugc') return 0;
  const [earlier] = await tx
    .select({ id: ustaadPosts.id })
    .from(ustaadPosts)
    .where(
      and(
        eq(ustaadPosts.authorId, post.authorId),
        ne(ustaadPosts.id, post.id),
        ne(ustaadPosts.kind, 'story'),
        inArray(ustaadPosts.status, ['visible', 'hidden_author']),
      ),
    )
    .limit(1);
  if (earlier) return 0;
  return recordIzzat(tx, actor, {
    memberId: post.authorId,
    reason: 'first_post',
    source: { type: 'post', id: post.id },
    idemKey: grantKey(post.authorId),
  });
}

/** Same as `grantUstaadFirstPostIzzat`, for a post known only by id (staff released it from held). */
export async function grantUstaadFirstPostIzzatFor(
  tx: Tx,
  actor: { userId: string | null },
  postId: string,
): Promise<number> {
  const [p] = await tx
    .select({
      id: ustaadPosts.id,
      authorId: ustaadPosts.authorId,
      kind: ustaadPosts.kind,
      contentType: ustaadPosts.contentType,
      status: ustaadPosts.status,
    })
    .from(ustaadPosts)
    .where(eq(ustaadPosts.id, postId))
    .limit(1);
  return p ? grantUstaadFirstPostIzzat(tx, actor, p) : 0;
}

/** Staff took the post out of view: reverse its first-post grant, if it earned one (idempotent). */
export async function reverseUstaadFirstPostIzzat(
  tx: Tx,
  actor: { userId: string | null },
  postId: string,
): Promise<number> {
  const [grant] = await tx
    .select({ memberId: ustaadIzzatLedger.memberId, delta: ustaadIzzatLedger.delta })
    .from(ustaadIzzatLedger)
    .where(
      and(
        eq(ustaadIzzatLedger.reasonCode, 'first_post'),
        eq(ustaadIzzatLedger.sourceType, 'post'),
        eq(ustaadIzzatLedger.sourceId, postId),
        sql`${ustaadIzzatLedger.delta} > 0`,
      ),
    )
    .limit(1);
  if (!grant) return 0;
  return recordIzzat(tx, actor, {
    memberId: grant.memberId,
    reason: 'reversal',
    source: { type: 'post', id: postId },
    idemKey: reversalKey(grant.memberId),
    delta: -grant.delta,
  });
}
