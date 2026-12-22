/**
 * Members edit their own words (founder 2026-12-01, Q-U-MINE1, spec 23 § 21z.9): the new text goes through the same
 * first pass as a new post (block refuses, hold keeps it for a manager), every earlier version is kept append-only,
 * a stale edit is a 409, someone else's item is a 404, and a poll's options lock once anyone voted.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { and, asc, eq } from 'drizzle-orm';
import {
  answerUstaadQuestion,
  askUstaadQuestion,
  createUstaadPost,
  editUstaadContent,
  ensureUser,
  joinUstaad,
  listUstaadContentRevisions,
  listUstaadMyContent,
  loadEditableUstaadContent,
  relabelUstaadPollOptions,
  syncRbacCatalogue,
  ustaadPostDetail,
  voteUstaadPoll,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { seedServiceFixture, type Fixture } from './service-fixture';

const holds = vi.hoisted(() => ({ opened: [] as string[], refreshed: [] as string[] }));
vi.mock('../src/repo/ustaad/moderation', () => ({
  screenUstaadContent: (_tx: unknown, input: { text: string | null }) =>
    Promise.resolve(
      input.text?.includes('BLOCKME') ? 'block' : input.text?.includes('HOLDME') ? 'hold' : 'ok',
    ),
  screenUstaadVerdict: (_tx: unknown, input: { text: string | null }) =>
    Promise.resolve(
      input.text?.includes('BLOCKME') ? 'block' : input.text?.includes('HOLDME') ? 'hold' : 'ok',
    ).then((outcome) => ({ outcome, signals: [] })),
  openUstaadAutoHoldReport: (_tx: unknown, input: { targetId: string }) => {
    holds.opened.push(input.targetId);
    return Promise.resolve(null);
  },
  refreshUstaadHoldReport: (_tx: unknown, input: { postId: string }) => {
    holds.refreshed.push(input.postId);
    return Promise.resolve(holds.opened.includes(input.postId));
  },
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
    firebaseUid: `ustaad-edit-${id}`,
    phone: `+9196400${id.padStart(5, '0')}`,
    email: `ustaad-edit-${id}@example.com`,
    emailVerified: true,
  });
  const m = await joinUstaad(
    t(),
    { userId: user.id },
    {
      track: 'ustaad',
      specialities: ['two_wheeler'] as never,
      displayName: `Edit ${id}`,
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

const ask = (who: M, title: string) =>
  askUstaadQuestion(t(), who, {
    title,
    correction: 'none',
    segmentCode: 'two_wheeler',
    workCode: 'engine',
    reach: 'city',
    hideGarage: true,
    idemKey: key(),
  } as never);

const versionOf = async (id: string) => (await loadEditableUstaadContent(t(), actorOf(id), id)).version;
const owners = new Map<string, M>();
const actorOf = (id: string): M => {
  const m = owners.get(id);
  if (!m) throw new Error('unknown owner');
  return m;
};
function own<T extends { id: string }>(who: M, made: T): T {
  owners.set(made.id, who);
  return made;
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

describe('editing my own post', () => {
  it('saves the new words, marks it edited and keeps the old version append-only', async () => {
    const me = await member();
    const p = own(me, await post(me, 'Clean the earth point'));
    const v1 = await versionOf(p.id);
    const first = await editUstaadContent(t(), me, p.id, {
      kind: 'post',
      version: v1,
      body: 'Clean the earth point and the terminals',
      correction: 'none',
    });
    expect(first.status).toBe('visible');
    expect(first.version).toBeGreaterThan(v1);
    const second = await editUstaadContent(t(), me, p.id, {
      kind: 'post',
      version: first.version,
      body: 'Third words',
      correction: 'none',
    });
    const view = await ustaadPostDetail(t(), me, p.id);
    expect(view.body).toBe('Third words');
    expect(view.editedAt).not.toBeNull();
    const revs = await listUstaadContentRevisions(t(), 'post', p.id);
    expect(revs.map((r) => r.body)).toEqual([
      'Clean the earth point',
      'Clean the earth point and the terminals',
    ]);
    expect(revs.map((r) => r.revisionNo)).toEqual([1, 2]);
    expect(second.version).toBeGreaterThan(first.version);
    await expect(
      db
        .update(s.ustaadContentRevisions)
        .set({ body: 'tampered' })
        .where(eq(s.ustaadContentRevisions.entityId, p.id)),
    ).rejects.toThrow();
    await expect(
      db.delete(s.ustaadContentRevisions).where(eq(s.ustaadContentRevisions.entityId, p.id)),
    ).rejects.toThrow();
  });

  it('a stale edit is a conflict and changes nothing', async () => {
    const me = await member();
    const p = own(me, await post(me, 'Original'));
    const v = await versionOf(p.id);
    await editUstaadContent(t(), me, p.id, { kind: 'post', version: v, body: 'Mine', correction: 'none' });
    await expect(
      editUstaadContent(t(), me, p.id, { kind: 'post', version: v, body: 'Stale', correction: 'none' }),
    ).rejects.toMatchObject({ status: 409 });
    expect((await ustaadPostDetail(t(), me, p.id)).body).toBe('Mine');
  });

  it("someone else's post is a 404, and the edit never reads the other member's words", async () => {
    const me = await member();
    const other = await member();
    const p = own(me, await post(me, 'Mine only'));
    const v = await versionOf(p.id);
    await expect(
      editUstaadContent(t(), other, p.id, { kind: 'post', version: v, body: 'Hijack', correction: 'none' }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(loadEditableUstaadContent(t(), other, p.id)).rejects.toMatchObject({ status: 404 });
    expect((await ustaadPostDetail(t(), me, p.id)).body).toBe('Mine only');
  });

  it('words the first pass blocks are refused, nothing is saved; held words keep the post held and open a report', async () => {
    const me = await member();
    const p = own(me, await post(me, 'Fine words'));
    const v = await versionOf(p.id);
    await expect(
      editUstaadContent(t(), me, p.id, { kind: 'post', version: v, body: 'BLOCKME', correction: 'none' }),
    ).rejects.toMatchObject({ code: 'USTAAD_CONTENT_BLOCKED' });
    expect(await listUstaadContentRevisions(t(), 'post', p.id)).toHaveLength(0);
    const r = await editUstaadContent(t(), me, p.id, {
      kind: 'post',
      version: v,
      body: 'HOLDME words',
      correction: 'none',
    });
    expect(r.status).toBe('held');
    expect(holds.opened).toContain(p.id);
    const [row] = await db.select().from(s.ustaadPosts).where(eq(s.ustaadPosts.id, p.id));
    expect(row?.status).toBe('held');
    // A later clean edit never releases it by itself: a community manager decides.
    const again = await editUstaadContent(t(), me, p.id, {
      kind: 'post',
      version: r.version,
      body: 'Clean again',
      correction: 'none',
    });
    expect(again.status).toBe('held');
    // The open report moves on with the words (a decision on the old ones is stale); no second report is opened.
    expect(holds.refreshed.filter((id) => id === p.id)).toHaveLength(2);
    expect(holds.opened.filter((id) => id === p.id)).toHaveLength(1);
  });

  it('a removed or hidden post cannot be edited', async () => {
    const me = await member();
    const p = own(me, await post(me, 'Going away'));
    const v = await versionOf(p.id);
    await db.update(s.ustaadPosts).set({ status: 'removed' }).where(eq(s.ustaadPosts.id, p.id));
    await expect(
      editUstaadContent(t(), me, p.id, { kind: 'post', version: v, body: 'Back', correction: 'none' }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('a fix log field edit is refused on other kinds of post', async () => {
    const me = await member();
    const p = own(me, await post(me, 'Plain'));
    const v = await versionOf(p.id);
    await expect(
      editUstaadContent(t(), me, p.id, {
        kind: 'post',
        version: v,
        fixFix: 'Changed plug',
        correction: 'none',
      }),
    ).rejects.toMatchObject({ status: 422 });
  });
});

describe('editing a poll', () => {
  it('options change until anyone votes; the body text always can', async () => {
    const me = await member();
    const voter = await member();
    const p = own(
      me,
      await post(me, 'Which oil?', {
        kind: 'poll',
        poll: { options: ['10W30', '20W40'], closesInHours: 24 },
      }),
    );
    const v = await versionOf(p.id);
    const r = await editUstaadContent(t(), me, p.id, {
      kind: 'post',
      version: v,
      pollOptions: ['10W-30', '20W-40'],
      correction: 'none',
    });
    const detail = await ustaadPostDetail(t(), me, p.id);
    expect(detail.poll?.options.map((o) => o.label)).toEqual(['10W-30', '20W-40']);
    const optionId = detail.poll?.options[0]?.id ?? '';
    await voteUstaadPoll(t(), voter, detail.poll?.id ?? '', optionId);
    const locked = await loadEditableUstaadContent(t(), me, p.id);
    expect(locked.pollLocked).toBe(true);
    await expect(
      editUstaadContent(t(), me, p.id, {
        kind: 'post',
        version: r.version,
        pollOptions: ['A', 'B'],
        correction: 'none',
      }),
    ).rejects.toMatchObject({ code: 'USTAAD_POLL_LOCKED' });
    const body = await editUstaadContent(t(), me, p.id, {
      kind: 'post',
      version: r.version,
      body: 'Which oil for a 110cc?',
      correction: 'none',
    });
    expect(body.status).toBe('visible');
    const after = await ustaadPostDetail(t(), me, p.id);
    expect(after.poll?.options.map((o) => o.label)).toEqual(['10W-30', '20W-40']);
    const revs = await db
      .select()
      .from(s.ustaadContentRevisions)
      .where(and(eq(s.ustaadContentRevisions.entityId, p.id)))
      .orderBy(asc(s.ustaadContentRevisions.revisionNo));
    expect(revs[0]?.pollOptions).toEqual(['10W30', '20W40']);
  });

  it('relabelling refuses by itself when a vote lands after the check (no read-then-write race)', async () => {
    const me = await member();
    const p = own(
      me,
      await post(me, 'Which plug?', { kind: 'poll', poll: { options: ['A', 'B'], closesInHours: 24 } }),
    );
    const detail = await ustaadPostDetail(t(), me, p.id);
    const pollId = detail.poll?.id ?? '';
    // A vote committed between the lock check and the update.
    await db
      .update(s.ustaadPollOptions)
      .set({ votes: 1 })
      .where(and(eq(s.ustaadPollOptions.pollId, pollId), eq(s.ustaadPollOptions.position, 1)));
    await expect(relabelUstaadPollOptions(t(), pollId, ['C', 'D'])).rejects.toMatchObject({
      code: 'USTAAD_POLL_LOCKED',
    });
  });
});

describe('editing a question and an answer', () => {
  it('the asker edits the title and body, the answerer the answer; each keeps its old words', async () => {
    const asker = await member();
    const helper = await member();
    const q = own(asker, await ask(asker, 'Activa pickup kam hai'));
    const ans = own(
      helper,
      await answerUstaadQuestion(t(), helper, q.code, {
        body: 'Plug saaf karo',
        correction: 'none',
        idemKey: key(),
      } as never),
    );
    const qv = await versionOf(q.id);
    const qr = await editUstaadContent(t(), asker, q.id, {
      kind: 'question',
      version: qv,
      title: 'Activa 5G pickup kam hai',
      body: 'Do saal purani hai',
      correction: 'none',
    });
    expect(qr.status).toBe('answered');
    const av = await versionOf(ans.id);
    await editUstaadContent(t(), helper, ans.id, {
      kind: 'answer',
      version: av,
      body: 'Plug aur air filter dekho',
      correction: 'none',
    });
    expect((await listUstaadContentRevisions(t(), 'question', q.id))[0]?.title).toBe('Activa pickup kam hai');
    expect((await listUstaadContentRevisions(t(), 'answer', ans.id))[0]?.body).toBe('Plug saaf karo');
    const mine = await listUstaadMyContent(t(), asker, { kind: 'question', limit: 5 });
    expect(mine.items[0]).toMatchObject({ canEdit: true, edited: true });
    await expect(
      editUstaadContent(t(), asker, ans.id, {
        kind: 'answer',
        version: av + 5,
        body: 'Not mine',
        correction: 'none',
      }),
    ).rejects.toMatchObject({ status: 404 });
  });
});
