/**
 * The member's own lists on Me (founder 2026-11-30, spec 23 § 21z.8): "My posts" (my posts, questions and answers with
 * the status the author may see) and "Liked" / "Kaam ka" (live posts I reacted to). Actor-scoped: every query is
 * bounded by the caller's member id, which comes from the session; nobody can read another member's lists.
 *
 * - My posts: one union of three author-indexed reads (`ustaad_posts (author_id, created_at)`,
 *   `ustaad_questions (asker_id, created_at)`, `ustaad_answers (author_id, created_at)`), newest first, keyset on
 *   `(created_at, id)`. Stories, my deleted (`hidden_author`) and expired items are left out. A removed item carries
 *   the reason code of its latest removal event (`ustaad_events (entity_type, entity_id, occurred_at)`); an answer
 *   under a removed question counts as removed (no reason of its own).
 * - Liked / Kaam ka: my `ustaad_reactions` rows of that kind (`(member_id, created_at)` index), newest first, only
 *   posts that are live (`visible`, not a story), still visible to me (author shown, no block either way) and whose
 *   author I have not muted; hydrated by `ustaadPostsByIds` (which re-checks visibility).
 */
import { and, desc, eq, lt, or, sql, type SQL } from 'drizzle-orm';
import type { FeedPage } from '@mechdost/shared/ustaad/dto/feed';
import {
  MY_CONTENT_TEXT_MAX,
  type MyContentCounts,
  type MyContentItem,
  type MyContentKind,
  type MyContentPage,
  type MyContentQuery,
  type MyContentStatus,
  type MyReactionsQuery,
} from '@mechdost/shared/ustaad/dto/mine';
import type { POST_KINDS, POST_TEMPLATES } from '@mechdost/shared/ustaad/codes';
import { ustaadPosts, ustaadReactions } from '../../schema';
import { decodeCursor, encodeCursor } from '../cursor';
import type { Tx } from '../orders';
import { rowsOf } from '../sql-rows';
import { feedMember, notMuted, postVisibleTo, type UstaadActor } from './feed-common';
import { ustaadPostsByIds } from './posts';
import { readUstaadSettingValues } from './settings';

/** Every item I wrote, one row each: kind, id, time, words, code, raw status and counts. */
function myRows(meId: string): SQL {
  return sql`
    select 'post'::text as kind, p.id, p.created_at, p.kind as post_kind, p.template,
           coalesce(p.body, p.fix_symptom, p.link_title, '') as text, null::text as code,
           p.status as raw_status, null::text as q_status, p.edited_at,
           coalesce(c.likes, 0) as likes, coalesce(c.useful, 0) as useful, coalesce(c.comments, 0) as replies
      from ustaad_posts p left join ustaad_post_counters c on c.post_id = p.id
     where p.author_id = ${meId} and p.kind <> 'story' and p.status in ('visible', 'held', 'removed')
    union all
    select 'question', q.id, q.created_at, null, null, q.title, q.code,
           case when q.status = 'removed' then 'removed' else 'visible' end, q.status, q.edited_at,
           0, 0, (select count(*)::int from ustaad_answers a where a.question_id = q.id and a.status = 'visible')
      from ustaad_questions q
     where q.asker_id = ${meId}
    union all
    select 'answer', a.id, a.created_at, null, null, coalesce(a.body, ''), q.code,
           case when q.status = 'removed' then 'removed' else a.status end, null, a.edited_at,
           0, a.helpful_count, 0
      from ustaad_answers a join ustaad_questions q on q.id = a.question_id
     where a.author_id = ${meId} and a.status in ('visible', 'held', 'removed')`;
}

const STATUS_OF: Record<string, MyContentStatus> = { visible: 'live', held: 'held', removed: 'removed' };

/** My posts, questions and answers, newest first (keyset), with status and counts; counts per kind on page one. */
export async function listUstaadMyContent(
  db: Tx,
  actor: UstaadActor,
  query: MyContentQuery,
): Promise<MyContentPage> {
  const me = await feedMember(db, actor.memberId);
  const cur = query.cursor ? decodeCursor(query.cursor, 'timestamp') : null;
  const conds: SQL[] = [sql`true`];
  if (query.kind !== 'all') conds.push(sql`mc.kind = ${query.kind}`);
  if (cur)
    conds.push(
      sql`(mc.created_at < ${cur.k}::timestamptz or (mc.created_at = ${cur.k}::timestamptz and mc.id < ${cur.id}::uuid))`,
    );
  const rows = rowsOf<{
    kind: MyContentKind;
    id: string;
    k: string;
    post_kind: (typeof POST_KINDS)[number] | null;
    template: (typeof POST_TEMPLATES)[number] | null;
    text: string;
    code: string | null;
    raw_status: string;
    q_status: 'open' | 'answered' | 'solved' | 'closed' | 'removed' | null;
    edited_at: string | null;
    likes: number | string;
    useful: number | string;
    replies: number | string;
    reason: string | null;
  }>(
    await db.execute(sql`
      select mc.kind, mc.id, mc.created_at::text as k, mc.post_kind, mc.template, mc.text, mc.code,
             mc.raw_status, mc.q_status, mc.edited_at, mc.likes, mc.useful, mc.replies,
             case when mc.raw_status = 'removed' then (
               select e.reason_code from ustaad_events e
                where e.entity_type = mc.kind and e.entity_id = mc.id and e.to_status = 'removed'
                order by e.occurred_at desc limit 1) end as reason
        from (${myRows(me.id)}) mc
       where ${sql.join(conds, sql` and `)}
       order by mc.created_at desc, mc.id desc
       limit ${query.limit + 1}`),
  );
  const s = await readUstaadSettingValues(db, ['ustaad.feed.show_like_counts']);
  const showLikes = s['ustaad.feed.show_like_counts'] === true;
  const slice = rows.slice(0, query.limit);
  const last = slice.at(-1);
  // The real post view (the feed's own builder) for my live or held posts; a removed post keeps its summary row.
  const views = new Map(
    (
      await ustaadPostsByIds(
        db,
        actor,
        slice.filter((r) => r.kind === 'post' && r.raw_status !== 'removed').map((r) => r.id),
      )
    ).map((v) => [v.id, v]),
  );
  const items: MyContentItem[] = slice.map((r) => {
    const status = STATUS_OF[r.raw_status] ?? 'removed';
    return {
      kind: r.kind,
      id: r.id,
      createdAt: new Date(r.k).toISOString(),
      postKind: r.post_kind,
      template: r.template,
      text: r.text.slice(0, MY_CONTENT_TEXT_MAX),
      code: r.code,
      status,
      questionStatus:
        status === 'live' && r.q_status !== null && r.q_status !== 'removed' ? r.q_status : null,
      removedReason: status === 'removed' ? r.reason : null,
      counts: {
        likes: r.kind === 'post' && showLikes ? Number(r.likes) : null,
        useful: Number(r.useful),
        replies: Number(r.replies),
      },
      canDelete: r.kind === 'post' && status !== 'removed',
      canEdit: status !== 'removed',
      edited: r.edited_at !== null,
      post: r.kind === 'post' ? (views.get(r.id) ?? null) : null,
    };
  });
  return {
    items,
    nextCursor: rows.length > query.limit && last ? encodeCursor({ k: last.k, id: last.id }) : null,
    counts: cur ? null : await myContentCounts(db, me.id),
  };
}

async function myContentCounts(db: Tx, meId: string): Promise<MyContentCounts> {
  const rows = rowsOf<{ kind: MyContentKind; n: number | string }>(
    await db.execute(sql`select mc.kind, count(*)::int as n from (${myRows(meId)}) mc group by mc.kind`),
  );
  const out: MyContentCounts = { post: 0, question: 0, answer: 0 };
  for (const r of rows) out[r.kind] = Number(r.n);
  return out;
}

/** Live posts I liked (`like`) or marked kaam ka (`useful`), newest reaction first (keyset on the reaction time). */
export async function listUstaadMyReactions(
  db: Tx,
  actor: UstaadActor,
  query: MyReactionsQuery,
): Promise<FeedPage> {
  const me = await feedMember(db, actor.memberId);
  const r = ustaadReactions;
  const p = ustaadPosts;
  const cur = query.cursor ? decodeCursor(query.cursor, 'timestamp') : null;
  const rows = await db
    .select({ id: r.postId, k: sql<string>`${r.createdAt}::text` })
    .from(r)
    .innerJoin(p, eq(p.id, r.postId))
    .where(
      and(
        eq(r.memberId, me.id),
        eq(r.kind, query.type),
        eq(p.status, 'visible'),
        sql`${p.kind} <> 'story'`,
        postVisibleTo(me.id),
        notMuted(me.id),
        cur
          ? or(
              lt(r.createdAt, sql`${cur.k}::timestamptz`),
              and(eq(r.createdAt, sql`${cur.k}::timestamptz`), lt(r.postId, cur.id)),
            )
          : undefined,
      ),
    )
    .orderBy(desc(r.createdAt), desc(r.postId))
    .limit(query.limit + 1);
  const slice = rows.slice(0, query.limit);
  const last = slice.at(-1);
  return {
    items: await ustaadPostsByIds(
      db,
      actor,
      slice.map((x) => x.id),
    ),
    nextCursor: rows.length > query.limit && last ? encodeCursor({ k: last.k, id: last.id }) : null,
  };
}
