/**
 * Staff tools inside the network and network analytics (founder 2026-12-02; spec 23 § 21-ST, § 21-AN):
 * - acting on an item in place goes through the queue's decision path (an open report is reused, else a `staff`
 *   report is opened), city scoped (404 for another city), never on one's own content, long bans proposed (four-eyes);
 * - item status counts open reports (merged reporters) and never says who reported;
 * - pin and feature: visible posts only, `feed.max_pinned` per city (409 `USTAAD_PIN_LIMIT`), versions, audit rows,
 *   and the 0140 trigger unpins a post the moment it leaves `visible`;
 * - the nightly roll-up writes city rows for members, activity, content, engagement, moderation and funnel, and the
 *   report folds them (counts only; handles only with `withHandles`); the active-day touch writes one row a day.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { istDateString, istStartOfDay } from '@mechdost/shared/time';
import { addDays } from '@mechdost/shared/growth';
import {
  createUstaadPost,
  createUstaadReport,
  ensureUser,
  joinUstaad,
  listUstaadPinnedPosts,
  rollupUstaadAnalyticsDay,
  setUstaadPostFeature,
  setUstaadPostPin,
  staffActOnUstaadItem,
  syncRbacCatalogue,
  touchUstaadMemberActive,
  ustaadAnalyticsReport,
  ustaadItemsStatusForStaff,
  type Tx,
  type UstaadStaff,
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
let otherCityId = '';

async function member(): Promise<M> {
  n += 1;
  const id = String(n).padStart(4, '0');
  const user = await ensureUser(db, {
    firebaseUid: `ustaad-st-${id}`,
    phone: `+9197300${id.padStart(5, '0')}`,
    email: `ustaad-st-${id}@example.com`,
    emailVerified: true,
  });
  const m = await joinUstaad(
    t(),
    { userId: user.id },
    {
      track: 'ustaad',
      specialities: ['two_wheeler'] as never,
      displayName: `Karigar ${id}`,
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
  await db
    .update(s.ustaadMembers)
    .set({ level: 'pakka', verificationState: 'verified', joinedAt: new Date(Date.now() - 120 * 86_400_000) })
    .where(eq(s.ustaadMembers.id, m.id));
  return { userId: user.id, memberId: m.id };
}

async function staffUser(name: string): Promise<string> {
  const u = await ensureUser(db, {
    firebaseUid: `ustaad-st-staff-${name}`,
    phone: `+91973999${String(n++).padStart(4, '0')}`,
    email: `ustaad-st-staff-${name}@example.com`,
    emailVerified: true,
  });
  return u.id;
}

const key = () => `k${randomUUID().replace(/-/g, '').slice(0, 20)}`;
const post = (by: M, body = 'Aaj clutch plate badli') =>
  createUstaadPost(t(), by, { kind: 'text', body, correction: 'none', media: [], tags: [], idemKey: key() });
const version = async (id: string) =>
  (await db.select().from(s.ustaadPosts).where(eq(s.ustaadPosts.id, id)))[0]?.version ?? 0;

let a: M;
let b: M;
let c: M;
let cm: UstaadStaff;
let cm2: UstaadStaff;
let cmB: UstaadStaff;

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  f = await seedServiceFixture(db);
  await db.insert(s.ustaadReachCities).values({ cityId: f.raipur });
  const [state] = await db.select().from(s.states).limit(1);
  const [city] = await db
    .insert(s.cities)
    .values({ stateId: state?.id ?? '', code: 'BLP', slug: 'bilaspur', name: 'Bilaspur', status: 'live' })
    .returning();
  otherCityId = city?.id ?? '';
  a = await member();
  b = await member();
  c = await member();
  cm = { userId: await staffUser('a'), scope: { all: false, cityIds: [f.raipur] } };
  cm2 = { userId: await staffUser('a2'), scope: { all: false, cityIds: [f.raipur] } };
  cmB = { userId: await staffUser('b'), scope: { all: false, cityIds: [otherCityId] } };
});

afterAll(async () => {
  await client.close();
});

describe('moderation in place (staff browsing the network)', () => {
  it('remove on an unreported post opens a staff report, archives the post, audits and tells the author', async () => {
    const p = await post(a);
    const r = await staffActOnUstaadItem(t(), cm, {
      targetType: 'post',
      targetId: p.id,
      action: 'remove',
      reasonCode: 'spam',
      note: 'Selling',
    });
    expect(r.status).toBe('actioned');
    const [row] = await db.select().from(s.ustaadPosts).where(eq(s.ustaadPosts.id, p.id));
    expect(row?.status).toBe('removed');
    const [rep] = await db.select().from(s.ustaadReports).where(eq(s.ustaadReports.targetId, p.id));
    expect(rep).toMatchObject({ source: 'staff', status: 'actioned', reporterId: null });
    const audit = await db.select().from(s.auditLog).where(eq(s.auditLog.actorUserId, cm.userId));
    expect(audit.length).toBeGreaterThan(0);
  });

  it('an open member report is reused (no second report) and the status counts reporters, never who', async () => {
    const p = await post(a, 'Sasta engine oil yahan');
    await createUstaadReport(t(), b, { targetType: 'post', targetId: p.id, reasonCode: 'spam' });
    await createUstaadReport(t(), c, { targetType: 'post', targetId: p.id, reasonCode: 'spam' });
    const [st] = await ustaadItemsStatusForStaff(t(), cm, {
      items: [{ targetType: 'post', targetId: p.id }],
    });
    expect(st).toMatchObject({ openReports: 2, pinned: false });
    expect(st?.reportCode).toMatch(/^UR-/);
    expect(JSON.stringify(st)).not.toContain(b.memberId);
    await staffActOnUstaadItem(t(), cm, {
      targetType: 'post',
      targetId: p.id,
      action: 'keep',
      reasonCode: 'spam',
    });
    const reps = await db.select().from(s.ustaadReports).where(eq(s.ustaadReports.targetId, p.id));
    expect(reps).toHaveLength(1);
    expect(reps[0]?.status).toBe('dismissed');
  });

  it('another city 404s (act and status say nothing); own content is SELF_MODERATION; keep without a report 409', async () => {
    const p = await post(a);
    await expect(
      staffActOnUstaadItem(t(), cmB, {
        targetType: 'post',
        targetId: p.id,
        action: 'remove',
        reasonCode: 'spam',
      }),
    ).rejects.toMatchObject({ status: 404 });
    expect(
      await ustaadItemsStatusForStaff(t(), cmB, { items: [{ targetType: 'post', targetId: p.id }] }),
    ).toEqual([]);
    await expect(
      staffActOnUstaadItem(
        t(),
        { ...cm, userId: a.userId },
        {
          targetType: 'post',
          targetId: p.id,
          action: 'remove',
          reasonCode: 'spam',
        },
      ),
    ).rejects.toMatchObject({ code: 'SELF_MODERATION' });
    await expect(
      staffActOnUstaadItem(t(), cm, {
        targetType: 'post',
        targetId: p.id,
        action: 'keep',
        reasonCode: 'spam',
      }),
    ).rejects.toMatchObject({ code: 'STALE_REPORT' });
  });

  it('a member target takes only warn, restrict or ban (422 for keep or remove)', async () => {
    for (const action of ['keep', 'remove'] as const)
      await expect(
        staffActOnUstaadItem(t(), cm, {
          targetType: 'member',
          targetId: c.memberId,
          action,
          reasonCode: 'spam',
        }),
      ).rejects.toMatchObject({ code: 'USTAAD_MEMBER_ACTION' });
  });

  it('a long ban from the network is only proposed (four-eyes), like the queue', async () => {
    const p = await post(b, 'Galat baat');
    const r = await staffActOnUstaadItem(t(), cm, {
      targetType: 'post',
      targetId: p.id,
      action: 'ban',
      days: 30,
      reasonCode: 'abuse',
    });
    expect(r.pendingBan).toBeDefined();
    const [m] = await db.select().from(s.ustaadMembers).where(eq(s.ustaadMembers.id, b.memberId));
    expect(m?.status).not.toBe('banned');
  });
});

describe('pin and feature (founder 2026-12-02)', () => {
  it('pins up to feed.max_pinned per city, then 409; unpin frees a slot; every change audited', async () => {
    const posts = [
      await post(c, 'Pin 1'),
      await post(c, 'Pin 2'),
      await post(c, 'Pin 3'),
      await post(c, 'Pin 4'),
    ];
    for (const p of posts.slice(0, 3)) {
      const r = await setUstaadPostPin(t(), cm, p.id, {
        on: true,
        reasonCode: 'community_update',
        version: await version(p.id),
      });
      expect(r.pinned).toBe(true);
    }
    const fourth = posts[3];
    if (!fourth) throw new Error('post');
    await expect(
      setUstaadPostPin(t(), cm, fourth.id, {
        on: true,
        reasonCode: 'event',
        version: await version(fourth.id),
      }),
    ).rejects.toMatchObject({ code: 'USTAAD_PIN_LIMIT' });
    const first = posts[0];
    if (!first) throw new Error('post');
    await setUstaadPostPin(t(), cm, first.id, {
      on: false,
      reasonCode: 'other',
      version: await version(first.id),
    });
    expect(
      (
        await setUstaadPostPin(t(), cm, fourth.id, {
          on: true,
          reasonCode: 'event',
          version: await version(fourth.id),
        })
      ).pinned,
    ).toBe(true);
    const audit = await db
      .select()
      .from(s.auditLog)
      .where(and(eq(s.auditLog.entityId, fourth.id), eq(s.auditLog.action, 'ustaad.post_pinned')));
    expect(audit[0]?.reason).toBe('event');
    const listed = await listUstaadPinnedPosts(t(), cm);
    expect(listed.maxPinned).toBe(3);
    expect(listed.items.filter((i) => i.pinned)).toHaveLength(3);
    // Another city's manager sees none of them and cannot pin them.
    expect((await listUstaadPinnedPosts(t(), cmB)).items).toEqual([]);
    await expect(
      setUstaadPostPin(t(), cmB, fourth.id, {
        on: false,
        reasonCode: 'other',
        version: await version(fourth.id),
      }),
    ).rejects.toMatchObject({ status: 404 });
    // Clean up the pins for the next tests.
    for (const p of posts.slice(1))
      await setUstaadPostPin(t(), cm, p.id, { on: false, reasonCode: 'other', version: await version(p.id) });
  });

  it('a stale version 409s; a removed post is unpinned and unfeatured by the trigger and cannot be re-pinned', async () => {
    const p = await post(a, 'Brake tip');
    await expect(
      setUstaadPostPin(t(), cm, p.id, { on: true, reasonCode: 'great_answer', version: 99 }),
    ).rejects.toMatchObject({ code: 'STALE_POST' });
    await setUstaadPostPin(t(), cm, p.id, {
      on: true,
      reasonCode: 'great_answer',
      version: await version(p.id),
    });
    const ft = await setUstaadPostFeature(t(), cm, p.id, {
      on: true,
      reasonCode: 'great_answer',
      version: await version(p.id),
    });
    expect(ft.featuredUntil).not.toBeNull();
    await staffActOnUstaadItem(t(), cm2, {
      targetType: 'post',
      targetId: p.id,
      action: 'remove',
      reasonCode: 'spam',
    });
    const [row] = await db.select().from(s.ustaadPosts).where(eq(s.ustaadPosts.id, p.id));
    expect(row).toMatchObject({ status: 'removed', pinnedAt: null, featuredUntil: null });
    await expect(
      setUstaadPostPin(t(), cm, p.id, { on: true, reasonCode: 'event', version: await version(p.id) }),
    ).rejects.toMatchObject({ code: 'USTAAD_PIN_NOT_VISIBLE' });
  });
});

describe('network analytics roll-up and report', () => {
  it('the active-day touch writes one row a day; the roll-up writes city rows; the report folds them', async () => {
    // Both sides come from one fixed instant: noon IST of the current IST day. Reading `new Date()` for the touches
    // let the +120 s touch cross IST midnight (18:30 UTC) and write the next day's row (CI flake, 2026-12-10).
    const today = istDateString(new Date());
    const now = new Date(istStartOfDay(today).getTime() + 12 * 3_600_000);
    // joining stamps last_active_at with the real clock; clear it so the touch is not rate-limited away.
    await db.update(s.ustaadMembers).set({ lastActiveAt: null }).where(eq(s.ustaadMembers.id, a.memberId));
    await touchUstaadMemberActive(t(), a.userId, now);
    await touchUstaadMemberActive(t(), a.userId, new Date(now.getTime() + 120_000));
    const days = await db
      .select()
      .from(s.ustaadMemberActiveDays)
      .where(eq(s.ustaadMemberActiveDays.memberId, a.memberId));
    expect(days).toHaveLength(1);
    expect(days[0]?.day).toBe(today);

    const written = await rollupUstaadAnalyticsDay(t(), today);
    expect(written).toBeGreaterThan(0);
    // Idempotent: a second run writes the same rows.
    expect(await rollupUstaadAnalyticsDay(t(), today)).toBe(written);
    const rows = await db
      .select()
      .from(s.ustaadAnalyticsDaily)
      .where(and(eq(s.ustaadAnalyticsDaily.day, today), eq(s.ustaadAnalyticsDaily.cityId, f.raipur)));
    const v = (metric: string, dim = 'all') =>
      rows.filter((r) => r.metric === metric && r.dim === dim).reduce((x, r) => x + r.value, 0);
    expect(v('members_total')).toBe(3);
    expect(v('active_members')).toBe(1);
    expect(v('posts')).toBeGreaterThan(5);
    expect(v('posts_text')).toBe(v('posts'));
    expect(v('reports_opened')).toBeGreaterThan(0);
    expect(v('removals')).toBeGreaterThan(0);
    expect(v('members_total', 'level')).toBe(3);

    const report = await ustaadAnalyticsReport(
      t(),
      { cityIds: [f.raipur], identityCityIds: [] },
      { from: addDays(today, -6), to: today, cityCodes: ['RPR'] },
      now,
    );
    expect(report.membersTotal).toBe(3);
    expect(report.activeToday).toBe(1);
    expect(report.totals.posts).toBe(v('posts'));
    expect(report.series).toHaveLength(7);
    expect(report.reportReasons.find((r) => r.key === 'spam')?.value).toBeGreaterThan(0);
    // Counts only without ustaad:read: no handles.
    expect(report.topContributors.every((x) => x.handle === null && x.memberId === null)).toBe(true);
    // No member id or handle anywhere in a counts-only report.
    const blob = JSON.stringify(report);
    for (const m of [a, b, c]) expect(blob).not.toContain(m.memberId);
    expect(blob).not.toMatch(/karigar/i);
    // Analytics for Raipur + Bilaspur but read rights in Bilaspur only: Raipur contributors stay anonymous.
    await db.insert(s.ustaadIzzatLedger).values({
      memberId: a.memberId,
      delta: 5,
      reasonCode: 'answer_posted',
      sourceType: 'test',
      idemKey: key(),
    });
    await rollupUstaadAnalyticsDay(t(), today);
    const mixed = await ustaadAnalyticsReport(
      t(),
      { cityIds: [f.raipur, otherCityId], identityCityIds: [otherCityId] },
      { from: today, to: today, cityCodes: ['BLP', 'RPR'] },
      now,
    );
    expect(mixed.topContributors.length).toBeGreaterThan(0);
    expect(mixed.topContributors.every((x) => x.memberId === null && x.handle === null)).toBe(true);
    const readRaipur = await ustaadAnalyticsReport(
      t(),
      { cityIds: [f.raipur], identityCityIds: [f.raipur] },
      { from: today, to: today, cityCodes: ['RPR'] },
      now,
    );
    expect(readRaipur.topContributors.find((x) => x.memberId === a.memberId)?.handle).toBeTruthy();
    // Another city's scope sees nothing of Raipur.
    const other = await ustaadAnalyticsReport(
      t(),
      { cityIds: [otherCityId], identityCityIds: null },
      { from: today, to: today, cityCodes: ['BLP'] },
      now,
    );
    expect(other.membersTotal).toBe(0);
    expect(other.totals.posts ?? 0).toBe(0);
  });

  it('medians are weighted per city, never summed across cities (advisor review 2026-12-02)', async () => {
    const day = '2026-01-15';
    const row = (cityId: string, metric: string, value: number) => ({ day, cityId, metric, value });
    await db
      .insert(s.ustaadAnalyticsDaily)
      .values([
        row(f.raipur, 'first_answer_median_min', 20),
        row(f.raipur, 'questions_answered', 1),
        row(otherCityId, 'first_answer_median_min', 60),
        row(otherCityId, 'questions_answered', 3),
      ]);
    const r = await ustaadAnalyticsReport(
      t(),
      { cityIds: null, identityCityIds: null },
      { from: day, to: day, cityCodes: [] },
    );
    // (20 × 1 + 60 × 3) / 4 = 50: between the two cities, not their sum (80).
    expect(r.firstAnswerMedianMin).toBe(50);
  });
});
