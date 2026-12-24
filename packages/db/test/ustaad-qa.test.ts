/**
 * Ustaad Q&A and Learn repositories (spec 23 § 4 flows 4 and 12, § 7.5, § 9.1–9.2; plan tasks C1–C2): ask by voice or
 * text (idempotent, UQ code against the real CHECK), voice notes only the caller's own verified audio, the answer gate
 * by level and verification (a Karigar waiting for verification cannot answer, founder 2026-12-08), one helpful vote and no self-vote, one best answer by
 * the asker only (double → 409, weekly cap), parts under the best answer, blocks hide the thread, Learn progress
 * (≥ 80 % completes a video, self-marks capped a day).
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { USTAAD_QUESTION_CODE_RE } from '@mechdost/shared/ustaad/dto/qa';
import {
  answerUstaadQuestion,
  askUstaadQuestion,
  chooseUstaadBestAnswer,
  createUstaadReport,
  closeQuietUstaadQuestions,
  ensureUser,
  joinUstaad,
  listUstaadMemberBestAnswers,
  listUstaadQuestions,
  saveUstaadSetting,
  setUstaadAnswerParts,
  syncRbacCatalogue,
  ustaadLearnView,
  ustaadQuestionDetail,
  voteUstaadAnswerHelpful,
  writeUstaadLearnProgress,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;

interface M {
  userId: string;
  memberId: string;
}
let asker: M; // Chhotu (apprentice)
let ustaad: M; // verified Naya Ustaad
let pending: M; // Karigar · to verify
let karigar2: M; // a second verified Karigar
let chhotu2: M; // a second apprentice
let productId = '';
let n = 0;

async function member(track: 'apprentice' | 'ustaad', level?: string, specialities = ['two_wheeler']) {
  n += 1;
  const id = String(n).padStart(4, '0');
  const user = await ensureUser(db, {
    firebaseUid: `ustaad-qa-${id}`,
    phone: `+9196000${id.padStart(5, '0')}`,
    email: `ustaad-qa-${id}@example.com`,
    emailVerified: true,
  });
  const m = await joinUstaad(
    t(),
    { userId: user.id },
    {
      track,
      specialities: specialities as never,
      displayName: `Mistri ${id}`,
      showGarage: false,
      pincode: '492001',
      areaLabel: 'Pandri',
      yearsClaimed: 5,
      workPlace: 'shop',
      verifyMethods: [],
      consents: {
        ustaad_profile: true,
        ustaad_directory: false,
        ustaad_training: false,
        ustaad_offers: false,
      },
      turnstileToken: 'human-token-123',
    },
    { via: 'ustaad' },
  );
  // An earned level (Karigar and up) always comes with an approved verification (spec 23 § 9.2).
  if (level)
    await db
      .update(s.ustaadMembers)
      .set({ level, verificationState: 'verified' })
      .where(eq(s.ustaadMembers.id, m.id));
  return { userId: user.id, memberId: m.id };
}

async function audio(owner: string, over: Partial<typeof s.ustaadMedia.$inferInsert> = {}) {
  const [row] = await db
    .insert(s.ustaadMedia)
    .values({
      ownerMemberId: owner,
      host: 'supabase',
      bucket: 'media',
      kind: 'audio',
      status: 'verified',
      declaredBytes: 40_000,
      declaredMime: 'audio/webm',
      sha256: 'a'.repeat(64),
      durationMs: 20_000,
      objectKey: `m/${owner}/${randomUUID()}.webm`,
      uploadExpiresAt: new Date(Date.now() + 3_600_000),
      ...over,
    })
    .returning();
  if (!row) throw new Error('media');
  return row.id;
}

const key = () => `k${randomUUID().replace(/-/g, '').slice(0, 20)}`;
const ask = (m: M, over: Record<string, unknown> = {}) =>
  askUstaadQuestion(t(), m, {
    title: 'Activa 6G pickup kam hai',
    correction: 'none',
    segmentCode: 'two_wheeler',
    workCode: 'engine',
    reach: 'city',
    hideGarage: true,
    idemKey: key(),
    ...over,
  });
const answer = (m: M, code: string, over: Record<string, unknown> = {}) =>
  answerUstaadQuestion(t(), m, code, {
    body: 'Carburettor saaf karo',
    correction: 'none',
    idemKey: key(),
    ...over,
  });

async function setting(key: Parameters<typeof saveUstaadSetting>[1]['key'], value: unknown): Promise<void> {
  const [row] = await db
    .select({ version: s.settings.version })
    .from(s.settings)
    .where(eq(s.settings.key, key));
  await saveUstaadSetting(t(), {
    key,
    value,
    expectedVersion: row?.version ?? null,
    staffUserId: f.staff,
    actorRole: 'super_admin',
  });
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  f = await seedServiceFixture(db);
  await db.insert(s.ustaadReachCities).values({ cityId: f.raipur });
  asker = await member('apprentice');
  ustaad = await member('ustaad', 'naya');
  pending = await member('ustaad');
  karigar2 = await member('ustaad', 'naya');
  chhotu2 = await member('apprentice');
  const [cat] = await db
    .insert(s.categories)
    .values({ slug: 'spark', name: 'Spark plugs', sort: 1 })
    .returning();
  const [brand] = await db.insert(s.brands).values({ slug: 'ngk', name: 'NGK' }).returning();
  const [p] = await db
    .insert(s.products)
    .values({
      slug: 'ngk-spark-plug',
      name: 'NGK spark plug',
      nameHi: 'NGK स्पार्क प्लग',
      brandId: brand?.id ?? '',
      categoryId: cat?.id ?? '',
      hsn: '8511',
      gstRateBp: 1800,
      status: 'live',
    })
    .returning();
  productId = p?.id ?? '';
});

afterAll(async () => {
  await client.close();
});

describe('ask', () => {
  it('creates an open question with a UQ code the CHECK accepts, an event and an analytics row', async () => {
    const q = await ask(asker);
    expect(q.code).toMatch(USTAAD_QUESTION_CODE_RE);
    expect(q.status).toBe('open');
    const events = await db
      .select()
      .from(s.ustaadEvents)
      .where(and(eq(s.ustaadEvents.entityType, 'question'), eq(s.ustaadEvents.kind, 'asked')));
    expect(events.length).toBeGreaterThan(0);
  });

  it('idempotent create: the same key returns the same question', async () => {
    const k = key();
    const a = await ask(asker, { idemKey: k });
    const b = await ask(asker, { idemKey: k });
    expect(b.code).toBe(a.code);
  });

  it('by voice only: own verified audio; the view has no title', async () => {
    const q = await ask(asker, { title: undefined, voiceMediaId: await audio(asker.memberId) });
    const d = await ustaadQuestionDetail(t(), asker, q.code);
    expect(d.title).toBeNull();
    expect(d.hasVoice).toBe(true);
  });

  it("refuses someone else's voice note, an image, unverified audio and audio over qa.voice_max_s", async () => {
    await expect(ask(asker, { voiceMediaId: await audio(ustaad.memberId) })).rejects.toMatchObject({
      code: 'USTAAD_MEDIA_INVALID',
    });
    await expect(
      ask(asker, {
        voiceMediaId: await audio(asker.memberId, {
          kind: 'image',
          declaredMime: 'image/webp',
          objectKey: `m/${asker.memberId}/${randomUUID()}.webp`,
        }),
      }),
    ).rejects.toMatchObject({ code: 'USTAAD_MEDIA_INVALID' });
    await expect(
      ask(asker, {
        voiceMediaId: await audio(asker.memberId, { status: 'pending_upload', bucket: 'quarantine' }),
      }),
    ).rejects.toMatchObject({ code: 'USTAAD_MEDIA_INVALID' });
    await expect(
      ask(asker, { voiceMediaId: await audio(asker.memberId, { durationMs: 121_000 }) }),
    ).rejects.toMatchObject({ code: 'USTAAD_MEDIA_INVALID' });
  });

  it('a state-wide question is refused while general.all_state is off', async () => {
    await expect(ask(asker, { reach: 'state' })).rejects.toMatchObject({ code: 'USTAAD_REGION' });
  });

  it('queues question_waiting to matching Ustaads (speciality + city), never to the asker', async () => {
    const q = await ask(asker);
    const rows = await db
      .select()
      .from(s.notifications)
      .where(eq(s.notifications.kind, 'ustaad.question_waiting'));
    const forQ = rows.filter((r) => JSON.stringify(r).includes(q.code));
    expect(forQ.map((r) => r.userId)).toContain(ustaad.userId);
    expect(forQ.map((r) => r.userId)).not.toContain(asker.userId);
  });
});

describe('the question switch (`posts.types.question`, founder 2026-12-24)', () => {
  it('off: asking is refused like the other kinds; a retry of a sent question and answers still work', async () => {
    const k = key();
    const q = await ask(asker, { idemKey: k });
    await setting('ustaad.posts.types.question', false);
    await expect(ask(asker)).rejects.toMatchObject({ code: 'USTAAD_POST_TYPE_OFF' });
    expect((await ask(asker, { idemKey: k })).code).toBe(q.code);
    await expect(answer(ustaad, q.code)).resolves.toMatchObject({ status: 'visible' });
    await setting('ustaad.posts.types.question', true);
    await expect(ask(asker)).resolves.toMatchObject({ status: 'open' });
  });
});

describe('answer gate and levels', () => {
  it('Chhotu → USTAAD_CANNOT_ANSWER unless qa.apprentice_can_answer', async () => {
    const q = await ask(asker);
    await expect(answer(chhotu2, q.code)).rejects.toMatchObject({ code: 'USTAAD_CANNOT_ANSWER' });
    // Founder 2026-12-08: even with the switch on, nobody answers before an approved verification.
    await db
      .update(s.ustaadMembers)
      .set({ verificationState: 'verified' })
      .where(eq(s.ustaadMembers.id, chhotu2.memberId));
    const v1 = await saveUstaadSetting(t(), {
      key: 'ustaad.qa.apprentice_can_answer',
      value: true,
      expectedVersion: null,
      staffUserId: f.staff,
      actorRole: 'super_admin',
    });
    const a = await answer(chhotu2, q.code);
    expect(a.id).toBeTruthy();
    await saveUstaadSetting(t(), {
      key: 'ustaad.qa.apprentice_can_answer',
      value: false,
      expectedVersion: v1.version,
      staffUserId: f.staff,
      actorRole: 'super_admin',
    });
  });

  it('a Karigar waiting for verification cannot answer (founder 2026-12-08); a verified one counts; question → answered', async () => {
    const q = await ask(asker);
    await expect(answer(pending, q.code)).rejects.toMatchObject({ code: 'USTAAD_CANNOT_ANSWER' });
    const v = await answer(ustaad, q.code);
    const rows = await db.select().from(s.ustaadAnswers).where(eq(s.ustaadAnswers.questionId, q.id));
    expect(rows.find((r) => r.id === v.id)?.countsForLevels).toBe(true);
    const [row] = await db.select().from(s.ustaadQuestions).where(eq(s.ustaadQuestions.id, q.id));
    expect(row?.status).toBe('answered');
    const notes = await db
      .select()
      .from(s.notifications)
      .where(
        and(eq(s.notifications.kind, 'ustaad.answer_received'), eq(s.notifications.userId, asker.userId)),
      );
    expect(notes.length).toBeGreaterThan(0);
  });

  it('idempotent answer: the same key returns the same answer', async () => {
    const q = await ask(asker);
    const k = key();
    const a = await answer(ustaad, q.code, { idemKey: k });
    const b = await answer(ustaad, q.code, { idemKey: k });
    expect(b.id).toBe(a.id);
  });
});

describe('helpful votes', () => {
  it('one vote per member (a second is a no-op); no self-vote', async () => {
    const q = await ask(asker);
    const a = await answer(ustaad, q.code);
    expect(await voteUstaadAnswerHelpful(t(), asker, a.id)).toEqual({ helpfulCount: 1, voted: true });
    expect(await voteUstaadAnswerHelpful(t(), asker, a.id)).toEqual({ helpfulCount: 1, voted: false });
    await expect(voteUstaadAnswerHelpful(t(), ustaad, a.id)).rejects.toMatchObject({
      code: 'USTAAD_SELF_VOTE',
    });
    const [c] = await db
      .select()
      .from(s.ustaadMemberCounters)
      .where(eq(s.ustaadMemberCounters.memberId, ustaad.memberId));
    expect(c?.helpfulVotes).toBeGreaterThanOrEqual(1);
  });
});

describe('best answer', () => {
  it('only the asker; one best; double best → 409; question solved; event + notice', async () => {
    const q = await ask(asker);
    const a = await answer(ustaad, q.code);
    const b = await answer(karigar2, q.code);
    await expect(chooseUstaadBestAnswer(t(), ustaad, q.code, a.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await chooseUstaadBestAnswer(t(), asker, q.code, a.id);
    await expect(chooseUstaadBestAnswer(t(), asker, q.code, b.id)).rejects.toMatchObject({
      code: 'USTAAD_ALREADY_SOLVED',
    });
    const d = await ustaadQuestionDetail(t(), asker, q.code);
    expect(d.status).toBe('solved');
    expect(d.bestAnswerId).toBe(a.id);
    expect(d.answerList.find((x) => x.id === a.id)?.isBest).toBe(true);
    const [c] = await db
      .select()
      .from(s.ustaadMemberCounters)
      .where(eq(s.ustaadMemberCounters.memberId, ustaad.memberId));
    expect(c?.bestAnswers).toBeGreaterThanOrEqual(1);
  });

  it('an answer from another question is refused', async () => {
    const q1 = await ask(asker);
    const q2 = await ask(asker);
    const a2 = await answer(ustaad, q2.code);
    await expect(chooseUstaadBestAnswer(t(), asker, q1.code, a2.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('≤ qa.best_per_week best answers a week per asker', async () => {
    const m = await member('apprentice');
    for (let i = 0; i < 5; i += 1) {
      const q = await ask(m);
      const a = await answer(ustaad, q.code);
      await chooseUstaadBestAnswer(t(), m, q.code, a.id);
    }
    const q = await ask(m);
    const a = await answer(ustaad, q.code);
    await expect(chooseUstaadBestAnswer(t(), m, q.code, a.id)).rejects.toMatchObject({
      code: 'USTAAD_WEEKLY_CAP',
    });
  });
});

describe('member best answers (Profile tab)', () => {
  it('lists only answers chosen as the best, newest first, paged; others and removed ones are not listed', async () => {
    const author = await member('ustaad', 'naya');
    const a1 = await member('apprentice');
    const a2 = await member('apprentice');
    const q1 = await ask(a1);
    const best1 = await answer(author, q1.code);
    await chooseUstaadBestAnswer(t(), a1, q1.code, best1.id);
    const q2 = await ask(a2);
    const notBest = await answer(author, q2.code);
    const q3 = await ask(a2);
    const best3 = await answer(author, q3.code);
    await chooseUstaadBestAnswer(t(), a2, q3.code, best3.id);
    const first = await listUstaadMemberBestAnswers(t(), ustaad, author.memberId, { limit: 1 });
    expect(first.items.map((i) => i.answerId)).toEqual([best3.id]);
    expect(first.items[0]?.questionCode).toBe(q3.code);
    expect(first.nextCursor).not.toBeNull();
    const second = await listUstaadMemberBestAnswers(t(), ustaad, author.memberId, {
      limit: 5,
      cursor: first.nextCursor ?? undefined,
    });
    expect(second.items.map((i) => i.answerId)).toEqual([best1.id]);
    expect(second.nextCursor).toBeNull();
    expect([...first.items, ...second.items].some((i) => i.answerId === notBest.id)).toBe(false);
    // A removed answer leaves the list.
    await db.update(s.ustaadAnswers).set({ status: 'removed' }).where(eq(s.ustaadAnswers.id, best1.id));
    const all = await listUstaadMemberBestAnswers(t(), ustaad, author.memberId, { limit: 10 });
    expect(all.items.map((i) => i.answerId)).toEqual([best3.id]);
  });

  it('hides answers on questions from an asker the viewer blocked, and 404s for a hidden member', async () => {
    const author = await member('ustaad', 'naya');
    const blockedAsker = await member('apprentice');
    const viewer = await member('apprentice');
    const q = await ask(blockedAsker);
    const a = await answer(author, q.code);
    await chooseUstaadBestAnswer(t(), blockedAsker, q.code, a.id);
    await db.insert(s.ustaadBlocks).values({ memberId: viewer.memberId, targetId: blockedAsker.memberId });
    expect((await listUstaadMemberBestAnswers(t(), viewer, author.memberId, { limit: 10 })).items).toEqual(
      [],
    );
    await db.insert(s.ustaadBlocks).values({ memberId: author.memberId, targetId: viewer.memberId });
    await expect(
      listUstaadMemberBestAnswers(t(), viewer, author.memberId, { limit: 10 }),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe('parts used in this fix', () => {
  it('the best answer author links ≤ 5 live products; others are refused; the view shows them', async () => {
    const q = await ask(asker);
    const a = await answer(ustaad, q.code);
    await expect(setUstaadAnswerParts(t(), ustaad, a.id, [productId])).rejects.toMatchObject({
      code: 'USTAAD_NOT_BEST',
    });
    await chooseUstaadBestAnswer(t(), asker, q.code, a.id);
    await expect(setUstaadAnswerParts(t(), asker, a.id, [productId])).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await setUstaadAnswerParts(t(), ustaad, a.id, [productId]);
    const d = await ustaadQuestionDetail(t(), chhotu2, q.code);
    expect(d.answerList.find((x) => x.id === a.id)?.parts.map((p) => p.slug)).toEqual(['ngk-spark-plug']);
    await expect(setUstaadAnswerParts(t(), ustaad, a.id, [randomUUID()])).rejects.toMatchObject({
      code: 'USTAAD_PART_INVALID',
    });
  });
});

describe('restricted members cannot write', () => {
  it('status restricted or a restricted mode → USTAAD_RESTRICTED on ask, answer, helpful, best and parts', async () => {
    const q = await ask(asker);
    const a = await answer(ustaad, q.code);
    const r = await member('ustaad', 'naya');
    const q2 = await ask(r);
    const a2 = await answer(ustaad, q2.code);
    const own = await answer(r, q.code);
    await db.update(s.ustaadMembers).set({ status: 'restricted' }).where(eq(s.ustaadMembers.id, r.memberId));
    const refused = { code: 'USTAAD_RESTRICTED' };
    await expect(ask(r)).rejects.toMatchObject(refused);
    await expect(answer(r, q.code)).rejects.toMatchObject(refused);
    await expect(voteUstaadAnswerHelpful(t(), r, a.id)).rejects.toMatchObject(refused);
    await expect(chooseUstaadBestAnswer(t(), r, q2.code, a2.id)).rejects.toMatchObject(refused);
    await expect(setUstaadAnswerParts(t(), r, own.id, [productId])).rejects.toMatchObject(refused);
    await db
      .update(s.ustaadMembers)
      .set({ status: 'active', restrictedMode: 'review' })
      .where(eq(s.ustaadMembers.id, r.memberId));
    await expect(ask(r)).rejects.toMatchObject(refused);
    await expect(voteUstaadAnswerHelpful(t(), r, a.id)).rejects.toMatchObject(refused);
  });
});

describe('reads', () => {
  it('a blocked member gets 404 on the thread and never sees it in lists; no phone anywhere', async () => {
    const q = await ask(asker);
    await db.insert(s.ustaadBlocks).values({ memberId: asker.memberId, targetId: chhotu2.memberId });
    await expect(ustaadQuestionDetail(t(), chhotu2, q.code)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const list = await listUstaadQuestions(t(), chhotu2, { filter: 'all', limit: 30 });
    expect(list.items.map((x) => x.code)).not.toContain(q.code);
    const mine = await listUstaadQuestions(t(), asker, { filter: 'mine', limit: 30 });
    expect(mine.items.every((x) => x.mine)).toBe(true);
    expect(JSON.stringify(mine)).not.toContain('+91');
    await db.delete(s.ustaadBlocks).where(eq(s.ustaadBlocks.memberId, asker.memberId));
  });

  it('unanswered filter lists only open questions; the cursor never repeats', async () => {
    const page1 = await listUstaadQuestions(t(), ustaad, { filter: 'unanswered', limit: 2 });
    expect(page1.items.every((x) => x.status === 'open')).toBe(true);
    expect(page1.nextCursor).toBeTruthy();
    const page2 = await listUstaadQuestions(t(), ustaad, {
      filter: 'unanswered',
      limit: 2,
      cursor: page1.nextCursor ?? undefined,
    });
    const codes = new Set(page1.items.map((x) => x.code));
    expect(page2.items.some((x) => codes.has(x.code))).toBe(false);
  });
});

describe('quiet questions close by themselves (`qa.auto_close_days`, founder 2026-12-24)', () => {
  const DAY = 86_400_000;
  const statusOf = async (code: string) =>
    (
      await db
        .select({ status: s.ustaadQuestions.status, version: s.ustaadQuestions.version })
        .from(s.ustaadQuestions)
        .where(eq(s.ustaadQuestions.code, code))
    )[0];
  const bells = (userId: string) =>
    db
      .select({ body: s.notifications.body, link: s.notifications.link, dedupe: s.notifications.dedupeKey })
      .from(s.notifications)
      .where(and(eq(s.notifications.userId, userId), eq(s.notifications.kind, 'ustaad.questions_closed')));
  /** 11:00 in India, `days` days from now. */
  const inDays = (days: number) => {
    const d = new Date(Date.now() + days * DAY);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 5, 30));
  };
  let quiet: M;
  let helper: M;

  beforeAll(async () => {
    await setting('ustaad.access', 'open');
    quiet = await member('ustaad', 'naya');
    helper = await member('ustaad', 'naya');
  });

  it('nothing closes before the days are over; then open and answered ones do, with one bell for the asker', async () => {
    const silent = await ask(quiet);
    const answered = await ask(quiet, { title: 'Clutch slip' });
    await answer(helper, answered.code);
    const solved = await ask(quiet, { title: 'Solved one' });
    const best = await answer(helper, solved.code);
    await chooseUstaadBestAnswer(t(), quiet, solved.code, best.id);
    const before = await statusOf(silent.code);
    await closeQuietUstaadQuestions(t(), { now: inDays(59) });
    expect((await statusOf(silent.code))?.status).toBe('open');

    const now = inDays(62);
    await closeQuietUstaadQuestions(t(), { now });
    expect(await statusOf(silent.code)).toEqual({ status: 'closed', version: (before?.version ?? 0) + 1 });
    expect((await statusOf(answered.code))?.status).toBe('closed');
    expect((await statusOf(solved.code))?.status).toBe('solved');

    const sent = await bells(quiet.userId);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toContain('2');
    expect(sent[0]?.link).toBe('/ustaad/ask?filter=mine');
    const [q] = await db.select().from(s.ustaadQuestions).where(eq(s.ustaadQuestions.code, answered.code));
    const events = await db
      .select({
        from: s.ustaadEvents.fromStatus,
        to: s.ustaadEvents.toStatus,
        reason: s.ustaadEvents.reasonCode,
        by: s.ustaadEvents.actorRole,
      })
      .from(s.ustaadEvents)
      .where(and(eq(s.ustaadEvents.entityId, q?.id ?? ''), eq(s.ustaadEvents.kind, 'closed')));
    expect(events).toEqual([{ from: 'answered', to: 'closed', reason: 'inactive', by: 'system' }]);

    // A second run the same day finds nothing and rings nothing.
    expect(await closeQuietUstaadQuestions(t(), { now })).toMatchObject({ closed: 0, asked: 0 });
    expect(await bells(quiet.userId)).toHaveLength(1);
  });

  it('a closed question is still read, takes no answer and no best answer, and is not "no answer yet"', async () => {
    const q = await ask(quiet, { title: 'Read me later' });
    const a = await answer(helper, q.code);
    await closeQuietUstaadQuestions(t(), { now: inDays(62) });
    const d = await ustaadQuestionDetail(t(), helper, q.code);
    expect(d).toMatchObject({ status: 'closed', can: { answer: false, chooseBest: false } });
    expect(d.answerList).toHaveLength(1);
    await expect(answer(helper, q.code)).rejects.toMatchObject({ code: 'USTAAD_QUESTION_CLOSED' });
    await expect(chooseUstaadBestAnswer(t(), quiet, q.code, a.id)).rejects.toMatchObject({
      code: 'USTAAD_QUESTION_CLOSED',
    });
    const open = await listUstaadQuestions(t(), helper, { filter: 'unanswered', limit: 50 });
    expect(open.items.map((x) => x.code)).not.toContain(q.code);
  });

  it('a new answer, an edit or a helpful mark keeps it open; a question under review is left alone', async () => {
    const lone = await member('ustaad', 'naya');
    const busy = await ask(lone, { title: 'Still talking' });
    const a = await answer(helper, busy.code);
    const reported = await ask(lone, { title: 'Reported one' });
    const [r] = await db.select().from(s.ustaadQuestions).where(eq(s.ustaadQuestions.code, reported.code));
    await createUstaadReport(t(), helper, {
      targetType: 'question',
      targetId: r?.id ?? '',
      reasonCode: 'spam',
    });
    // Activity is the newest of the question's and its answers' own change times (the database stamps them).
    await db.execute(sql`alter table ustaad_answers disable trigger ustaad_answers_touch_updated_at`);
    await db
      .update(s.ustaadAnswers)
      .set({ updatedAt: inDays(30) })
      .where(eq(s.ustaadAnswers.id, a.id));
    await db.execute(sql`alter table ustaad_answers enable trigger ustaad_answers_touch_updated_at`);
    await closeQuietUstaadQuestions(t(), { now: inDays(62) });
    expect((await statusOf(busy.code))?.status).toBe('answered');
    expect((await statusOf(reported.code))?.status).toBe('open');
    await closeQuietUstaadQuestions(t(), { now: inDays(92) });
    expect((await statusOf(busy.code))?.status).toBe('closed');
    // One question closed: the bell opens it.
    const sent = await bells(lone.userId);
    expect(sent.map((x) => x.link)).toEqual([`/ustaad/q/${busy.code}`]);
  });

  it("the days are the setting's; at night and while the network is not open to members nothing happens", async () => {
    const other = await member('ustaad', 'naya');
    const q = await ask(other, { title: 'Short wait' });
    await setting('ustaad.qa.auto_close_days', 7);
    const night = new Date(inDays(9).getTime() + 13 * 3_600_000); // midnight in India
    expect(await closeQuietUstaadQuestions(t(), { now: night })).toMatchObject({ skipped: 'quiet' });
    await setting('ustaad.access', 'staff_preview');
    expect(await closeQuietUstaadQuestions(t(), { now: inDays(9) })).toMatchObject({ skipped: 'off' });
    expect((await statusOf(q.code))?.status).toBe('open');
    await setting('ustaad.access', 'open');
    await closeQuietUstaadQuestions(t(), { now: inDays(9) });
    expect((await statusOf(q.code))?.status).toBe('closed');
    await setting('ustaad.qa.auto_close_days', 60);
  });

  /** The test database has one connection, so the other side's write is put between the two reads of a transaction. */
  const inTx = (around: (tx: Tx, key: string | symbol, args: unknown[]) => unknown): Tx =>
    new Proxy(db, {
      get(target, key, self) {
        if (key !== 'transaction') return Reflect.get(target, key, self) as unknown;
        return (run: (tx: Tx) => Promise<unknown>) =>
          target.transaction((tx) =>
            run(
              new Proxy(tx, {
                get: (inner, k, me) =>
                  k === 'select' || k === 'execute'
                    ? (...args: unknown[]) => around(inner, k, args)
                    : (Reflect.get(inner, k, me) as unknown),
              }),
            ),
          );
      },
    });
  const plain = (tx: Tx, key: string | symbol, args: unknown[]) =>
    (Reflect.get(tx, key) as (...a: unknown[]) => unknown).apply(tx, args);

  it('an answer that waited while the question was being closed is refused', async () => {
    const other = await member('ustaad', 'naya');
    const q = await ask(other, { title: 'Closed meanwhile' });
    let closed = 0;
    const late = inTx((tx, key, args) => {
      // The read of the status under the lock: the closing has just committed.
      if (key === 'select' && Object.keys(args[0] ?? {}).join() === 'status') {
        closed += 1;
        void tx
          .execute(sql`update ustaad_questions set status = 'closed' where code = ${q.code}`)
          .then(() => undefined);
      }
      return plain(tx, key, args);
    });
    await expect(
      answerUstaadQuestion(late, helper, q.code, { body: 'Too late', correction: 'none', idemKey: key() }),
    ).rejects.toMatchObject({ code: 'USTAAD_QUESTION_CLOSED' });
    expect(closed).toBe(1);
  });

  it('an answer that was being saved when the closing began keeps the question open', async () => {
    const other = await member('ustaad', 'naya');
    const q = await ask(other, { title: 'Answered meanwhile' });
    await answer(helper, q.code);
    const [row] = await db.select().from(s.ustaadQuestions).where(eq(s.ustaadQuestions.code, q.code));
    let reads = 0;
    const closing = inTx(async (tx, key, args) => {
      const rows = await (plain(tx, key, args) as Promise<unknown>);
      reads += 1;
      if (key === 'execute' && reads === 1)
        await tx.insert(s.ustaadAnswers).values({
          questionId: row?.id ?? '',
          authorId: quiet.memberId,
          body: 'One more way',
          updatedAt: inDays(30),
        });
      return rows;
    });
    await closeQuietUstaadQuestions(closing, { now: inDays(62) });
    expect(reads).toBeGreaterThan(1);
    expect((await statusOf(q.code))?.status).toBe('answered');
  });

  it('at most 50 questions of one asker close (and are locked) at a time; the rest the hour after', async () => {
    const other = await member('ustaad', 'naya');
    const codes: string[] = [];
    for (let i = 0; i < 52; i += 1) codes.push((await ask(other, { title: `Many ${String(i)}` })).code);
    const stillOpen = async () =>
      (await Promise.all(codes.map(statusOf))).filter((q) => q?.status === 'open').length;
    await closeQuietUstaadQuestions(t(), { now: inDays(62) });
    expect(await stillOpen()).toBe(2);
    await closeQuietUstaadQuestions(t(), { now: new Date(inDays(62).getTime() + 3_600_000) });
    expect(await stillOpen()).toBe(0);
    expect(await bells(other.userId)).toHaveLength(1);
  });

  it('both sides lock the question first', async () => {
    const other = await member('ustaad', 'naya');
    const q = await ask(other, { title: 'One at a time' });
    const sent: string[] = [];
    const logged = drizzle(client, {
      schema: s,
      casing: 'snake_case',
      logger: { logQuery: (text) => void sent.push(text) },
    }) as unknown as Tx;
    await answerUstaadQuestion(logged, helper, q.code, {
      body: 'Clean the plug',
      correction: 'none',
      idemKey: key(),
    });
    const at = (re: RegExp) => sent.findIndex((x) => re.test(x));
    expect(at(/from "ustaad_questions".* for no key update/s)).toBeGreaterThan(-1);
    expect(at(/from "ustaad_questions".* for no key update/s)).toBeLessThan(
      at(/insert into "ustaad_answers"/),
    );
    sent.length = 0;
    await closeQuietUstaadQuestions(logged, { now: inDays(62) });
    expect((await statusOf(q.code))?.status).toBe('closed');
    expect(at(/from ustaad_questions q.*for no key update of q/s)).toBeGreaterThan(-1);
    expect(at(/from ustaad_questions q.*for no key update of q/s)).toBeLessThan(
      at(/update ustaad_questions/),
    );
  });

  it('the "a question needs an Ustaad" bells of a closed question are done', async () => {
    const other = await member('ustaad', 'naya');
    const q = await ask(other, { title: 'Bell goes away' });
    const [row] = await db.select().from(s.ustaadQuestions).where(eq(s.ustaadQuestions.code, q.code));
    const waiting = () =>
      db
        .select({ resolved: s.notifications.resolvedAt })
        .from(s.notifications)
        .where(
          and(
            eq(s.notifications.kind, 'ustaad.question_waiting'),
            eq(s.notifications.entityId, row?.id ?? ''),
          ),
        );
    expect((await waiting()).length).toBeGreaterThan(0);
    await closeQuietUstaadQuestions(t(), { now: inDays(62) });
    expect((await waiting()).every((x) => x.resolved !== null)).toBe(true);
  });
});

describe('learn', () => {
  let video = '';
  let link = '';
  beforeAll(async () => {
    const [course] = await db
      .insert(s.ustaadCourses)
      .values({
        code: 'how_to_use',
        titleEn: 'How to use Ustaad Network',
        titleHi: 'उस्ताद नेटवर्क कैसे चलाएँ',
      })
      .returning();
    const media = await audio(ustaad.memberId, {
      kind: 'video',
      declaredMime: 'video/mp4',
      declaredBytes: 2_000_000,
      objectKey: `m/${ustaad.memberId}/${randomUUID()}.mp4`,
    });
    const rows = await db
      .insert(s.ustaadLearningResources)
      .values([
        {
          courseId: course?.id ?? null,
          kind: 'hosted_video',
          titleEn: 'Ask by voice',
          titleHi: 'बोलकर पूछो',
          durationS: 100,
          mediaId: media,
          label: 'mechdost_training',
        },
        {
          kind: 'external_link',
          titleEn: 'Spark plug basics',
          titleHi: 'स्पार्क प्लग की बातें',
          url: 'https://example.com/x',
        },
      ])
      .returning();
    video = rows[0]?.id ?? '';
    link = rows[1]?.id ?? '';
  });

  /** Simulate time passing: move the row's last write back (the touch trigger is paused so the UPDATE keeps it). */
  async function backdate(m: M, resourceId: string, seconds: number) {
    await db.execute(
      sql.raw(
        'alter table ustaad_learning_progress disable trigger ustaad_learning_progress_touch_updated_at',
      ),
    );
    await db
      .update(s.ustaadLearningProgress)
      .set({ updatedAt: sql`now() - make_interval(secs => ${seconds})` })
      .where(
        and(
          eq(s.ustaadLearningProgress.memberId, m.memberId),
          eq(s.ustaadLearningProgress.resourceId, resourceId),
        ),
      );
    await db.execute(
      sql.raw(
        'alter table ustaad_learning_progress enable trigger ustaad_learning_progress_touch_updated_at',
      ),
    );
  }

  it('jump to the end is refused: a delta counts only up to the DB time since the last write', async () => {
    const m = await member('apprentice');
    const first = await writeUstaadLearnProgress(t(), m, video, { deltaSeconds: 100 });
    expect(first.completed).toBe(false);
    expect(first.watchedSeconds).toBeLessThanOrEqual(30);
    // Straight away again: no time has passed and the slack is spent, so almost nothing more counts.
    const again = await writeUstaadLearnProgress(t(), m, video, { deltaSeconds: 100 });
    expect(again.watchedSeconds).toBeLessThanOrEqual(first.watchedSeconds + 2);
  });

  it('20 heartbeats of 300 s within seconds add up to the elapsed time + one slack, never a completion', async () => {
    const [long] = await db
      .insert(s.ustaadLearningResources)
      .values({
        kind: 'hosted_video',
        titleEn: 'Long clip',
        titleHi: 'लंबी क्लिप',
        durationS: 600,
        mediaId: await audio(ustaad.memberId, {
          kind: 'video',
          declaredMime: 'video/mp4',
          objectKey: `m/${ustaad.memberId}/${randomUUID()}.mp4`,
        }),
      })
      .returning();
    const m = await member('apprentice');
    const started = Date.now();
    let last = { watchedSeconds: 0, completed: false };
    for (let i = 0; i < 20; i += 1)
      last = await writeUstaadLearnProgress(t(), m, long?.id ?? '', { deltaSeconds: 300 });
    const elapsed = Math.ceil((Date.now() - started) / 1000);
    expect(elapsed).toBeLessThanOrEqual(10);
    expect(last.watchedSeconds).toBeLessThanOrEqual(elapsed + 30);
    expect(last.completed).toBe(false);
  });

  it('a hosted video completes at ≥ 80 % watched, in real time; seconds only go up', async () => {
    const w1 = await writeUstaadLearnProgress(t(), asker, video, { deltaSeconds: 30 });
    expect(w1).toEqual({ watchedSeconds: 30, completed: false });
    await backdate(asker, video, 60);
    const w2 = await writeUstaadLearnProgress(t(), asker, video, { deltaSeconds: 49 });
    expect(w2).toEqual({ watchedSeconds: 79, completed: false });
    await backdate(asker, video, 60);
    const w3 = await writeUstaadLearnProgress(t(), asker, video, { deltaSeconds: 1 });
    expect(w3.completed).toBe(true);
    const [c] = await db
      .select()
      .from(s.ustaadMemberCounters)
      .where(eq(s.ustaadMemberCounters.memberId, asker.memberId));
    expect(c?.videosWatched).toBe(1);
    // A replay after completion does not count twice.
    await backdate(asker, video, 60);
    await writeUstaadLearnProgress(t(), asker, video, { deltaSeconds: 20 });
    const [c2] = await db
      .select()
      .from(s.ustaadMemberCounters)
      .where(eq(s.ustaadMemberCounters.memberId, asker.memberId));
    expect(c2?.videosWatched).toBe(1);
  });

  it('a self mark only for external links; hosted videos need watched seconds', async () => {
    await expect(writeUstaadLearnProgress(t(), asker, video, { selfMark: true })).rejects.toMatchObject({
      code: 'USTAAD_LEARN_KIND',
    });
    expect((await writeUstaadLearnProgress(t(), asker, link, { selfMark: true })).completed).toBe(true);
  });

  it('hosted video completions share the daily completion cap with self marks', async () => {
    const vids = await db
      .insert(s.ustaadLearningResources)
      .values(
        await Promise.all(
          Array.from({ length: 6 }, async (_, i) => ({
            kind: 'hosted_video',
            titleEn: `Clip ${String(i)}`,
            titleHi: `क्लिप ${String(i)}`,
            durationS: 10,
            mediaId: await audio(ustaad.memberId, {
              kind: 'video',
              declaredMime: 'video/mp4',
              objectKey: `m/${ustaad.memberId}/${randomUUID()}.mp4`,
            }),
          })),
        ),
      )
      .returning();
    const m = await member('apprentice');
    for (const r of vids.slice(0, 5))
      expect((await writeUstaadLearnProgress(t(), m, r.id, { deltaSeconds: 10 })).completed).toBe(true);
    await expect(
      writeUstaadLearnProgress(t(), m, vids[5]?.id ?? '', { deltaSeconds: 10 }),
    ).rejects.toMatchObject({
      code: 'USTAAD_DAILY_CAP',
    });
  });

  it('self marks are capped at learn.self_mark_daily_cap a day', async () => {
    const extra = await db
      .insert(s.ustaadLearningResources)
      .values(
        Array.from({ length: 6 }, (_, i) => ({
          kind: 'external_link',
          titleEn: `Link ${String(i)}`,
          titleHi: `लिंक ${String(i)}`,
          url: `https://example.com/${String(i)}`,
        })),
      )
      .returning();
    const m = await member('apprentice');
    for (const r of extra.slice(0, 5)) await writeUstaadLearnProgress(t(), m, r.id, { selfMark: true });
    await expect(
      writeUstaadLearnProgress(t(), m, extra[5]?.id ?? '', { selfMark: true }),
    ).rejects.toMatchObject({
      code: 'USTAAD_DAILY_CAP',
    });
  });

  it('the Learn view carries my own data saver choice', async () => {
    expect((await ustaadLearnView(t(), asker)).dataSaver).toBe(true);
    await db.update(s.ustaadMembers).set({ dataSaver: false }).where(eq(s.ustaadMembers.id, asker.memberId));
    expect((await ustaadLearnView(t(), asker)).dataSaver).toBe(false);
  });

  it('the Learn view lists courses with Hindi titles, the training label and my progress', async () => {
    const v = await ustaadLearnView(t(), asker);
    const course = v.courses.find((c) => c.code === 'how_to_use');
    expect(course?.titleHi).toBe('उस्ताद नेटवर्क कैसे चलाएँ');
    expect(course?.resources[0]).toMatchObject({ label: 'mechdost_training', completed: true });
    expect(v.loose.length).toBeGreaterThan(0);
  });
});
