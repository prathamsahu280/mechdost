/**
 * The weekly summary of the Mechanic Network (spec 23 § 12; setting `ustaad.notify.digest`; founder 2026-12-24 "Digest sounds
 * good"): one bell a week per member, and a push when they allow it, instead of a bell a day for each liked post. When it goes
 * out is `digestWeekDue` (Monday from 09:00, Tuesday to catch up); the worker calls this once an hour and most calls are over
 * before the first query.
 *
 * It counts what the member missed in the last full week: new answers to their questions, new replies on their posts and
 * comments, and new questions in their trade in their city, each only since they were last in the network (and never from before
 * visits were written down, `DIGEST_VISITS_KNOWN_FROM`); and the likes of the whole week. While the summary is off a liked post has
 * its own daily bell: only likes after the last such bell count, so switching the summary on repeats nothing. Nothing above zero =
 * no notice. People blocked either way, hidden authors, and held or removed content never count.
 *
 * Once per member and ISO week: the week is part of the notice's dedupe key (UNIQUE per person), so a second run or a second
 * worker writes nothing. The bell, the push row and the analytics event are one transaction per member.
 */
import { sql } from 'drizzle-orm';
import { ustaadWeeklySummary } from '@mechdost/shared/notice-catalogue';
import {
  DIGEST_VISITS_KNOWN_FROM,
  digestWeekDue,
  type DigestCounts,
  type DigestWeek,
} from '@mechdost/shared/ustaad/weekly-digest';
import { SWEEP_BUDGET_MS } from '../engagement';
import { recordServerEvent } from '../events';
import type { Tx } from '../orders';
import { num, rowsOf } from '../sql-rows';
import { notifyUstaad } from './notify';
import { readUstaadSettingValues, ustaadOpenToMembers } from './settings';

export interface WeeklyDigestResult {
  /** `time` = not the day or the hour; `off` = switched off, or members cannot open the network. */
  skipped: 'time' | 'off' | null;
  sent: number;
  failed: number;
}

interface DigestRow extends DigestCounts {
  memberId: string;
  userId: string;
  cityId: string;
}

export async function sendUstaadWeeklyDigests(
  db: Tx,
  opts: {
    now?: Date;
    batch?: number;
    /** For tests: members' visits are known from here (default `DIGEST_VISITS_KNOWN_FROM`). */
    visitsKnownFrom?: Date;
    onError?: (memberId: string, err: unknown) => void;
  } = {},
): Promise<WeeklyDigestResult> {
  const result: WeeklyDigestResult = { skipped: null, sent: 0, failed: 0 };
  const week = digestWeekDue(opts.now ?? new Date());
  if (!week) return { ...result, skipped: 'time' };
  const s = await readUstaadSettingValues(db, ['ustaad.notify.digest']);
  if (s['ustaad.notify.digest'] !== true || !(await ustaadOpenToMembers(db)))
    return { ...result, skipped: 'off' };
  const batch = opts.batch ?? 200;
  const known = opts.visitsKnownFrom ?? DIGEST_VISITS_KNOWN_FROM;
  // A run ends within the worker's own deadline, also when nobody on a page has anything to hear. The next one starts again and
  // leaves out everyone already told (their bell rows say who).
  const deadline = Date.now() + SWEEP_BUDGET_MS;
  let afterId: string | null = null;
  while (Date.now() < deadline) {
    const page: { ids: string[]; due: DigestRow[] } = await digestPage(db, week, known, afterId, batch);
    for (const row of page.due) {
      if (Date.now() >= deadline) return result;
      try {
        if (await db.transaction((tx) => writeDigest(tx, week, row))) result.sent += 1;
      } catch (err) {
        result.failed += 1;
        opts.onError?.(row.memberId, err);
      }
    }
    afterId = page.ids.at(-1) ?? null;
    if (page.ids.length < batch) return result;
  }
  return result;
}

async function writeDigest(tx: Tx, week: DigestWeek, row: DigestRow): Promise<boolean> {
  const { answers, replies, likes, questions } = row;
  const counts = { answers, replies, likes, questions };
  const written = await notifyUstaad(tx, 'ustaad.weekly_digest', {
    userId: row.userId,
    entityId: row.memberId,
    version: week.key,
    params: (locale) => ({ summary: ustaadWeeklySummary(locale, counts) }),
  });
  if (written)
    await recordServerEvent(tx, 'ustaad_weekly_digest_sent', {
      userId: row.userId,
      cityId: row.cityId,
      props: { week: week.key, ...counts },
    });
  return written;
}

/** An author the member may see: active, not restricted, and no block between the two. */
const shown = (
  author: ReturnType<typeof sql>,
) => sql`exists (select 1 from ustaad_members au where au.id = ${author}
    and au.status = 'active' and au.restricted_mode = 'none')
  and not exists (select 1 from ustaad_blocks bl where (bl.member_id = ${author} and bl.target_id = m.id)
    or (bl.member_id = m.id and bl.target_id = ${author}))`;

/** The next members by id who were not told yet this week, and those of them with something to hear. */
async function digestPage(
  db: Tx,
  week: DigestWeek,
  visitsKnownFrom: Date,
  afterId: string | null,
  batch: number,
): Promise<{ ids: string[]; due: DigestRow[] }> {
  const from = sql`${week.from.toISOString()}::timestamptz`;
  const to = sql`${week.to.toISOString()}::timestamptz`;
  const known = sql`${visitsKnownFrom.toISOString()}::timestamptz`;
  const rows = rowsOf<{
    id: string;
    user_id: string;
    city_id: string;
    answers: unknown;
    replies: unknown;
    likes: unknown;
    questions: unknown;
  }>(
    await db.execute(sql`
      with m as (
        select id, user_id, city_id, greatest(${from}, ${known}, last_active_at) as since
        from ustaad_members um
        where status = 'active' and restricted_mode = 'none' ${afterId ? sql`and id > ${afterId}::uuid` : sql``}
          and not exists (select 1 from notifications n where n.user_id = um.user_id
            and n.dedupe_key = 'ustaad.weekly_digest:' || um.id || ':v' || ${week.key}::text)
        order by id limit ${batch}
      )
      select m.id, m.user_id, m.city_id,
        (select count(*) from ustaad_questions q join ustaad_answers a on a.question_id = q.id
           where q.asker_id = m.id and q.status <> 'removed' and a.status = 'visible' and a.author_id <> m.id
             and a.created_at >= m.since and a.created_at < ${to} and ${shown(sql`a.author_id`)}) as answers,
        (select count(*) from ustaad_comments c join ustaad_posts p on p.id = c.post_id
           left join ustaad_comments parent on parent.id = c.parent_id
           where (p.author_id = m.id or parent.author_id = m.id) and p.status = 'visible' and c.status = 'visible'
             and c.author_id <> m.id and c.created_at >= m.since and c.created_at < ${to}
             and ${shown(sql`c.author_id`)}) as replies,
        (select count(*) from ustaad_posts p join ustaad_reactions r on r.post_id = p.id
           where p.author_id = m.id and p.status = 'visible' and r.kind = 'like' and r.member_id <> m.id
             and r.created_at >= ${from} and r.created_at < ${to} and ${shown(sql`r.member_id`)}
             and not exists (select 1 from notifications n where n.user_id = m.user_id and n.kind = 'ustaad.likes_digest'
               and n.entity_id = p.id::text and n.created_at >= r.created_at)) as likes,
        (select count(*) from ustaad_questions q
           where q.created_at >= m.since and q.created_at < ${to} and q.status in ('open', 'answered')
             and (q.city_id = m.city_id or q.reach = 'state') and q.asker_id <> m.id
             and exists (select 1 from ustaad_member_specialities sp where sp.member_id = m.id
               and sp.code in (q.segment_code, q.work_code))
             and not exists (select 1 from ustaad_reports rp where rp.target_type = 'question' and rp.target_id = q.id
               and rp.status in ('open', 'in_review'))
             and ${shown(sql`q.asker_id`)}) as questions
      from m order by m.id`),
  );
  return {
    ids: rows.map((r) => r.id),
    due: rows
      .map((r) => ({
        memberId: r.id,
        userId: r.user_id,
        cityId: r.city_id,
        answers: num(r.answers),
        replies: num(r.replies),
        likes: num(r.likes),
        questions: num(r.questions),
      }))
      .filter((r) => r.answers + r.replies + r.likes + r.questions > 0),
  };
}
