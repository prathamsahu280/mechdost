/**
 * Mechanic Network launch cleanup (founder 2026-12-01; docs/runbooks/ustaad-launch.md): selection by the QA tester
 * list / test-phone range and by explicit text markers, protection of everyone else's content, the human-look list,
 * removal through the normal path (archive + events + audit, append-only tables only appended), idempotency, media.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, inArray, sql } from 'drizzle-orm';
import {
  addUstaadPreviewTester,
  applyUstaadLaunchCleanup,
  ensureUser,
  joinUstaad,
  markLaunchMediaPurged,
  planUstaadLaunchCleanup,
  purgeableLaunchMedia,
  syncRbacCatalogue,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { addWorkshop, seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;

interface M {
  userId: string;
  memberId: string;
}
let n = 0;

async function member(name: string, phone?: string): Promise<M> {
  n += 1;
  const id = String(n).padStart(4, '0');
  const user = await ensureUser(db, {
    firebaseUid: `ustaad-cleanup-${id}`,
    phone: phone ?? `+9197200${id.padStart(5, '0')}`,
    email: `ustaad-cleanup-${id}@example.com`,
    emailVerified: true,
  });
  const m = await joinUstaad(
    t(),
    { userId: user.id },
    {
      track: 'ustaad',
      specialities: ['two_wheeler'] as never,
      displayName: name,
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
  return { userId: user.id, memberId: m.id };
}

async function post(author: M, body: string, kind = 'photo'): Promise<string> {
  const [p] = await db
    .insert(s.ustaadPosts)
    .values({
      authorId: author.memberId,
      cityId: f.raipur,
      kind,
      body,
      ...(kind === 'story' ? { expiresAt: new Date(Date.now() + 86_400_000) } : {}),
    })
    .returning();
  if (!p) throw new Error('post');
  return p.id;
}

async function mediaOf(owner: M, postId?: string): Promise<string> {
  const [m] = await db
    .insert(s.ustaadMedia)
    .values({
      ownerMemberId: owner.memberId,
      host: 'supabase',
      bucket: 'media',
      kind: 'image',
      status: 'verified',
      declaredBytes: 40_000,
      declaredMime: 'image/webp',
      sha256: 'b'.repeat(64),
      objectKey: `m/${owner.memberId}/${randomUUID()}.webp`,
      uploadExpiresAt: new Date(Date.now() + 3_600_000),
    })
    .returning();
  if (!m) throw new Error('media');
  if (postId) await db.insert(s.ustaadPostMedia).values({ postId, mediaId: m.id, position: 0 });
  return m.id;
}

const statusOf = async (postId: string) =>
  (await db.select({ st: s.ustaadPosts.status }).from(s.ustaadPosts).where(eq(s.ustaadPosts.id, postId)))[0]
    ?.st;

let listed: M; // on the preview-tester list
let phoned: M; // on the QA phone range, not on the list
let real: M; // an ordinary member
type IdKey =
  | 'listedPost'
  | 'listedStory'
  | 'markerPost'
  | 'phonedPost'
  | 'realComment'
  | 'realLowerMarker'
  | 'realMarker'
  | 'realMessage'
  | 'realPost'
  | 'realQuestion'
  | 'testerAnswer'
  | 'testerComment'
  | 'testerJob'
  | 'testerMessage'
  | 'testerQuestion';
const ids = {} as Record<IdKey, string>;
let mediaIdOfListed = '';

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  f = await seedServiceFixture(db);
  await db.insert(s.ustaadReachCities).values({ cityId: f.raipur });
  listed = await member('Tester Listed');
  phoned = await member('Tester Phone', '+919000000042');
  real = await member('Real Mistri');
  await addUstaadPreviewTester(t(), {
    staffUserId: f.staff,
    identifier:
      (await db.select({ p: s.users.phone }).from(s.users).where(eq(s.users.id, listed.userId)))[0]?.p ?? '',
    reasonCode: 'qa_run',
    note: 'QA run',
  });

  ids.listedPost = await post(listed, 'Plain post by a listed tester');
  ids.listedStory = await post(listed, 'Story by a listed tester', 'story');
  ids.phonedPost = await post(phoned, 'Plain post by a phone-range tester');
  ids.markerPost = await post(listed, 'Brake pad change (QA run 3)');
  ids.realPost = await post(real, 'Clutch plate badla, kaam ho gaya');
  ids.realMarker = await post(real, 'Someone pasted QA TEST here');
  ids.realLowerMarker = await post(real, 'Another QA test pasted');
  mediaIdOfListed = await mediaOf(listed, ids.listedPost);
  await mediaOf(real, ids.realPost);

  const [c] = await db
    .insert(s.ustaadComments)
    .values({ postId: ids.realPost, authorId: listed.memberId, body: 'Nice work' })
    .returning();
  ids.testerComment = c?.id ?? '';
  const [rc] = await db
    .insert(s.ustaadComments)
    .values({ postId: ids.realPost, authorId: real.memberId, body: 'Thanks' })
    .returning();
  ids.realComment = rc?.id ?? '';

  const [q] = await db
    .insert(s.ustaadQuestions)
    .values({
      code: 'UQ-RPR-2026-CLEANA',
      askerId: listed.memberId,
      cityId: f.raipur,
      title: 'Why does it knock?',
    })
    .returning();
  ids.testerQuestion = q?.id ?? '';
  const [rq] = await db
    .insert(s.ustaadQuestions)
    .values({
      code: 'UQ-RPR-2026-CLEANB',
      askerId: real.memberId,
      cityId: f.raipur,
      title: 'Valve clearance?',
    })
    .returning();
  ids.realQuestion = rq?.id ?? '';
  const [a] = await db
    .insert(s.ustaadAnswers)
    .values({ questionId: ids.realQuestion, authorId: phoned.memberId, body: 'Check the shim' })
    .returning();
  ids.testerAnswer = a?.id ?? '';

  const ws = await addWorkshop(db, f);
  const [j] = await db
    .insert(s.ustaadJobs)
    .values({
      code: 'UJ-RPR-2026-CLEANA',
      employerMemberId: listed.memberId,
      workshopId: ws.id,
      cityId: f.raipur,
      areaLabel: 'Pandri',
      roleCode: 'helper',
      title: 'Helper wanted',
      description: 'Full day helper.',
      payMinPaiseMonth: 800_000,
      payMaxPaiseMonth: 1_000_000,
      timing: '9 to 7',
      adultAttestedAt: new Date(),
      expiresAt: new Date(Date.now() + 86_400_000),
      status: 'open',
    })
    .returning();
  ids.testerJob = j?.id ?? '';

  const [low, high] = [listed.memberId, real.memberId].sort() as [string, string];
  const [th] = await db
    .insert(s.ustaadThreads)
    .values({ lowId: low, highId: high, requestedBy: listed.memberId, status: 'open' })
    .returning();
  const [msg] = await db
    .insert(s.ustaadMessages)
    .values({ threadId: th?.id ?? '', senderId: listed.memberId, body: 'hello from tester' })
    .returning();
  ids.testerMessage = msg?.id ?? '';
  const [rmsg] = await db
    .insert(s.ustaadMessages)
    .values({ threadId: th?.id ?? '', senderId: real.memberId, body: 'hello back' })
    .returning();
  ids.realMessage = rmsg?.id ?? '';
});
afterAll(async () => {
  await client.close();
});

describe('launch cleanup plan', () => {
  it('selects tester content by list and by phone range, and QA-marked text, with the matching rule', async () => {
    const plan = await planUstaadLaunchCleanup(t());
    const byId = new Map(plan.remove.map((r) => [r.id, r]));
    expect(byId.get(ids.listedPost)?.rules).toEqual(['tester_list']);
    expect(byId.get(ids.listedStory)?.type).toBe('story');
    expect(byId.get(ids.phonedPost)?.rules).toEqual(['qa_test_phone']);
    expect(byId.get(ids.markerPost)?.rules).toEqual(['tester_list', 'text_marker']);
    for (const k of [
      'testerComment',
      'testerQuestion',
      'testerAnswer',
      'testerJob',
      'testerMessage',
    ] as const)
      expect(byId.has(ids[k]), k).toBe(true);
  });

  it('never selects a non-tester item; a marker on a non-tester post goes to the human-look list only', async () => {
    const plan = await planUstaadLaunchCleanup(t());
    const removeIds = new Set(plan.remove.map((r) => r.id));
    for (const k of [
      'realPost',
      'realComment',
      'realQuestion',
      'realMessage',
      'realMarker',
      'realLowerMarker',
    ] as const)
      expect(removeIds.has(ids[k]), k).toBe(false);
    expect(plan.needsLook.map((r) => r.id).sort()).toEqual([ids.realMarker, ids.realLowerMarker].sort());
    expect(plan.needsLook.every((r) => r.rules.join() === 'text_marker')).toBe(true);
  });

  it('prints nothing about phones and lists the media of removed items as deletable', async () => {
    const plan = await planUstaadLaunchCleanup(t());
    const json = JSON.stringify(plan);
    expect(json).not.toMatch(/\+91\d{6,}/);
    expect(json).not.toContain('9000000042');
    const m = plan.media.find((x) => x.id === mediaIdOfListed);
    expect(m?.fromRemovedContent).toBe(true);
    expect(plan.media.some((x) => x.ownerName === 'Real Mistri')).toBe(false);
  });
});

describe('launch cleanup apply', () => {
  it('removes only the planned rows through the removal path, appends events, archive and one audit row', async () => {
    const eventsBefore = (await db.select({ c: sql<number>`count(*)::int` }).from(s.ustaadEvents))[0]?.c ?? 0;
    const report = (
      code: string,
      targetType: string,
      targetId: string,
      status = 'open',
      over: object = {},
    ) => ({
      code: `UR-RPR-2026-${code}`,
      targetType,
      targetId,
      cityId: f.raipur,
      source: 'auto_scam',
      reasonCode: 'job_scam',
      dueAt: new Date(),
      status,
      ...over,
    });
    await db.insert(s.ustaadReports).values([
      report('AAAAAC', 'post', ids.listedPost),
      report('AAAAAD', 'message', ids.testerMessage),
      report('AAAAAE', 'post', ids.markerPost, 'in_review'),
      report('AAAAAF', 'post', ids.realPost),
      // A person's report, a legal order and a child-safety reason are never closed by a tool.
      report('AAAAAG', 'post', ids.listedPost, 'open', { source: 'member', reporterId: real.memberId }),
      report('AAAAAH', 'post', ids.listedPost, 'open', { source: 'legal_order' }),
      report('AAAAAJ', 'post', ids.listedPost, 'open', { source: 'auto_word', reasonCode: 'minor' }),
    ]);
    const plan = await planUstaadLaunchCleanup(t());
    const res = await db.transaction((tx) => applyUstaadLaunchCleanup(tx, plan));
    // Nothing of a removed item waits in the queue for ever; a report somebody is deciding, and one on real content, stay.
    const reports = await db.select().from(s.ustaadReports).orderBy(s.ustaadReports.code);
    expect(reports.map((r) => r.status)).toEqual([
      'dismissed',
      'dismissed',
      'in_review',
      'open',
      'open',
      'open',
      'open',
    ]);
    expect(res.reportsClosed).toBe(2);
    expect(res.reportsLeft.map((c) => c.slice(-1)).sort()).toEqual(['E', 'G', 'H', 'J']);
    const closed = await db
      .select()
      .from(s.ustaadEvents)
      .where(eq(s.ustaadEvents.kind, 'closed_target_removed'));
    expect(closed.map((e) => e.entityId).sort()).toEqual(
      reports
        .slice(0, 2)
        .map((r) => r.id)
        .sort(),
    );
    expect(res.removed.post).toBe(3);
    expect(res.removed.story).toBe(1);
    expect(res.removed.comment).toBe(1);
    expect(res.removed.question).toBe(1);
    expect(res.removed.answer).toBe(1);
    expect(res.removed.job).toBe(1);
    expect(res.removed.message).toBe(1);

    expect(await statusOf(ids.listedPost)).toBe('removed');
    expect(await statusOf(ids.markerPost)).toBe('removed');
    expect(await statusOf(ids.realPost)).toBe('visible');
    expect(await statusOf(ids.realMarker)).toBe('visible');
    const [rc] = await db.select().from(s.ustaadComments).where(eq(s.ustaadComments.id, ids.realComment));
    expect(rc?.status).toBe('visible');
    const [rm] = await db.select().from(s.ustaadMessages).where(eq(s.ustaadMessages.id, ids.realMessage));
    expect(rm?.deletedAt).toBeNull();
    const [tm] = await db.select().from(s.ustaadMessages).where(eq(s.ustaadMessages.id, ids.testerMessage));
    expect(tm?.deletedAt).not.toBeNull();
    const [rq] = await db.select().from(s.ustaadQuestions).where(eq(s.ustaadQuestions.id, ids.realQuestion));
    expect(rq?.status).toBe('open');

    const archived = await db
      .select()
      .from(s.ustaadRemovedArchive)
      .where(inArray(s.ustaadRemovedArchive.targetId, [ids.listedPost, ids.testerJob]));
    expect(archived).toHaveLength(2);
    // Append-only: events only grew, and every removal left one 'removed' event.
    const eventsAfter = (await db.select({ c: sql<number>`count(*)::int` }).from(s.ustaadEvents))[0]?.c ?? 0;
    expect(eventsAfter).toBeGreaterThanOrEqual(eventsBefore + 8);
    const audit = await db.select().from(s.auditLog).where(eq(s.auditLog.action, 'ustaad.launch_cleanup'));
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit[0]?.after)).not.toMatch(/\+91/);

    const [med] = await db.select().from(s.ustaadMedia).where(eq(s.ustaadMedia.id, mediaIdOfListed));
    expect(med?.status).toBe('removed_archived');
  });

  it('is idempotent: a second plan finds nothing to remove (the human-look rows remain)', async () => {
    const plan = await planUstaadLaunchCleanup(t());
    expect(plan.remove).toEqual([]);
    expect(plan.needsLook).toHaveLength(2);
    const res = await db.transaction((tx) => applyUstaadLaunchCleanup(tx, plan));
    expect(Object.values(res.removed).reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('media: only removed-archived files of removed items are purgeable, then marked purged', async () => {
    const list = await purgeableLaunchMedia(t(), [mediaIdOfListed]);
    expect(list.map((m) => m.id)).toEqual([mediaIdOfListed]);
    expect(await markLaunchMediaPurged(t(), [mediaIdOfListed])).toBe(1);
    expect(await markLaunchMediaPurged(t(), [mediaIdOfListed])).toBe(0);
    expect(await purgeableLaunchMedia(t(), [mediaIdOfListed])).toEqual([]);
  });
});
