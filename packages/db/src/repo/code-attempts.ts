import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  CODE_ATTEMPT_KEEP_DAYS,
  CODE_ATTEMPT_WINDOW_MINUTES,
  type CodeAttemptKind,
  type CodeAttemptMark,
  type CodeAttemptNote,
  type CodeAttemptState,
  type CodeAttemptStep,
} from '@mechdost/shared/code-attempts';
import type { DeviceKind } from '@mechdost/shared/devices';
import { codeAttemptFrom, codeAttemptMarkMachine } from '@mechdost/shared/state';
import { auditLog, authCodeAttempts as attempts, users } from '../schema';
import { decodeCursor, encodeCursor, pageSize } from './cursor';
import { ConflictError, NotFoundError } from './errors';
import type { Tx } from './orders';
import { rowsOf } from './sql-rows';

/**
 * Who asked for a sign-in code (founder 2026-12-24, migration 0182, spec 01 "Who asked for a code"). The browser's reports are
 * hints by nobody in particular: they only move a row forward (`codeAttemptMachine`), each as one conditional statement, and tell
 * the caller nothing. Our own sign-in finishes an attempt and takes the number out of every row of its owner. A number never goes
 * into the audit log, a log line or an event: those are kept for ever.
 */
export interface CodeStepInput {
  /** E.164. */
  phone: string;
  kind: CodeAttemptKind;
  step: CodeAttemptStep;
  /** Google's or the browser's code when a step failed. */
  code: string | null;
  language: 'en' | 'hi';
  deviceKind: DeviceKind;
  /** The verified Firebase account, for a confirmed code. */
  firebaseUid: string | null;
}

/** Note one step. Asking for a code opens the attempt; a typed code belongs to the open one, and without one it is dropped. */
export async function recordCodeStep(db: Tx, input: CodeStepInput): Promise<void> {
  const { phone, kind, step, language, deviceKind } = input;
  const now = sql`now()`;
  const failStep =
    step === 'send_failed' ? ('send' as const) : step === 'confirm_failed' ? ('confirm' as const) : null;
  const failure = failStep && { failStep, failCode: input.code ?? 'unknown' };
  const change = {
    status: sql<string>`case when ${inArray(attempts.status, codeAttemptFrom(step))} then ${step} else ${attempts.status} end`,
    language,
    deviceKind,
    lastEventAt: now,
    ...failure,
    ...(step === 'requested' ? { requestCount: sql`${attempts.requestCount} + 1` } : {}),
    ...(step === 'sent' ? { sentAt: now } : {}),
    ...(step === 'send_failed' ? { sendFailedAt: now } : {}),
    ...(step === 'confirm_failed'
      ? { confirmFailedAt: now, wrongCodeCount: sql`${attempts.wrongCodeCount} + 1` }
      : {}),
    ...(step === 'confirmed'
      ? {
          confirmedAt: now,
          userId: sql`coalesce(${attempts.userId}, (select ${users.id} from ${users}
            where ${users.firebaseUid} = ${input.firebaseUid} and ${users.deletedAt} is null))`,
        }
      : {}),
  };
  const mine = and(eq(attempts.phone, phone), eq(attempts.kind, kind), attempts.open);
  if (step === 'confirm_failed' || step === 'confirmed') {
    await db.update(attempts).set(change).where(mine);
    return;
  }
  await db.transaction(async (tx) => {
    await tx
      .update(attempts)
      .set({ open: false })
      .where(
        and(
          mine,
          sql`${attempts.lastEventAt} <= now() - make_interval(mins => ${CODE_ATTEMPT_WINDOW_MINUTES})`,
        ),
      );
    await tx
      .insert(attempts)
      .values({
        phone,
        kind,
        status: step,
        language,
        deviceKind,
        ...failure,
        ...(step === 'sent' ? { sentAt: now } : {}),
        ...(step === 'send_failed' ? { sendFailedAt: now } : {}),
      })
      .onConflictDoUpdate({
        target: [attempts.phone, attempts.kind],
        targetWhere: sql`${attempts.open}`,
        set: change,
      });
  });
}

/**
 * The owner of `phone` is signed in: the attempt under way is finished, and no row keeps the number any longer (the account has
 * it). Rows of earlier days keep how far they got.
 */
export async function finishCodeAttempts(db: Tx, input: { userId: string; phone: string }): Promise<void> {
  const underWay = sql`(${attempts.open} and ${inArray(attempts.status, codeAttemptFrom('finished'))}
    and ${attempts.lastEventAt} > now() - make_interval(mins => ${CODE_ATTEMPT_WINDOW_MINUTES}))`;
  await db
    .update(attempts)
    .set({
      status: sql`case when ${underWay} then 'finished' else ${attempts.status} end`,
      finishedAt: sql`case when ${underWay} then now() else ${attempts.finishedAt} end`,
      open: false,
      phone: null,
      userId: input.userId,
    })
    .where(eq(attempts.phone, input.phone));
}

export type CodeAttemptView = 'unfinished' | 'all';
export interface CodeAttemptItem {
  id: string;
  /** From the account once its owner is signed in. */
  phone: string | null;
  kind: CodeAttemptKind;
  status: CodeAttemptState;
  language: 'en' | 'hi';
  deviceKind: DeviceKind;
  failStep: 'send' | 'confirm' | null;
  failCode: string | null;
  requestCount: number;
  wrongCodeCount: number;
  requestedAt: string;
  lastEventAt: string;
  /** An account with this number exists now (it is made when "Create account" is pressed). */
  hasAccount: boolean;
  mark: CodeAttemptMark | null;
  markNote: CodeAttemptNote | null;
  markedAt: string | null;
  markedBy: string | null;
  markVersion: number;
  /** The last mark on another attempt of the same number: somebody may have called already. */
  earlierMark: { mark: CodeAttemptMark; note: CodeAttemptNote; at: string; by: string | null } | null;
}

/**
 * The staff list, newest first. `unfinished`: sign-ups only, one line per number (its newest attempt), without the people who
 * are in by now and the ones marked as sorted. Reading numbers leaves an audit row: who, which list, how many.
 */
export async function listCodeAttempts(
  db: Tx,
  input: { view: CodeAttemptView; viewerId: string; cursor: string | null; limit: number },
): Promise<{ items: CodeAttemptItem[]; nextCursor: string | null }> {
  const limit = pageSize(input.limit, 25, 100);
  const after = input.cursor ? sql`and a.id < ${decodeCursor(input.cursor).id}::uuid` : sql``;
  const which =
    input.view === 'all'
      ? sql`true`
      : sql`a.kind = 'signup' and a.phone is not null and a.mark is distinct from 'sorted'
          and not exists (select 1 from auth_code_attempts n
            where n.phone = a.phone and n.kind = 'signup' and n.id > a.id)`;
  const iso = (column: string) =>
    sql.raw(`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`);
  const rows = rowsOf<CodeAttemptItem>(
    await db.execute(sql`
      select a.id, coalesce(a.phone, u.phone) as "phone", a.kind, a.status, a.language, a.device_kind as "deviceKind",
        a.fail_step as "failStep", a.fail_code as "failCode", a.request_count as "requestCount",
        a.wrong_code_count as "wrongCodeCount", ${iso('a.requested_at')} as "requestedAt",
        ${iso('a.last_event_at')} as "lastEventAt",
        (u.id is not null or exists (select 1 from users x where x.phone = a.phone and x.deleted_at is null)) as "hasAccount",
        a.mark, a.mark_note as "markNote", ${iso('a.marked_at')} as "markedAt", m.name as "markedBy",
        a.mark_version as "markVersion",
        (select json_build_object('mark', e.mark, 'note', e.mark_note, 'at', ${iso('e.marked_at')}, 'by', em.name)
          from auth_code_attempts e left join users em on em.id = e.marked_by
          where e.phone = a.phone and e.id <> a.id and e.mark is not null
          order by e.marked_at desc limit 1) as "earlierMark"
      from auth_code_attempts a
      left join users u on u.id = a.user_id and u.deleted_at is null
      left join users m on m.id = a.marked_by
      where ${which} ${after}
      order by a.id desc limit ${limit + 1}`),
  );
  const items = rows.slice(0, limit);
  if (items.length > 0)
    await db.insert(auditLog).values({
      actorUserId: input.viewerId,
      actorRole: 'admin',
      action: 'code_attempt.numbers_viewed',
      entity: 'code_attempt',
      after: { view: input.view, count: items.length },
    });
  const last = items.at(-1);
  return { items, nextCursor: rows.length > limit && last ? encodeCursor({ k: '', id: last.id }) : null };
}

/** Called or sorted, with a note code. `markVersion` is what the staff member saw: whoever comes second is told (409). */
export async function markCodeAttempt(
  db: Tx,
  input: {
    id: string;
    markVersion: number;
    mark: CodeAttemptMark;
    note: CodeAttemptNote;
    staffUserId: string;
  },
): Promise<{ mark: CodeAttemptMark; note: CodeAttemptNote; markVersion: number }> {
  const { id, mark, note, staffUserId } = input;
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select({ mark: attempts.mark, note: attempts.markNote })
      .from(attempts)
      .where(eq(attempts.id, id));
    if (!before) throw new NotFoundError('Attempt not found');
    const [row] = await tx
      .update(attempts)
      .set({
        mark,
        markNote: note,
        markedBy: staffUserId,
        markedAt: sql`now()`,
        markVersion: sql`${attempts.markVersion} + 1`,
      })
      .where(and(eq(attempts.id, id), eq(attempts.markVersion, input.markVersion)))
      .returning({ markVersion: attempts.markVersion });
    if (!row) throw new ConflictError('Someone else has just marked this number; reload', 'STALE_MARK');
    // `markVersion` matched, so `before` is what this change replaced.
    codeAttemptMarkMachine.assert((before.mark ?? 'none') as 'none' | CodeAttemptMark, mark, 'admin');
    await tx.insert(auditLog).values({
      actorUserId: staffUserId,
      actorRole: 'admin',
      action: 'code_attempt.marked',
      entity: 'code_attempt',
      entityId: id,
      before,
      after: { mark, note },
    });
    return { mark, note, markVersion: row.markVersion };
  });
}

/** Deletes, in batches, every attempt whose first request is older than the days the privacy text promises. */
export async function purgeCodeAttempts(db: Tx, batch = 1000): Promise<number> {
  let total = 0;
  for (;;) {
    const gone = rowsOf<{ id: string }>(
      await db.execute(sql`delete from auth_code_attempts where id in (
        select id from auth_code_attempts
        where requested_at < now() - make_interval(days => ${CODE_ATTEMPT_KEEP_DAYS}) limit ${batch}) returning id`),
    );
    total += gone.length;
    if (gone.length < batch) return total;
  }
}
