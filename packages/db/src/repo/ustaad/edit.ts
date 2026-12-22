/**
 * Members edit their own words (founder 2026-12-01, Q-U-MINE1, spec 23 § 21z.9): a post's text, a question's title and
 * body, an answer's body, any time. Text only (media stay as they are). The new words pass the same first pass as a
 * new item (`screenUstaadContent`): a block refuses the edit, a hold keeps the item held for a community manager (a
 * post or answer moves `visible → held`; a question has no held status, so it gets the same queue entry a held new
 * question gets). An edit never releases a held item. The replaced words go to `ustaad_content_revisions` (append-only)
 * in the same transaction; the item gets `edited_at` (the "Edited" marker). One conditional UPDATE on
 * `(id, status, version)` per edit: a stale `version` is a 409 and nothing changes. Actor-scoped: another member's id
 * is a 404. A poll's option words stop changing once anyone voted; the body text still can.
 */
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { ustaadContentMachine } from '@mechdost/shared/state';
import type {
  EditableContent,
  EditContent,
  EditResult,
  UstaadEditableKind,
} from '@mechdost/shared/ustaad/dto/edit';
import {
  ustaadAnswers,
  ustaadContentRevisions,
  ustaadPollOptions,
  ustaadPolls,
  ustaadPosts,
  ustaadQuestions,
} from '../../schema';
import { ConflictError, NotFoundError, ValidationError } from '../errors';
import type { Tx } from '../orders';
import { recordUstaadEvent } from './events';
import { feedMember, feedWriter, type UstaadActor } from './feed-common';
import { ustaadMediaViews } from './posts';
import { openUstaadAutoHoldReport, refreshUstaadHoldReport, screenUstaadVerdict } from './moderation';
import { ustaadScreenText, ustaadStoredOriginal } from './screen-text';

export { listUstaadContentRevisions } from './revisions';

type Screen = 'ok' | 'hold';
type Signals = Awaited<ReturnType<typeof screenUstaadVerdict>>['signals'];
type PostEdit = Extract<EditContent, { kind: 'post' }>;
type QuestionEdit = Extract<EditContent, { kind: 'question' }>;
type AnswerEdit = Extract<EditContent, { kind: 'answer' }>;
type Member = Awaited<ReturnType<typeof feedMember>>;

/** The title a voice-only question carries (the column is NOT NULL); never shown or screened as words. */
const VOICE_ONLY_TITLE = '…';

const stale = () =>
  new ConflictError('This changed since you opened it, reload and try again', 'USTAAD_EDIT_STALE');
const notFound = () => new NotFoundError('Not found');

/**
 * New option words, only while no option has a vote. Conditional per row (`votes = 0`), so a vote that lands after the
 * lock check makes the update miss a row and the whole edit roll back (rule 3: no read-then-write race). A vote after
 * this update waits on the row lock and counts against the new words.
 */
export async function relabelUstaadPollOptions(
  tx: Tx,
  pollId: string,
  labels: readonly string[],
): Promise<void> {
  for (const [position, label] of labels.entries()) {
    const done = await tx
      .update(ustaadPollOptions)
      .set({ label })
      .where(
        and(
          eq(ustaadPollOptions.pollId, pollId),
          eq(ustaadPollOptions.position, position),
          eq(ustaadPollOptions.votes, 0),
        ),
      )
      .returning({ id: ustaadPollOptions.id });
    if (done.length === 0)
      throw new ValidationError('Someone already voted, so the options stay', 'USTAAD_POLL_LOCKED');
  }
}

/** The first pass over the new words: `block` refuses the edit, `hold` keeps it for a manager. */
async function screenEdit(
  tx: Tx,
  kind: UstaadEditableKind,
  me: Member,
  parts: readonly (string | null | undefined)[],
  edit: { bodyOriginal?: string | undefined; correction: EditContent['correction'] },
): Promise<{ screen: Screen; signals: Signals }> {
  const { outcome, signals } = await screenUstaadVerdict(tx, {
    kind,
    text: ustaadScreenText({ parts, original: edit.bodyOriginal, correction: edit.correction }),
    mediaIds: [],
    authorId: me.id,
  });
  if (outcome === 'block')
    throw new ValidationError('This cannot be shared as it is', 'USTAAD_CONTENT_BLOCKED');
  return { screen: outcome, signals };
}

async function nextRevisionNo(tx: Tx, kind: UstaadEditableKind, id: string): Promise<number> {
  const [r] = await tx
    .select({ n: sql<number>`coalesce(max(${ustaadContentRevisions.revisionNo}), 0)::int` })
    .from(ustaadContentRevisions)
    .where(and(eq(ustaadContentRevisions.entityType, kind), eq(ustaadContentRevisions.entityId, id)));
  return (r?.n ?? 0) + 1;
}

interface Replaced {
  kind: UstaadEditableKind;
  id: string;
  me: Member;
  cityId: string;
  previousStatus: string;
  screen: Screen;
  /** What the first pass found in the new words. */
  signals: Signals;
  words: Partial<typeof ustaadContentRevisions.$inferInsert>;
  nextStatus: string;
  fields: number;
}

/** Keeps the replaced words, writes the timeline row and the analytics event, and queues a hold for a manager. */
async function recordEdit(tx: Tx, actor: UstaadActor, r: Replaced): Promise<number> {
  const revisionNo = await nextRevisionNo(tx, r.kind, r.id);
  await tx.insert(ustaadContentRevisions).values({
    entityType: r.kind,
    entityId: r.id,
    revisionNo,
    editorId: r.me.id,
    cityId: r.cityId,
    previousStatus: r.previousStatus,
    screen: r.screen,
    ...r.words,
  });
  await recordUstaadEvent(
    tx,
    {
      entityType: r.kind,
      entityId: r.id,
      kind: 'edited',
      fromStatus: r.previousStatus,
      toStatus: r.nextStatus,
      actorId: actor.userId,
      actorRole: 'member',
      cityId: r.cityId,
      props: { revision: revisionNo, screen: r.screen, fields: r.fields },
    },
    {
      name: 'ustaad_content_edited',
      memberId: r.me.id,
      userId: actor.userId,
      props: {
        kind: r.kind,
        targetId: r.id,
        revision: revisionNo,
        held: r.screen === 'hold',
        fields: r.fields,
      },
    },
  );
  // A post on hold: the open report moves to a new version first, so nobody decides on the words they saw before this edit.
  const refreshed =
    r.kind === 'post' && r.nextStatus === 'held'
      ? await refreshUstaadHoldReport(tx, { postId: r.id, signals: r.signals })
      : false;
  if (r.screen === 'hold' && !refreshed)
    await openUstaadAutoHoldReport(tx, {
      targetType: r.kind,
      targetId: r.id,
      authorId: r.me.id,
      kind: r.kind,
      signals: r.signals,
    });
  return revisionNo;
}

/** The words of an edit, only for the fields the member sent. */
function bodyWords(
  input: {
    body?: string | undefined;
    bodyOriginal?: string | undefined;
    correction: EditContent['correction'];
  },
  current: { body: string | null; bodyOriginal: string | null; correction: string },
) {
  if (input.body === undefined) return current;
  return {
    body: input.body,
    bodyOriginal: ustaadStoredOriginal(input.bodyOriginal, input.correction),
    correction: input.correction as string,
  };
}

async function pollOf(tx: Tx, postId: string) {
  const [poll] = await tx.select().from(ustaadPolls).where(eq(ustaadPolls.postId, postId)).limit(1);
  if (!poll) return null;
  const options = await tx
    .select()
    .from(ustaadPollOptions)
    .where(eq(ustaadPollOptions.pollId, poll.id))
    .orderBy(asc(ustaadPollOptions.position));
  return { pollId: poll.id, options, locked: options.some((o) => o.votes > 0) };
}

async function editPost(
  tx: Tx,
  actor: UstaadActor,
  me: Member,
  id: string,
  input: PostEdit,
): Promise<EditResult> {
  const [p] = await tx
    .select()
    .from(ustaadPosts)
    .where(
      and(
        eq(ustaadPosts.id, id),
        eq(ustaadPosts.authorId, me.id),
        inArray(ustaadPosts.status, ['visible', 'held']),
        sql`${ustaadPosts.kind} <> 'story'`,
        eq(ustaadPosts.contentType, 'ugc'),
      ),
    )
    .limit(1);
  if (!p) throw notFound();
  if (p.version !== input.version) throw stale();
  const fixSent = [input.fixSymptom, input.fixCause, input.fixFix].some((x) => x !== undefined);
  if (fixSent && p.template !== 'fix_log')
    throw new ValidationError('Only a fix log has these fields', 'USTAAD_EDIT_FIELD');
  const poll = input.pollOptions !== undefined ? await pollOf(tx, p.id) : null;
  if (input.pollOptions !== undefined) {
    if (!poll) throw new ValidationError('Only a poll has options', 'USTAAD_EDIT_FIELD');
    if (poll.locked)
      throw new ValidationError('Someone already voted, so the options stay', 'USTAAD_POLL_LOCKED');
    if (input.pollOptions.length !== poll.options.length)
      throw new ValidationError('A poll keeps its number of options', 'USTAAD_EDIT_FIELD');
  }
  const words = bodyWords(input, p);
  const next = {
    ...words,
    fixSymptom: input.fixSymptom ?? p.fixSymptom,
    fixCause: input.fixCause ?? p.fixCause,
    fixFix: input.fixFix ?? p.fixFix,
  };
  const options = input.pollOptions ?? poll?.options.map((o) => o.label) ?? [];
  const sameOptions = poll ? options.every((l, i) => l === poll.options[i]?.label) : true;
  if (
    next.body === p.body &&
    next.fixSymptom === p.fixSymptom &&
    next.fixCause === p.fixCause &&
    next.fixFix === p.fixFix &&
    sameOptions
  )
    return {
      kind: 'post',
      id: p.id,
      version: p.version,
      status: p.status,
      editedAt: (p.editedAt ?? p.updatedAt).toISOString(),
    };
  const { screen, signals } = await screenEdit(
    tx,
    'post',
    me,
    [next.body, next.fixSymptom, next.fixCause, next.fixFix, ...options],
    input,
  );
  const goesHeld = screen === 'hold' && p.status === 'visible';
  if (goesHeld) ustaadContentMachine.assert('visible', 'held', 'system');
  const nextStatus = goesHeld ? 'held' : p.status;
  const [done] = await tx
    .update(ustaadPosts)
    .set({
      ...next,
      status: nextStatus,
      ...(goesHeld ? { heldReasonCode: 'auto_screen' } : {}),
      editedAt: sql`now()`,
    })
    .where(
      and(eq(ustaadPosts.id, p.id), eq(ustaadPosts.status, p.status), eq(ustaadPosts.version, p.version)),
    )
    .returning({ version: ustaadPosts.version, editedAt: ustaadPosts.editedAt });
  if (!done?.editedAt) throw stale();
  if (poll && !sameOptions) await relabelUstaadPollOptions(tx, poll.pollId, options);
  await recordEdit(tx, actor, {
    kind: 'post',
    id: p.id,
    me,
    cityId: p.cityId,
    previousStatus: p.status,
    screen,
    signals,
    nextStatus,
    fields: [input.body, input.fixSymptom, input.fixCause, input.fixFix, input.pollOptions].filter(
      (x) => x !== undefined,
    ).length,
    words: {
      body: p.body,
      bodyOriginal: p.bodyOriginal,
      correction: p.correction,
      fixSymptom: p.fixSymptom,
      fixCause: p.fixCause,
      fixFix: p.fixFix,
      pollOptions: poll ? poll.options.map((o) => o.label) : null,
    },
  });
  return {
    kind: 'post',
    id: p.id,
    version: done.version,
    status: nextStatus,
    editedAt: done.editedAt.toISOString(),
  };
}

async function editQuestion(
  tx: Tx,
  actor: UstaadActor,
  me: Member,
  id: string,
  input: QuestionEdit,
): Promise<EditResult> {
  const [q] = await tx
    .select()
    .from(ustaadQuestions)
    .where(
      and(
        eq(ustaadQuestions.id, id),
        eq(ustaadQuestions.askerId, me.id),
        sql`${ustaadQuestions.status} <> 'removed'`,
      ),
    )
    .limit(1);
  if (!q) throw notFound();
  if (q.version !== input.version) throw stale();
  const words = bodyWords(input, q);
  const title = input.title ?? q.title;
  if (title === q.title && words.body === q.body)
    return {
      kind: 'question',
      id: q.id,
      version: q.version,
      status: q.status,
      editedAt: (q.editedAt ?? q.updatedAt).toISOString(),
    };
  const { screen, signals } = await screenEdit(
    tx,
    'question',
    me,
    [title === VOICE_ONLY_TITLE ? null : title, words.body],
    input,
  );
  const [done] = await tx
    .update(ustaadQuestions)
    .set({ ...words, title, editedAt: sql`now()` })
    .where(
      and(
        eq(ustaadQuestions.id, q.id),
        eq(ustaadQuestions.status, q.status),
        eq(ustaadQuestions.version, q.version),
      ),
    )
    .returning({ version: ustaadQuestions.version, editedAt: ustaadQuestions.editedAt });
  if (!done?.editedAt) throw stale();
  await recordEdit(tx, actor, {
    kind: 'question',
    id: q.id,
    me,
    cityId: q.cityId,
    previousStatus: q.status,
    screen,
    signals,
    nextStatus: q.status,
    fields: [input.title, input.body].filter((x) => x !== undefined).length,
    words: { title: q.title, body: q.body, bodyOriginal: q.bodyOriginal, correction: q.correction },
  });
  return {
    kind: 'question',
    id: q.id,
    version: done.version,
    status: q.status,
    editedAt: done.editedAt.toISOString(),
  };
}

async function editAnswer(
  tx: Tx,
  actor: UstaadActor,
  me: Member,
  id: string,
  input: AnswerEdit,
): Promise<EditResult> {
  const [row] = await tx
    .select({ a: ustaadAnswers, cityId: ustaadQuestions.cityId })
    .from(ustaadAnswers)
    .innerJoin(ustaadQuestions, eq(ustaadQuestions.id, ustaadAnswers.questionId))
    .where(
      and(
        eq(ustaadAnswers.id, id),
        eq(ustaadAnswers.authorId, me.id),
        inArray(ustaadAnswers.status, ['visible', 'held']),
        sql`${ustaadQuestions.status} <> 'removed'`,
      ),
    )
    .limit(1);
  if (!row) throw notFound();
  const a = row.a;
  if (a.version !== input.version) throw stale();
  const words = bodyWords(input, a);
  if (words.body === a.body)
    return {
      kind: 'answer',
      id: a.id,
      version: a.version,
      status: a.status,
      editedAt: (a.editedAt ?? a.updatedAt).toISOString(),
    };
  const { screen, signals } = await screenEdit(tx, 'answer', me, [words.body], input);
  const goesHeld = screen === 'hold' && a.status === 'visible';
  if (goesHeld) ustaadContentMachine.assert('visible', 'held', 'system');
  const nextStatus = goesHeld ? 'held' : a.status;
  const [done] = await tx
    .update(ustaadAnswers)
    .set({ ...words, status: nextStatus, editedAt: sql`now()` })
    .where(
      and(
        eq(ustaadAnswers.id, a.id),
        eq(ustaadAnswers.status, a.status),
        eq(ustaadAnswers.version, a.version),
      ),
    )
    .returning({ version: ustaadAnswers.version, editedAt: ustaadAnswers.editedAt });
  if (!done?.editedAt) throw stale();
  await recordEdit(tx, actor, {
    kind: 'answer',
    id: a.id,
    me,
    cityId: row.cityId,
    previousStatus: a.status,
    screen,
    signals,
    nextStatus,
    fields: 1,
    words: { body: a.body, bodyOriginal: a.bodyOriginal, correction: a.correction },
  });
  return {
    kind: 'answer',
    id: a.id,
    version: done.version,
    status: nextStatus,
    editedAt: done.editedAt.toISOString(),
  };
}

/**
 * Edit my own post, question or answer. Refuses `USTAAD_RESTRICTED` (read-only accounts), `USTAAD_CONTENT_BLOCKED`,
 * `USTAAD_POLL_LOCKED`, `USTAAD_EDIT_FIELD`, `USTAAD_EDIT_STALE` (409). Another member's id (or a removed or deleted
 * item) is a 404.
 */
export async function editUstaadContent(
  db: Tx,
  actor: UstaadActor,
  id: string,
  input: EditContent,
): Promise<EditResult> {
  return db.transaction(async (tx) => {
    const me = await feedWriter(tx, actor.memberId, true);
    switch (input.kind) {
      case 'post':
        return editPost(tx, actor, me, id, input);
      case 'question':
        return editQuestion(tx, actor, me, id, input);
      case 'answer':
        return editAnswer(tx, actor, me, id, input);
    }
  });
}

const blank = {
  title: null,
  body: null,
  fixSymptom: null,
  fixCause: null,
  fixFix: null,
  pollOptions: null,
  pollLocked: false,
} as const;

/** The full current words of one of my items, for the edit form (404 for anything that is not mine and editable). */
export async function loadEditableUstaadContent(
  db: Tx,
  actor: UstaadActor,
  id: string,
): Promise<EditableContent> {
  const me = await feedMember(db, actor.memberId);
  const [p] = await db
    .select()
    .from(ustaadPosts)
    .where(
      and(
        eq(ustaadPosts.id, id),
        eq(ustaadPosts.authorId, me.id),
        inArray(ustaadPosts.status, ['visible', 'held']),
        sql`${ustaadPosts.kind} <> 'story'`,
        eq(ustaadPosts.contentType, 'ugc'),
      ),
    )
    .limit(1);
  if (p) {
    const poll = p.kind === 'poll' ? await pollOf(db, p.id) : null;
    return {
      ...blank,
      kind: 'post',
      id: p.id,
      version: p.version,
      body: p.body,
      fixSymptom: p.fixSymptom,
      fixCause: p.fixCause,
      fixFix: p.fixFix,
      pollOptions: poll ? poll.options.map((o) => o.label) : null,
      pollLocked: poll?.locked ?? false,
      media: (await ustaadMediaViews(db, [p.id])).get(p.id) ?? [],
      held: p.status === 'held',
      editedAt: p.editedAt?.toISOString() ?? null,
    };
  }
  const [q] = await db
    .select()
    .from(ustaadQuestions)
    .where(
      and(
        eq(ustaadQuestions.id, id),
        eq(ustaadQuestions.askerId, me.id),
        sql`${ustaadQuestions.status} <> 'removed'`,
      ),
    )
    .limit(1);
  if (q)
    return {
      ...blank,
      media: [],
      kind: 'question',
      id: q.id,
      version: q.version,
      title: q.title === VOICE_ONLY_TITLE ? null : q.title,
      body: q.body,
      held: false,
      editedAt: q.editedAt?.toISOString() ?? null,
    };
  const [a] = await db
    .select({ a: ustaadAnswers })
    .from(ustaadAnswers)
    .innerJoin(ustaadQuestions, eq(ustaadQuestions.id, ustaadAnswers.questionId))
    .where(
      and(
        eq(ustaadAnswers.id, id),
        eq(ustaadAnswers.authorId, me.id),
        inArray(ustaadAnswers.status, ['visible', 'held']),
        sql`${ustaadQuestions.status} <> 'removed'`,
      ),
    )
    .limit(1);
  if (!a) throw notFound();
  return {
    ...blank,
    media: [],
    kind: 'answer',
    id: a.a.id,
    version: a.a.version,
    body: a.a.body,
    held: a.a.status === 'held',
    editedAt: a.a.editedAt?.toISOString() ?? null,
  };
}
