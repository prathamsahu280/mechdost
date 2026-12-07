/**
 * Izzat for a "Kaam ka" on a post (founder ruling 2026-11-30; spec 23 § 9.1). Before, only "helpful" votes on Ask
 * answers earned Izzat. Rules, all inside the caller's transaction:
 * - never for your own post; one grant per giver and post, ever (idem key `useful:<post>:<giver>`), so turning it off
 *   and on again earns nothing new;
 * - only a counting Ustaad author earns (track `ustaad`, past apprentice/pending, status active or restricted — the
 *   same rule as answers' `counts_for_levels`); sponsored and MechDost-authored posts (`content_type` other than `ugc`)
 *   earn nothing (locked, § 9.1);
 * - anti-farming caps per giver per IST day (`ustaad.izzat.post_useful_giver_daily` across authors,
 *   `ustaad.izzat.post_useful_pair_daily` towards one author); a per-giver advisory lock makes the count and the grant
 *   one step (no read-then-write race between two taps);
 * - turning it off writes one `reversal` row (`useful-rev:<post>:<giver>`); the post leaving "visible" (author hides
 *   it, staff remove or hold it) reverses every grant of the post. Append-only: no edits, idempotent replays.
 */
import { and, eq, sql } from 'drizzle-orm';
import { ustaadIzzatLedger, ustaadMembers, ustaadPosts, ustaadReactions } from '../../schema';
import type { Tx } from '../orders';
import { recordIzzat } from './izzat';
import { readUstaadSettingValues } from './settings';

const PRE_VERIFIED_LEVELS = ['apprentice', 'ustaad_pending'];
const EARNING_STATUSES = ['active', 'restricted'];

const grantKey = (postId: string, giverId: string) => `useful:${postId}:${giverId}`;
const reversalKey = (postId: string, giverId: string) => `useful-rev:${postId}:${giverId}`;

/** Start of today in IST, as a timestamp (business days are IST, CLAUDE.md conventions). */
const IST_DAY_START = sql`(date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')`;

interface PostForIzzat {
  id: string;
  authorId: string;
  contentType: string;
}

/**
 * Grant the post's author Izzat for a new Kaam ka from `giver` (call only when the reaction row was just inserted).
 * Returns the points written: 0 when nothing is earned (own post, author not counting, capped, replay, value 0).
 */
export async function grantUstaadPostUsefulIzzat(
  tx: Tx,
  actor: { userId: string | null },
  post: PostForIzzat,
  giverId: string,
): Promise<number> {
  if (post.authorId === giverId || post.contentType !== 'ugc') return 0;
  const [author] = await tx
    .select({ track: ustaadMembers.track, level: ustaadMembers.level, status: ustaadMembers.status })
    .from(ustaadMembers)
    .where(eq(ustaadMembers.id, post.authorId))
    .limit(1);
  if (
    author?.track !== 'ustaad' ||
    PRE_VERIFIED_LEVELS.includes(author.level) ||
    !EARNING_STATUSES.includes(author.status)
  )
    return 0;

  // One giver at a time: the cap count and the grant below are one step.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`ustaad-useful-izzat:${giverId}`}))`);
  const v = await readUstaadSettingValues(tx, [
    'ustaad.izzat.post_useful_giver_daily',
    'ustaad.izzat.post_useful_pair_daily',
  ]);
  // The settings reader fills defaults (10 and 2), so both are always numbers.
  const giverCap = Number(v['ustaad.izzat.post_useful_giver_daily']);
  const pairCap = Number(v['ustaad.izzat.post_useful_pair_daily']);
  // Grants this giver caused today: their useful reactions today whose grant row was written today (reversed ones
  // still count, so toggling cannot reset the cap).
  const [today] = await tx
    .select({
      all: sql<number>`count(*)::int`,
      pair: sql<number>`count(*) filter (where ${ustaadPosts.authorId} = ${post.authorId})::int`,
    })
    .from(ustaadReactions)
    .innerJoin(ustaadPosts, eq(ustaadPosts.id, ustaadReactions.postId))
    .innerJoin(
      ustaadIzzatLedger,
      eq(ustaadIzzatLedger.idemKey, sql`'useful:' || ${ustaadReactions.postId} || ':' || ${giverId}`),
    )
    .where(
      and(
        eq(ustaadReactions.memberId, giverId),
        eq(ustaadReactions.kind, 'useful'),
        sql`${ustaadIzzatLedger.createdAt} >= ${IST_DAY_START}`,
      ),
    );
  if ((today?.all ?? 0) >= giverCap || (today?.pair ?? 0) >= pairCap) return 0;

  return recordIzzat(tx, actor, {
    memberId: post.authorId,
    reason: 'post_useful_received',
    source: { type: 'post', id: post.id },
    idemKey: grantKey(post.id, giverId),
  });
}

/** Undo one giver's grant on a post (turning Kaam ka off). Writes nothing when there was no grant or it is undone. */
export async function reverseUstaadPostUsefulGrant(
  tx: Tx,
  actor: { userId: string | null },
  postId: string,
  giverId: string,
): Promise<number> {
  const [grant] = await tx
    .select({
      id: ustaadIzzatLedger.id,
      memberId: ustaadIzzatLedger.memberId,
      delta: ustaadIzzatLedger.delta,
    })
    .from(ustaadIzzatLedger)
    .where(eq(ustaadIzzatLedger.idemKey, grantKey(postId, giverId)))
    .limit(1);
  if (!grant || grant.delta <= 0) return 0;
  return recordIzzat(tx, actor, {
    memberId: grant.memberId,
    reason: 'reversal',
    source: { type: 'post', id: postId },
    idemKey: reversalKey(postId, giverId),
    delta: -grant.delta,
    reversesId: grant.id,
  });
}

/**
 * Undo every Kaam ka grant of a post (the post left "visible": the author hid it, staff removed or held it). Idempotent:
 * a grant already reversed is skipped by its reversal key. Returns the total points taken back.
 */
export async function reverseUstaadPostUsefulIzzat(
  tx: Tx,
  actor: { userId: string | null },
  postId: string,
): Promise<number> {
  const grants = await tx
    .select({ idemKey: ustaadIzzatLedger.idemKey })
    .from(ustaadIzzatLedger)
    .where(
      and(
        eq(ustaadIzzatLedger.reasonCode, 'post_useful_received'),
        eq(ustaadIzzatLedger.sourceType, 'post'),
        eq(ustaadIzzatLedger.sourceId, postId),
      ),
    );
  let total = 0;
  for (const g of grants) {
    const giverId = g.idemKey.slice(`useful:${postId}:`.length);
    total += await reverseUstaadPostUsefulGrant(tx, actor, postId, giverId);
  }
  return total;
}
