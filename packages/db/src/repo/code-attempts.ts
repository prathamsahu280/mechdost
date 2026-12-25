import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  CODE_ATTEMPT_KEEP_DAYS,
  CODE_ATTEMPT_WINDOW_MINUTES,
  type CodeAttemptKind,
  type CodeAttemptMark,
  type CodeAttemptNote,
  type CodeAttemptState,
  type CodeAttemptStep,
  knownFailCode,
} from '@mechdost/shared/code-attempts';
import { maskPhone } from '@mechdost/shared/contact-mask';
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
interface Reported {
  /** E.164. */
  phone: string;
  kind: CodeAttemptKind;
  language: 'en' | 'hi';
  deviceKind: DeviceKind;
}
export interface CodeStepInput extends Reported {
  /** Anybody may claim these. A confirmed code is not claimed but proven: {@link confirmCodeAttempt}. */
  step: Exclude<CodeAttemptStep, 'confirmed'>;
  /** Google's or the browser's code when a step failed. */
  code: string | null;
}

const now = sql`now()`;
const furthest = (step: CodeAttemptStep) =>
  sql<string>`case when ${inArray(attempts.status, codeAttemptFrom(step))} then ${step} else ${attempts.status} end`;
const openRow = (of: Pick<Reported, 'phone' | 'kind'>) =>
  and(eq(attempts.phone, of.phone), eq(attempts.kind, of.kind), attempts.open);

/**
 * The code for `phone` was right. `phone` and `firebaseUid` are the two claims of **one verified token** (the session that code
 * made), never what a request says. The account is linked when there is one with this very number.
 */
export async function confirmCodeAttempt(db: Tx, input: Reported & { firebaseUid: string }): Promise<void> {
  const { phone, language, deviceKind, firebaseUid } = input;
  await db
    .update(attempts)
    .set({
      status: furthest('confirmed'),
      language,
      deviceKind,
      lastEventAt: now,
      confirmedAt: now,
      userId: sql`coalesce(${attempts.userId}, (select ${users.id} from ${users}
        where ${users.firebaseUid} = ${firebaseUid} and ${users.phone} = ${phone} and ${users.deletedAt} is null))`,
    })
    .where(openRow(input));
}

/** Note one step. Asking for a code opens the attempt; a typed code belongs to the open one, and without one it is dropped. */
export async function recordCodeStep(db: Tx, input: CodeStepInput): Promise<void> {
  const { phone, kind, step, language, deviceKind } = input;
  const failStep =
    step === 'send_failed' ? ('send' as const) : step === 'confirm_failed' ? ('confirm' as const) : null;
  const failure = failStep && { failStep, failCode: knownFailCode(input.code ?? '') };
  const change = {
    status: furthest(step),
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
  };
  const mine = openRow(input);
  if (step === 'confirm_failed') {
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

/** A line of the "unfinished" list (`auth_code_attempts a`): one per number, not sorted by staff. Also Home's count. */
export const UNFINISHED_SIGNUP = sql`a.kind = 'signup' and a.phone is not null and a.mark is distinct from 'sorted'
  and not exists (select 1 from auth_code_attempts n
    where n.phone = a.phone and n.kind = 'signup' and n.id > a.id)`;
export interface CodeAttemptItem {
  id: string;
  /** In full only for someone without a finished account, or for a viewer who may read contact details; else its last digits. */
  phone: string | null;
  phoneMasked: boolean;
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
  /**
   * What stands behind the number now. `started`: "Create account" was pressed and the last step failed, so nothing says that anybody
   * was ever signed in: no email (alone it would not do, it is saved a moment after the first sign-in or not at all), no role, no
   * session, no attempt whose number a sign-in has cleared.
   */
  account: 'none' | 'started' | 'ready';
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
 * are in by now and the ones marked as sorted.
 *
 * The full number is there to call people who have no working account (spec 13). A customer's, a partner's and a staff member's number
 * is masked here like on every other staff screen, for a viewer without `customers:read_pii`: whoever has a finished account, and
 * every reset and staff attempt. When it is not certain that an account is unfinished, it is masked too: a sign-in clears the number of
 * its attempts, but those rows go after 30 days, so an account about that old is not taken at its word. Full numbers read leave an
 * audit row: who, which list, how many.
 */
export async function listCodeAttempts(
  db: Tx,
  input: {
    view: CodeAttemptView;
    viewerId: string;
    /** The viewer holds `customers:read_pii`. */
    canReadPii: boolean;
    cursor: string | null;
    limit: number;
  },
): Promise<{ items: CodeAttemptItem[]; nextCursor: string | null }> {
  const limit = pageSize(input.limit, 25, 100);
  const after = input.cursor ? sql`and a.id < ${decodeCursor(input.cursor).id}::uuid` : sql``;
  const which = input.view === 'all' ? sql`true` : UNFINISHED_SIGNUP;
  const iso = (column: string) =>
    sql.raw(`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`);
  const rows = rowsOf<Omit<CodeAttemptItem, 'phoneMasked'> & { uncertain: boolean }>(
    await db.execute(sql`
      select a.id, coalesce(a.phone, u.phone) as "phone", a.kind, a.status, a.language, a.device_kind as "deviceKind",
        a.fail_step as "failStep", a.fail_code as "failCode", a.request_count as "requestCount",
        a.wrong_code_count as "wrongCodeCount", ${iso('a.requested_at')} as "requestedAt",
        ${iso('a.last_event_at')} as "lastEventAt",
        case when u.id is null then 'none'
          when u.email is not null or a.phone is null
            or exists (select 1 from user_roles ur where ur.user_id = u.id)
            or exists (select 1 from auth_code_attempts f where f.user_id = u.id and f.phone is null)
            -- Last, so that it runs only for the few accounts nothing else speaks for: the index holds live sessions only.
            or exists (select 1 from user_sessions us where us.user_id = u.id) then 'ready'
          else 'started' end as "account",
        coalesce(u.created_at < now() - make_interval(days => ${CODE_ATTEMPT_KEEP_DAYS - 1}), false) as "uncertain",
        a.mark, a.mark_note as "markNote", ${iso('a.marked_at')} as "markedAt", m.name as "markedBy",
        a.mark_version as "markVersion",
        (select json_build_object('mark', e.mark, 'note', e.mark_note, 'at', ${iso('e.marked_at')}, 'by', em.name)
          from auth_code_attempts e left join users em on em.id = e.marked_by
          where e.phone = a.phone and e.id <> a.id and e.mark is not null
          order by e.marked_at desc limit 1) as "earlierMark"
      from auth_code_attempts a
      left join lateral (select x.id, x.phone, x.email, x.created_at from users x
        where x.deleted_at is null and (x.phone = a.phone or (a.phone is null and x.id = a.user_id)) limit 1) u on true
      left join users m on m.id = a.marked_by
      where ${which} ${after}
      order by a.id desc limit ${limit + 1}`),
  );
  const items = rows.slice(0, limit).map(({ uncertain, ...row }): CodeAttemptItem => {
    const phoneMasked =
      row.phone !== null &&
      !input.canReadPii &&
      (row.kind !== 'signup' || row.account === 'ready' || uncertain);
    return {
      ...row,
      phone: phoneMasked ? maskPhone(row.phone) : row.phone,
      phoneMasked,
      // Rows from before the list of codes may still hold a stranger's words.
      failCode: row.failCode && knownFailCode(row.failCode),
    };
  });
  const shown = items.filter((i) => i.phone !== null && !i.phoneMasked).length;
  if (shown > 0)
    await db.insert(auditLog).values({
      actorUserId: input.viewerId,
      actorRole: 'admin',
      action: 'code_attempt.numbers_viewed',
      entity: 'code_attempt',
      after: { view: input.view, count: shown },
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
