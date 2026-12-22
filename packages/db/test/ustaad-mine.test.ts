/**
 * My posts and Liked / Kaam ka (founder 2026-11-30, spec 23 § 21z.8): only my own items, every kind but stories, status
 * live / held / removed (with the removal reason), deleted ones gone, newest first with a keyset cursor, counts on
 * page one; the reaction lists hold live posts only and leave out removed, held, blocked, muted and left authors.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  answerUstaadQuestion,
  askUstaadQuestion,
  blockUstaadMember,
  createUstaadPost,
  deleteUstaadPost,
  ensureUser,
  joinUstaad,
  likeUstaadPost,
  listUstaadMyContent,
  listUstaadMyReactions,
  markUstaadPostUseful,
  muteUstaadMember,
  recordUstaadEvent,
  syncRbacCatalogue,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { seedServiceFixture, type Fixture } from './service-fixture';

vi.mock('../src/repo/ustaad/moderation', () => ({
  screenUstaadContent: () => Promise.resolve('ok'),
  screenUstaadVerdict: () => Promise.resolve('ok').then((outcome) => ({ outcome, signals: [] })),
  openUstaadAutoHoldReport: () => Promise.resolve(null),
}));

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;

interface M {
  userId: string;
  memberId: string;
}
let n = 0;
const OLD = new Date(Date.now() - 60 * 86_400_000);
const key = () => `k${randomUUID().replace(/-/g, '').slice(0, 20)}`;

async function member(): Promise<M> {
  n += 1;
  const id = String(n).padStart(4, '0');
  const user = await ensureUser(db, {
    firebaseUid: `ustaad-mine-${id}`,
    phone: `+9196300${id.padStart(5, '0')}`,
    email: `ustaad-mine-${id}@example.com`,
    emailVerified: true,
  });
  const m = await joinUstaad(
    t(),
    { userId: user.id },
    {
      track: 'ustaad',
      specialities: ['two_wheeler'] as never,
      displayName: `Mine ${id}`,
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
  // Verified Karigars: answering needs the verification (founder 2026-12-08).
  await db
    .update(s.ustaadMembers)
    .set({ joinedAt: OLD, level: 'naya', verificationState: 'verified' })
    .where(eq(s.ustaadMembers.id, m.id));
  return { userId: user.id, memberId: m.id };
}

const post = (who: M, body: string, extra: Record<string, unknown> = {}) =>
  createUstaadPost(t(), who, {
    kind: 'text',
    body,
    correction: 'none',
    media: [],
    tags: [],
    idemKey: key(),
    ...extra,
  } as never);

async function remove(entityType: 'post' | 'question' | 'answer', id: string, reasonCode: string) {
  const table =
    entityType === 'post' ? s.ustaadPosts : entityType === 'question' ? s.ustaadQuestions : s.ustaadAnswers;
  await db.update(table).set({ status: 'removed' }).where(eq(table.id, id));
  await recordUstaadEvent(t(), {
    entityType,
    entityId: id,
    kind: 'removed',
    fromStatus: 'visible',
    toStatus: 'removed',
    reasonCode,
    actorId: null,
    actorRole: 'staff',
    cityId: f.raipur,
  });
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  f = await seedServiceFixture(db);
  await db.insert(s.ustaadReachCities).values({ cityId: f.raipur });
});

afterAll(async () => {
  await client.close();
});

describe('my posts', () => {
  it('lists only my own posts, questions and answers with status, reason and counts; deleted and stories left out', async () => {
    const me = await member();
    const other = await member();
    const live = await post(me, 'Live tip: clean the earth point');
    const poll = await post(me, 'Which oil?', {
      kind: 'poll',
      poll: { options: ['10W30', '20W40'], closesInHours: 24 },
    });
    const held = await post(me, 'Held one');
    await db.update(s.ustaadPosts).set({ status: 'held' }).where(eq(s.ustaadPosts.id, held.id));
    const removed = await post(me, 'Removed one');
    await remove('post', removed.id, 'spam');
    const deleted = await post(me, 'Deleted by me');
    await deleteUstaadPost(t(), me, deleted.id);
    await db.insert(s.ustaadPosts).values({
      authorId: me.memberId,
      cityId: f.raipur,
      kind: 'story',
      body: 'A story',
      expiresAt: new Date(Date.now() + 3_600_000),
    });
    const theirs = await post(other, 'Not mine');
    const q = await askUstaadQuestion(t(), me, {
      title: 'Activa pickup kam hai',
      correction: 'none',
      segmentCode: 'two_wheeler',
      workCode: 'engine',
      reach: 'city',
      hideGarage: true,
      idemKey: key(),
    } as never);
    const theirQ = await askUstaadQuestion(t(), other, {
      title: 'Splendor starting problem',
      correction: 'none',
      segmentCode: 'two_wheeler',
      workCode: 'engine',
      reach: 'city',
      hideGarage: true,
      idemKey: key(),
    } as never);
    const ans = await answerUstaadQuestion(t(), me, theirQ.code, {
      body: 'Plug saaf karo',
      correction: 'none',
      idemKey: key(),
    } as never);
    await answerUstaadQuestion(t(), other, q.code, {
      body: 'Carb dekho',
      correction: 'none',
      idemKey: key(),
    } as never);
    await likeUstaadPost(t(), other, live.id);
    await markUstaadPostUseful(t(), other, live.id);

    const page = await listUstaadMyContent(t(), me, { kind: 'all', limit: 20 });
    const ids = page.items.map((i) => i.id);
    expect(ids).not.toContain(deleted.id);
    expect(ids).not.toContain(theirs.id);
    expect(ids).not.toContain(theirQ.id);
    expect(page.items.some((i) => i.text === 'A story')).toBe(false);
    expect(page.counts).toEqual({ post: 4, question: 1, answer: 1 });
    // Newest first.
    const times = page.items.map((i) => i.createdAt);
    expect([...times].sort().reverse()).toEqual(times);

    const byId = new Map(page.items.map((i) => [i.id, i]));
    expect(byId.get(live.id)).toMatchObject({
      kind: 'post',
      postKind: 'text',
      status: 'live',
      canDelete: true,
      removedReason: null,
      counts: { useful: 1, replies: 0 },
    });
    expect(byId.get(poll.id)).toMatchObject({ postKind: 'poll', status: 'live' });
    expect(byId.get(held.id)).toMatchObject({ status: 'held', canDelete: true });
    expect(byId.get(removed.id)).toMatchObject({
      status: 'removed',
      removedReason: 'spam',
      canDelete: false,
    });
    expect(byId.get(q.id)).toMatchObject({
      kind: 'question',
      code: q.code,
      status: 'live',
      questionStatus: 'answered',
      counts: { likes: null, replies: 1 },
      canDelete: false,
    });
    expect(byId.get(ans.id)).toMatchObject({ kind: 'answer', code: theirQ.code, status: 'live' });
  });

  it('filters by kind and pages with a cursor (no repeats, no skips; counts only on page one)', async () => {
    const me = await member();
    const made: string[] = [];
    for (let i = 0; i < 5; i += 1) made.push((await post(me, `Post ${i}`)).id);
    const seen: string[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      const page = await listUstaadMyContent(t(), me, {
        kind: 'post',
        limit: 2,
        ...(cursor ? { cursor } : {}),
      });
      if (pages > 0) expect(page.counts).toBeNull();
      seen.push(...page.items.map((i) => i.id));
      cursor = page.nextCursor ?? undefined;
      pages += 1;
    } while (cursor);
    expect(pages).toBe(3);
    expect(seen).toEqual([...made].reverse());
    const qs = await listUstaadMyContent(t(), me, { kind: 'question', limit: 20 });
    expect(qs.items).toEqual([]);
    expect(qs.counts).toEqual({ post: 5, question: 0, answer: 0 });
  });

  it('a removed question and answers under it show as removed', async () => {
    const me = await member();
    const q = await askUstaadQuestion(t(), me, {
      title: 'Pulsar clutch hard',
      correction: 'none',
      segmentCode: 'two_wheeler',
      workCode: 'engine',
      reach: 'city',
      hideGarage: true,
      idemKey: key(),
    } as never);
    await remove('question', q.id, 'abuse');
    const page = await listUstaadMyContent(t(), me, { kind: 'question', limit: 20 });
    expect(page.items[0]).toMatchObject({ status: 'removed', removedReason: 'abuse', questionStatus: null });
  });
});

describe('liked and kaam ka', () => {
  it('lists live posts I reacted to, newest first, per type; leaves out removed, held, blocked, muted and left authors', async () => {
    const me = await member();
    const a = await member();
    const b = await member();
    const c = await member();
    const d = await member();
    const e = await member();
    const keep1 = await post(a, 'Keep one');
    const keep2 = await post(a, 'Keep two');
    const gone = await post(a, 'Will be removed');
    const held = await post(a, 'Will be held');
    const blocked = await post(b, 'Blocked author');
    const muted = await post(c, 'Muted author');
    const left = await post(d, 'Author left');
    const usefulOnly = await post(e, 'Only kaam ka');
    for (const p of [keep1, keep2, gone, held, blocked, muted, left]) await likeUstaadPost(t(), me, p.id);
    await markUstaadPostUseful(t(), me, usefulOnly.id);
    await markUstaadPostUseful(t(), me, keep1.id);
    await remove('post', gone.id, 'spam');
    await db.update(s.ustaadPosts).set({ status: 'held' }).where(eq(s.ustaadPosts.id, held.id));
    await blockUstaadMember(t(), me, b.memberId);
    await muteUstaadMember(t(), me, c.memberId, true);
    await db
      .update(s.ustaadMembers)
      .set({ status: 'left', leftAt: new Date() })
      .where(eq(s.ustaadMembers.id, d.memberId));

    const liked = await listUstaadMyReactions(t(), me, { type: 'like', limit: 20 });
    expect(liked.items.map((p) => p.id)).toEqual([keep2.id, keep1.id]);
    expect(liked.items.every((p) => p.likedByMe)).toBe(true);
    const useful = await listUstaadMyReactions(t(), me, { type: 'useful', limit: 20 });
    expect(useful.items.map((p) => p.id)).toEqual([keep1.id, usefulOnly.id]);

    const first = await listUstaadMyReactions(t(), me, { type: 'like', limit: 1 });
    expect(first.items.map((p) => p.id)).toEqual([keep2.id]);
    expect(first.nextCursor).not.toBeNull();
    const second = await listUstaadMyReactions(t(), me, {
      type: 'like',
      limit: 1,
      cursor: first.nextCursor ?? undefined,
    });
    expect(second.items.map((p) => p.id)).toEqual([keep1.id]);
    expect(second.nextCursor).toBeNull();

    // Another member's reaction lists never include mine.
    const theirs = await listUstaadMyReactions(t(), a, { type: 'like', limit: 20 });
    expect(theirs.items).toEqual([]);
  });
});
