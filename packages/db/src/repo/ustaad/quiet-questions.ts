/**
 * Quiet questions close by themselves (spec 23 § 7.5 "inactivity"; setting `ustaad.qa.auto_close_days`; founder
 * 2026-12-24). The worker calls this once an hour in the daytime; a run that finds nothing is one read.
 *
 * Activity is the newest change of the question or of any of its answers: asked, edited, answered, an answer edited or
 * marked helpful. Only `open` and `answered` questions close, through the shared machine with a conditional UPDATE on
 * (id, status, version) and an append-only event. A question with a report waiting for staff is left alone: a held one is
 * published by that decision. A closed question stays readable and takes no new answer.
 *
 * The asker hears it once a day at most: one bell with the number of questions closed in that run (50 at most in one run).
 */
import { sql } from 'drizzle-orm';
import { inEngagementQuietHours } from '@mechdost/shared/engagement';
import { ustaadQuestionMachine } from '@mechdost/shared/state';
import { istDateString } from '@mechdost/shared/time';
import { SWEEP_BUDGET_MS } from '../engagement';
import { resolveNotices } from '../notices';
import type { Tx } from '../orders';
import { rowsOf } from '../sql-rows';
import { recordUstaadEvent } from './events';
import { notifyUstaad } from './notify';
import { readUstaadSettingValues, ustaadOpenToMembers } from './settings';

const DAY_MS = 86_400_000;
/** Questions of one asker closed (and locked) in one transaction; more wait for the next hour. */
const PER_ASKER = 50;

export interface QuietQuestionsResult {
  /** `quiet` = night in India; `off` = the network is not open to members, so nobody can answer. */
  skipped: 'quiet' | 'off' | null;
  /** Askers with something to close in this run. */
  asked: number;
  closed: number;
  failed: number;
}

/** Open or answered, no change since `before`, and no report waiting for staff. */
const quietSince = (before: Date) => sql`q.status in ('open', 'answered')
  and q.updated_at < ${before.toISOString()}::timestamptz
  and not exists (select 1 from ustaad_answers a where a.question_id = q.id
    and a.updated_at >= ${before.toISOString()}::timestamptz)
  and not exists (select 1 from ustaad_reports r where r.target_type = 'question' and r.target_id = q.id
    and r.status in ('open', 'in_review'))`;

export async function closeQuietUstaadQuestions(
  db: Tx,
  opts: { now?: Date; askers?: number; onError?: (askerId: string, err: unknown) => void } = {},
): Promise<QuietQuestionsResult> {
  const now = opts.now ?? new Date();
  const result: QuietQuestionsResult = { skipped: null, asked: 0, closed: 0, failed: 0 };
  if (inEngagementQuietHours(now)) return { ...result, skipped: 'quiet' };
  if (!(await ustaadOpenToMembers(db))) return { ...result, skipped: 'off' };
  const s = await readUstaadSettingValues(db, ['ustaad.qa.auto_close_days']);
  const days = Number(s['ustaad.qa.auto_close_days']);
  const before = new Date(now.getTime() - days * DAY_MS);
  const askers = rowsOf<{ asker_id: string }>(
    await db.execute(sql`select distinct q.asker_id from ustaad_questions q where ${quietSince(before)}
      order by q.asker_id limit ${opts.askers ?? 200}`),
  );
  // A run ends within the worker's own deadline; the rest is found again an hour later.
  const deadline = Date.now() + SWEEP_BUDGET_MS;
  for (const { asker_id: askerId } of askers) {
    if (Date.now() >= deadline) break;
    try {
      const closed = await db.transaction((tx) => closeOfAsker(tx, askerId, before, days, now));
      result.closed += closed;
      if (closed > 0) result.asked += 1;
    } catch (err) {
      result.failed += 1;
      opts.onError?.(askerId, err);
    }
  }
  return result;
}

async function closeOfAsker(tx: Tx, askerId: string, before: Date, days: number, now: Date): Promise<number> {
  const due = rowsOf<{
    id: string;
    code: string;
    status: 'open' | 'answered';
    version: number;
    city_id: string;
  }>(
    await tx.execute(sql`select q.id, q.code, q.status, q.version, q.city_id from ustaad_questions q
      where q.asker_id = ${askerId}::uuid and ${quietSince(before)} order by q.created_at
      limit ${PER_ASKER} for no key update of q`),
  );
  const closed: { id: string; code: string }[] = [];
  for (const q of due) {
    ustaadQuestionMachine.assert(q.status, 'closed', 'system');
    // The rows are locked from here on, and an answer takes the same lock (`answerUstaadQuestion`), so none can arrive any more.
    // One that was being saved while the read above waited for it is in no version, and that read did not see it: the quiet rule
    // is asked again here.
    const moved = rowsOf<{ id: string }>(
      await tx.execute(sql`update ustaad_questions q set status = 'closed'
        where q.id = ${q.id}::uuid and q.status = ${q.status} and q.version = ${q.version} and ${quietSince(before)}
        returning q.id`),
    );
    // Changed since it was read (an answer, an edit, another worker): not quiet any more, or already closed.
    if (moved.length === 0) continue;
    await recordUstaadEvent(
      tx,
      {
        entityType: 'question',
        entityId: q.id,
        kind: 'closed',
        fromStatus: q.status,
        toStatus: 'closed',
        reasonCode: 'inactive',
        actorId: null,
        actorRole: 'system',
        cityId: q.city_id,
        props: { days },
      },
      {
        name: 'ustaad_question_closed',
        memberId: askerId,
        userId: null,
        props: { questionCode: q.code, reason: 'inactive', from: q.status },
      },
    );
    closed.push({ id: q.id, code: q.code });
  }
  if (closed.length === 0) return 0;
  // "A question needs an Ustaad" asks for something that is over.
  await resolveNotices(tx, { kinds: ['ustaad.question_waiting'], entityIds: closed.map((q) => q.id) });
  const [asker] = rowsOf<{ user_id: string }>(
    await tx.execute(
      sql`select user_id from ustaad_members where id = ${askerId}::uuid and status in ('active', 'restricted')`,
    ),
  );
  const only = closed.length === 1 ? closed[0] : undefined;
  if (asker)
    await notifyUstaad(tx, 'ustaad.questions_closed', {
      userId: asker.user_id,
      entityId: askerId,
      version: istDateString(now),
      params: { count: closed.length, days },
      linkParams: only ? { questionCode: only.code } : {},
    });
  return closed.length;
}
