/**
 * The weekly summary of the Mechanic Network (founder 2026-12-24; spec 23 § 12; setting `ustaad.notify.digest`): what counts as
 * missed, one bell per member and ISO week however often the worker runs, nothing when there is nothing to say, the member's
 * language and push choice, quiet hours, the admin switch, and nothing about people or posts the member may not see.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import {
  ensureUser,
  joinUstaad,
  likeUstaadPost,
  sendUstaadWeeklyDigests,
  setNoticePreferences,
  syncRbacCatalogue,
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
let n = 0;
async function member(specialities = ['two_wheeler'], language: 'en' | 'hi' = 'en'): Promise<M> {
  n += 1;
  const id = String(n).padStart(4, '0');
  const user = await ensureUser(db, {
    firebaseUid: `digest-${id}`,
    phone: `+9196010${id.padStart(5, '0')}`,
    email: `digest-${id}@example.com`,
    emailVerified: true,
  });
  await db.update(s.users).set({ language }).where(eq(s.users.id, user.id));
  const m = await joinUstaad(
    t(),
    { userId: user.id },
    {
      track: 'ustaad',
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
  // Last seen before the week, so everything in it was missed.
  await lastSeen({ userId: user.id, memberId: m.id }, ist('2026-12-19T12:00:00'));
  return { userId: user.id, memberId: m.id };
}
const lastSeen = (m: M, at: Date) =>
  db.update(s.ustaadMembers).set({ lastActiveAt: at }).where(eq(s.ustaadMembers.id, m.memberId));

const ist = (iso: string) => new Date(`${iso}+05:30`);
/** The week of 21 to 27 December 2026 (W52), sent on Monday the 28th. */
const WED = ist('2026-12-23T12:00:00');
const MONDAY = ist('2026-12-28T10:00:00');
/** Most tests are about a normal week, where every visit is known. */
const send = (opts: NonNullable<Parameters<typeof sendUstaadWeeklyDigests>[1]>, on: Tx = t()) =>
  sendUstaadWeeklyDigests(on, { visitsKnownFrom: ist('2026-12-01T00:00:00'), ...opts });

async function setting(key: string, value: unknown) {
  await db
    .insert(s.settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: [s.settings.cityId, s.settings.key], set: { value } });
}

async function question(m: M, at: Date, over: Partial<typeof s.ustaadQuestions.$inferInsert> = {}) {
  n += 1;
  const [q] = await db
    .insert(s.ustaadQuestions)
    .values({
      code: `UQ-RPR-2026-${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.charAt(Math.floor(n / 26))}${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.charAt(n % 26)}AAAA`,
      askerId: m.memberId,
      cityId: f.raipur,
      title: 'Pickup low',
      workCode: 'engine',
      createdAt: at,
      ...over,
    })
    .returning();
  if (!q) throw new Error('question');
  return q.id;
}
const answer = (m: M, questionId: string, at: Date, status = 'visible') =>
  db
    .insert(s.ustaadAnswers)
    .values({ questionId, authorId: m.memberId, body: 'Clean it', status, createdAt: at });
async function post(m: M, at: Date, status = 'visible') {
  const [p] = await db
    .insert(s.ustaadPosts)
    .values({
      authorId: m.memberId,
      cityId: f.raipur,
      kind: 'text',
      body: 'Brush badla',
      status,
      createdAt: at,
    })
    .returning();
  if (!p) throw new Error('post');
  return p.id;
}
async function comment(m: M, postId: string, at: Date, parentId: string | null = null, status = 'visible') {
  const [c] = await db
    .insert(s.ustaadComments)
    .values({ postId, authorId: m.memberId, body: 'Badhiya', parentId, status, createdAt: at })
    .returning();
  if (!c) throw new Error('comment');
  return c.id;
}
const react = (m: M, postId: string, at: Date, kind = 'like') =>
  db.insert(s.ustaadReactions).values({ postId, memberId: m.memberId, kind, createdAt: at });

const bells = (m: M) =>
  db
    .select({
      title: s.notifications.title,
      body: s.notifications.body,
      link: s.notifications.link,
      dedupe: s.notifications.dedupeKey,
    })
    .from(s.notifications)
    .where(and(eq(s.notifications.userId, m.userId), eq(s.notifications.kind, 'ustaad.weekly_digest')));

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  f = await seedServiceFixture(db);
  await db.insert(s.ustaadReachCities).values({ cityId: f.raipur });
});
beforeEach(async () => {
  // Each test starts with an empty network and the switch on.
  await db.execute(sql`truncate ustaad_questions, ustaad_posts, notifications, notification_outbox cascade`);
  await db.update(s.ustaadMembers).set({ status: 'left', leftAt: new Date(), restrictedMode: 'none' });
  await setting('ustaad.access', 'open');
  await setting('ustaad.notify.digest', true);
});
afterAll(async () => {
  await client.close();
});

describe('what the summary says', () => {
  it('answers, replies, likes and new questions in my trade, in one bell in my language', async () => {
    const me = await member(['engine'], 'hi');
    const other = await member(['electrical']);
    const third = await member(['electrical']);
    const mine = await question(me, ist('2026-12-01T10:00:00'), { workCode: 'electrical' });
    await answer(other, mine, WED);
    await answer(third, mine, WED);
    const p = await post(me, ist('2026-12-02T10:00:00'));
    await comment(other, p, WED);
    await react(other, p, WED);
    await react(third, p, WED);
    await react(third, p, WED, 'useful');
    const theirs = await post(other, ist('2026-12-02T10:00:00'));
    const said = await comment(me, theirs, ist('2026-12-03T10:00:00'));
    await comment(third, theirs, WED, said);
    await question(other, WED);

    expect(await send({ now: MONDAY })).toMatchObject({ skipped: null, failed: 0 });
    expect(await bells(me)).toEqual([
      {
        title: 'उस्ताद अड्डे में आपका हफ़्ता',
        body: 'आपके सवालों पर 2 नए जवाब, आपकी पोस्ट और कमेंट पर 2 जवाब, आपकी पोस्ट पर 2 पसंद, आपके काम का 1 नया सवाल।',
        link: '/hi/ustaad',
        dedupe: `ustaad.weekly_digest:${me.memberId}:v2026-W52`,
      },
    ]);
    const recorded = await db.execute(
      sql`select props from events where event = 'ustaad_weekly_digest_sent' and user_id = ${me.userId}::uuid`,
    );
    expect((recorded.rows[0] as { props: unknown }).props).toMatchObject({
      week: '2026-W52',
      answers: 2,
      replies: 2,
      likes: 2,
      questions: 1,
    });
  });

  it('nothing to say = no bell; what was seen in the app is not repeated, likes are told anyway', async () => {
    const quiet = await member(['electrical']);
    const active = await member(['engine']);
    const other = await member(['electrical']);
    const mine = await question(active, ist('2026-12-01T10:00:00'), { workCode: 'electrical' });
    await answer(other, mine, WED);
    await question(other, WED);
    const p = await post(active, ist('2026-12-02T10:00:00'));
    await react(other, p, WED);
    await lastSeen(active, ist('2026-12-25T20:00:00'));
    await send({ now: MONDAY });
    expect(await bells(quiet)).toEqual([]);
    expect((await bells(active)).map((b) => b.body)).toEqual(['1 like on your posts.']);
  });

  it('only the week counts, never my own, held, removed or blocked things', async () => {
    const me = await member(['engine']);
    const other = await member(['electrical']);
    const blocked = await member(['electrical']);
    await db.insert(s.ustaadBlocks).values({ memberId: me.memberId, targetId: blocked.memberId });
    const mine = await question(me, ist('2026-12-01T10:00:00'));
    await answer(other, mine, ist('2026-12-20T23:59:00'));
    await answer(other, mine, ist('2026-12-28T00:00:00'));
    await answer(other, mine, WED, 'held');
    await answer(blocked, mine, WED);
    const p = await post(me, ist('2026-12-02T10:00:00'));
    await react(me, p, WED);
    await react(blocked, p, WED);
    await comment(me, p, WED);
    await comment(other, p, WED, null, 'removed');
    const gone = await post(me, ist('2026-12-02T10:00:00'), 'removed');
    await react(other, gone, WED);
    await question(blocked, WED);
    await question(other, WED, { status: 'removed' });
    await question(other, WED, { workCode: 'electrical' });
    await question(other, WED, { cityId: f.bhilai });
    await send({ now: MONDAY });
    expect(await bells(me)).toEqual([]);
  });
});

describe('when and how often', () => {
  const withNews = async () => {
    const me = await member(['engine']);
    const other = await member(['electrical']);
    await question(other, WED);
    return me;
  };

  it('once per member and week, for any number of runs and two workers at once; the next week is new', async () => {
    const me = await withNews();
    const other = await member(['electrical']);
    await Promise.all([send({ now: MONDAY }), send({ now: MONDAY })]);
    expect(await send({ now: ist('2026-12-29T11:00:00') })).toMatchObject({
      sent: 0,
    });
    expect(await bells(me)).toHaveLength(1);
    await question(other, ist('2026-12-30T12:00:00'));
    await send({ now: ist('2027-01-04T10:00:00') });
    expect((await bells(me)).map((b) => b.dedupe?.slice(-8)).sort()).toEqual(['2026-W52', '2026-W53']);
  });

  it('not at night, not after Tuesday, not when switched off, not while members cannot open the network', async () => {
    const me = await withNews();
    for (const at of ['2026-12-28T08:30:00', '2026-12-28T21:30:00', '2026-12-30T11:00:00'])
      expect(await send({ now: ist(at) }), at).toMatchObject({
        skipped: 'time',
        sent: 0,
      });
    await setting('ustaad.notify.digest', false);
    expect(await send({ now: MONDAY })).toMatchObject({ skipped: 'off', sent: 0 });
    await setting('ustaad.notify.digest', true);
    await setting('ustaad.access', 'staff_preview');
    expect(await send({ now: MONDAY })).toMatchObject({ skipped: 'off', sent: 0 });
    expect(await bells(me)).toEqual([]);
  });

  it('a restricted, banned or departed member gets none; members are read in batches', async () => {
    const people = [await withNews(), await member(['engine']), await member(['engine'])];
    const [limited, gone, fine] = people as [M, M, M];
    await db
      .update(s.ustaadMembers)
      .set({ restrictedMode: 'minor_report' })
      .where(eq(s.ustaadMembers.id, limited.memberId));
    await db
      .update(s.ustaadMembers)
      .set({ status: 'left', leftAt: new Date() })
      .where(eq(s.ustaadMembers.id, gone.memberId));
    expect(await send({ now: MONDAY, batch: 1 })).toMatchObject({ sent: 1 });
    expect(await bells(limited)).toEqual([]);
    expect(await bells(gone)).toEqual([]);
    expect(await bells(fine)).toHaveLength(1);
  });

  it("push follows the member's own switch and a device; the bell is written either way", async () => {
    const pushes = () =>
      db
        .select({ to: s.notificationOutbox.recipientUserId })
        .from(s.notificationOutbox)
        .where(eq(s.notificationOutbox.templateKey, 'ustaad.weekly_digest'));
    const on = await withNews();
    const off = await member(['engine']);
    for (const m of [on, off])
      await db.insert(s.pushDevices).values({ userId: m.userId, fcmToken: `token-digest-${m.userId}` });
    await setNoticePreferences(t(), off.userId, { pushTransactional: false }, 'test');
    await send({ now: MONDAY });
    expect((await pushes()).map((x) => x.to)).toEqual([on.userId]);
    expect(await bells(off)).toHaveLength(1);
  });
});

describe('the first summary, and switching it on', () => {
  it('a visit from before visits were written down is not known: only news from then on counts', async () => {
    const stuck = await member(['engine']);
    const back = await member(['engine']);
    const other = await member(['electrical']);
    for (const m of [stuck, back]) {
      const q = await question(m, ist('2026-12-01T10:00:00'), { workCode: 'electrical' });
      // Before the release: perhaps read long ago, nobody can tell.
      await answer(other, q, WED);
      await answer(stuck === m ? back : stuck, q, ist('2026-12-26T12:00:00'));
    }
    await lastSeen(back, ist('2026-12-27T09:00:00'));
    await sendUstaadWeeklyDigests(t(), { now: MONDAY });
    expect((await bells(stuck)).map((b) => b.body)).toEqual(['1 new answer to your questions.']);
    expect(await bells(back)).toEqual([]);
  });

  it('a like the daily bell has told is not told again; the likes after it are', async () => {
    const me = await member(['engine']);
    const [first, second, third] = [await member(), await member(), await member()];
    const told = await post(me, ist('2026-12-02T10:00:00'));
    const quiet = await post(me, ist('2026-12-02T10:00:00'));
    const like = (m: M, postId: string) =>
      likeUstaadPost(t(), { userId: m.userId, memberId: m.memberId }, postId);
    await setting('ustaad.notify.digest', false);
    await like(first, told);
    const daily = await db
      .select({ id: s.notifications.id })
      .from(s.notifications)
      .where(and(eq(s.notifications.userId, me.userId), eq(s.notifications.kind, 'ustaad.likes_digest')));
    expect(daily).toHaveLength(1);
    await setting('ustaad.notify.digest', true);
    await like(second, told);
    await like(third, quiet);
    // The run that covers today: the Monday after it.
    const ofToday = new Date(Date.now() + 330 * 60_000);
    const days = (8 - ofToday.getUTCDay()) % 7 || 7;
    const monday = Date.UTC(
      ofToday.getUTCFullYear(),
      ofToday.getUTCMonth(),
      ofToday.getUTCDate() + days,
      4,
      30,
    );
    await send({ now: new Date(monday) });
    expect((await bells(me)).map((b) => b.body)).toEqual(['2 likes on your posts.']);
  });
});

describe('a run ends on time', () => {
  /** Every read of a page of members takes 35 seconds of the 60 a run has. */
  const slow = () => {
    let pages = 0;
    const on = new Proxy(db, {
      get(target, key, self) {
        if (key !== 'execute') return Reflect.get(target, key, self) as unknown;
        return async (q: Parameters<typeof db.execute>[0]) => {
          const rows = await target.execute(q);
          pages += 1;
          vi.setSystemTime(Date.now() + 35_000);
          return rows;
        };
      },
    });
    return { on: on as unknown as Tx, pages: () => pages };
  };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('also when nobody on a page has anything to hear', async () => {
    for (let i = 0; i < 4; i += 1) await member(['electrical']);
    const s1 = slow();
    expect(await send({ now: MONDAY, batch: 1 }, s1.on)).toMatchObject({ sent: 0, failed: 0 });
    expect(s1.pages()).toBe(2);
  });

  it('and the next run begins with the members who were not told yet', async () => {
    const people = [await member(['engine']), await member(['engine']), await member(['engine'])];
    await question(await member(['electrical']), WED);
    // There is time for one member a run.
    for (const _ of people)
      expect(await send({ now: MONDAY, batch: 1 }, slow().on)).toMatchObject({ sent: 1 });
    for (const m of people) expect(await bells(m)).toHaveLength(1);
  });
});
