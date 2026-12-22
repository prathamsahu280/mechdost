/**
 * Founder 2026-12-08 (decisions "Hunar Points, Ustaad Adda …"): the empty feed promises "post first and earn N Hunar
 * Points", so the promise is a real ledger rule. `first_post` (code name Izzat ledger): a member's first visible UGC
 * post ever earns `ustaad.izzat.first_post` points (default 50), once per member (idem key `first_post:<member>`).
 * Stories and sponsored/staff content earn nothing; a post held by the screen earns when staff release it; staff
 * removing that post reverses the points (a reversal row, never an edit) and the reward is not given again.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import {
  createUstaadPost,
  deleteUstaadPost,
  ensureUser,
  joinUstaad,
  syncRbacCatalogue,
  ustaadComposeLimits,
  type Tx,
} from '../src/repo';
import { loadUstaadTarget, moveUstaadTarget } from '../src/repo/ustaad/targets';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { seedServiceFixture } from './service-fixture';

const screen = vi.hoisted(() => ({ result: 'ok' }));
vi.mock('../src/repo/ustaad/moderation', () => ({
  screenUstaadContent: () => Promise.resolve(screen.result),
  screenUstaadVerdict: () => Promise.resolve(screen.result).then((outcome) => ({ outcome, signals: [] })),
  openUstaadAutoHoldReport: () => Promise.resolve(null),
}));

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let raipur = '';

interface M {
  userId: string;
  memberId: string;
}
let n = 0;
const OLD = new Date(Date.now() - 60 * 86_400_000);

async function member(over: Partial<typeof s.ustaadMembers.$inferInsert> = {}): Promise<M> {
  n += 1;
  const id = String(n).padStart(4, '0');
  const user = await ensureUser(db, {
    firebaseUid: `ustaad-fp-${id}`,
    phone: `+9196200${id.padStart(5, '0')}`,
    email: `ustaad-fp-${id}@example.com`,
    emailVerified: true,
  });
  const m = await joinUstaad(
    t(),
    { userId: user.id },
    {
      track: 'ustaad',
      specialities: ['two_wheeler'] as never,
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
  await db
    .update(s.ustaadMembers)
    .set({ joinedAt: OLD, level: 'naya', ...over })
    .where(eq(s.ustaadMembers.id, m.id));
  return { userId: user.id, memberId: m.id };
}

async function setSetting(key: string, value: unknown) {
  await db
    .insert(s.settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: [s.settings.cityId, s.settings.key], set: { value } });
}

const post = (m: M) =>
  createUstaadPost(t(), m, {
    kind: 'text',
    body: 'Clutch plate badli, ab smooth hai',
    correction: 'none',
    media: [],
    tags: [],
    idemKey: `k${randomUUID().replace(/-/g, '').slice(0, 20)}`,
  });

async function izzatOf(m: M): Promise<number> {
  const [c] = await db
    .select({ izzat: s.ustaadMemberCounters.izzat })
    .from(s.ustaadMemberCounters)
    .where(eq(s.ustaadMemberCounters.memberId, m.memberId));
  return c?.izzat ?? 0;
}
async function ledgerOf(m: M) {
  return db
    .select({
      delta: s.ustaadIzzatLedger.delta,
      reason: s.ustaadIzzatLedger.reasonCode,
      idem: s.ustaadIzzatLedger.idemKey,
      source: s.ustaadIzzatLedger.sourceId,
    })
    .from(s.ustaadIzzatLedger)
    .where(eq(s.ustaadIzzatLedger.memberId, m.memberId));
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  const f = await seedServiceFixture(db);
  raipur = f.raipur;
  await db.insert(s.ustaadReachCities).values({ cityId: f.raipur });
});

afterAll(async () => {
  await client.close();
});

beforeEach(async () => {
  screen.result = 'ok';
  await db.delete(s.settings).where(sql`${s.settings.key} like 'ustaad.%'`);
  await setSetting('ustaad.posts.per_day', 100);
});

describe('first post earns Hunar Points (founder 2026-12-08)', () => {
  it('the first visible post earns the default 50 once; later posts earn nothing', async () => {
    const m = await member();
    const p1 = await post(m);
    expect(p1.status).toBe('visible');
    expect(await izzatOf(m)).toBe(50);
    await post(m);
    expect(await izzatOf(m)).toBe(50);
    const rows = await ledgerOf(m);
    expect(rows).toEqual([
      { delta: 50, reason: 'first_post', idem: `first_post:${m.memberId}`, source: p1.id },
    ]);
  });

  it('uses the admin value, and 0 switches the reward off', async () => {
    const a = await member();
    await setSetting('ustaad.izzat.first_post', 20);
    await post(a);
    expect(await izzatOf(a)).toBe(20);
    const b = await member();
    await setSetting('ustaad.izzat.first_post', 0);
    await post(b);
    expect(await izzatOf(b)).toBe(0);
    expect(await ledgerOf(b)).toEqual([]);
  });

  it('any member level earns it (Chhotu included), the promise is for everyone who posts', async () => {
    const m = await member({ track: 'apprentice', level: 'apprentice' });
    await post(m);
    expect(await izzatOf(m)).toBe(50);
  });

  it('a member who already had a visible post before the rule earns nothing for the next one', async () => {
    const m = await member();
    await setSetting('ustaad.izzat.first_post', 0);
    await post(m);
    await setSetting('ustaad.izzat.first_post', 50);
    await post(m);
    expect(await izzatOf(m)).toBe(0);
  });

  it('a post held by the screen earns nothing until staff release it, then earns once', async () => {
    const m = await member();
    screen.result = 'hold';
    const p = await post(m);
    expect(p.status).toBe('held');
    expect(await izzatOf(m)).toBe(0);
    const target = await loadUstaadTarget(t(), 'post', p.id);
    if (!target) throw new Error('no target');
    await moveUstaadTarget(t(), target, 'visible');
    expect(await izzatOf(m)).toBe(50);
  });

  it('staff removing that post reverses the points, and the reward is never given again', async () => {
    const m = await member();
    const p = await post(m);
    expect(await izzatOf(m)).toBe(50);
    const target = await loadUstaadTarget(t(), 'post', p.id);
    if (!target) throw new Error('no target');
    await moveUstaadTarget(t(), target, 'removed');
    expect(await izzatOf(m)).toBe(0);
    const rows = await ledgerOf(m);
    expect(rows.map((r) => [r.reason, r.delta]).sort()).toEqual([
      ['first_post', 50],
      ['reversal', -50],
    ]);
    await post(m);
    expect(await izzatOf(m)).toBe(0);
  });

  it('the author hiding their own first post keeps the points (only staff removal reverses)', async () => {
    const m = await member();
    const p = await post(m);
    await deleteUstaadPost(t(), m, p.id);
    expect(await izzatOf(m)).toBe(50);
  });

  it('staff removing a later post does not touch the first-post points', async () => {
    const m = await member();
    await post(m);
    const p2 = await post(m);
    const target = await loadUstaadTarget(t(), 'post', p2.id);
    if (!target) throw new Error('no target');
    await moveUstaadTarget(t(), target, 'removed');
    expect(await izzatOf(m)).toBe(50);
  });

  it('the composer limits tell the empty feed how much a first post earns, and 0 once it is earned', async () => {
    const m = await member();
    expect((await ustaadComposeLimits(t(), m)).firstPostReward).toBe(50);
    await setSetting('ustaad.izzat.first_post', 30);
    expect((await ustaadComposeLimits(t(), m)).firstPostReward).toBe(30);
    await post(m);
    expect((await ustaadComposeLimits(t(), m)).firstPostReward).toBe(0);
    const off = await member();
    await setSetting('ustaad.izzat.first_post', 0);
    expect((await ustaadComposeLimits(t(), off)).firstPostReward).toBe(0);
  });

  it('a story is not a first post', async () => {
    const m = await member();
    await db.insert(s.ustaadPosts).values({
      authorId: m.memberId,
      cityId: raipur,
      kind: 'story',
      contentType: 'ugc',
      body: 'bench',
      status: 'visible',
      expiresAt: new Date(Date.now() + 86_400_000),
      idemKey: 'story-fp-1',
    });
    await post(m);
    expect(await izzatOf(m)).toBe(50);
  });
});
