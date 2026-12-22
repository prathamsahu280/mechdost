/**
 * Founder ruling 2026-11-30: a "Kaam ka" (useful) mark on someone else's post earns its author Izzat
 * (`post_useful_received`, setting `ustaad.izzat.post_useful_received`, default +1). Protections, as for answer votes and
 * more (anti-farming): never for your own post; one grant per member and post ever (unmark + mark again earns
 * nothing new); the author must be a counting Ustaad (not apprentice/pending, not banned or left); sponsored or
 * MechDost-authored posts earn nothing; per giver per IST day caps across all authors and towards one author; unmark
 * reverses; the post leaving "visible" (author hides it, staff remove or hold it) reverses every grant. Append-only
 * ledger: reversals are their own rows.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import {
  createUstaadPost,
  deleteUstaadPost,
  ensureUser,
  joinUstaad,
  markUstaadPostUseful,
  reverseUstaadPostUsefulIzzat,
  syncRbacCatalogue,
  unmarkUstaadPostUseful,
  type Tx,
} from '../src/repo';
import { loadUstaadTarget, moveUstaadTarget } from '../src/repo/ustaad/targets';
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

async function member(over: Partial<typeof s.ustaadMembers.$inferInsert> = {}): Promise<M> {
  n += 1;
  const id = String(n).padStart(4, '0');
  const user = await ensureUser(db, {
    firebaseUid: `ustaad-izu-${id}`,
    phone: `+9196100${id.padStart(5, '0')}`,
    email: `ustaad-izu-${id}@example.com`,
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
    body: 'Relay badla, earthing saaf ki',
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
    .select({ delta: s.ustaadIzzatLedger.delta, reason: s.ustaadIzzatLedger.reasonCode })
    .from(s.ustaadIzzatLedger)
    .where(eq(s.ustaadIzzatLedger.memberId, m.memberId));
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

beforeEach(async () => {
  await db.delete(s.settings).where(sql`${s.settings.key} like 'ustaad.%'`);
  await setSetting('ustaad.posts.per_day', 100);
  // The first-post reward (first-post-izzat test) would add to every author's total here.
  await setSetting('ustaad.izzat.first_post', 0);
});

describe('Kaam ka on a post earns its author Izzat (founder 2026-11-30)', () => {
  it('another member marking it gives the author +1 once; the response says so; a replay gives nothing', async () => {
    const author = await member();
    const giver = await member();
    const p = await post(author);
    const r1 = await markUstaadPostUseful(t(), giver, p.id);
    expect(r1).toEqual({ useful: true, usefulCount: 1, izzat: 1 });
    expect(await izzatOf(author)).toBe(1);
    const r2 = await markUstaadPostUseful(t(), giver, p.id);
    expect(r2.izzat).toBe(0);
    expect(await izzatOf(author)).toBe(1);
    expect((await ledgerOf(author)).filter((r) => r.reason === 'post_useful_received')).toHaveLength(1);
  });

  it('the admin value is used, and 0 switches it off', async () => {
    const author = await member();
    const giver = await member();
    await setSetting('ustaad.izzat.post_useful_received', 3);
    expect((await markUstaadPostUseful(t(), giver, (await post(author)).id)).izzat).toBe(3);
    await setSetting('ustaad.izzat.post_useful_received', 0);
    expect((await markUstaadPostUseful(t(), giver, (await post(author)).id)).izzat).toBe(0);
    expect(await izzatOf(author)).toBe(3);
  });

  it('your own post earns you nothing', async () => {
    const author = await member();
    const p = await post(author);
    expect((await markUstaadPostUseful(t(), author, p.id)).izzat).toBe(0);
    expect(await izzatOf(author)).toBe(0);
  });

  it('turning it off reverses the point (a reversal row, never an edit); turning it on again earns nothing new', async () => {
    const author = await member();
    const giver = await member();
    const p = await post(author);
    await markUstaadPostUseful(t(), giver, p.id);
    const off = await unmarkUstaadPostUseful(t(), giver, p.id);
    expect(off).toEqual({ useful: false, usefulCount: 0, izzat: 0 });
    expect(await izzatOf(author)).toBe(0);
    expect((await ledgerOf(author)).map((r) => r.delta).sort()).toEqual([-1, 1]);
    expect((await markUstaadPostUseful(t(), giver, p.id)).izzat).toBe(0);
    await unmarkUstaadPostUseful(t(), giver, p.id);
    expect(await izzatOf(author)).toBe(0);
    expect(await ledgerOf(author)).toHaveLength(2);
  });

  it('a pending or apprentice author, or a banned one, earns nothing', async () => {
    const giver = await member();
    for (const over of [{ level: 'ustaad_pending' }, { track: 'apprentice', level: 'apprentice' }]) {
      const author = await member(over);
      expect((await markUstaadPostUseful(t(), giver, (await post(author)).id)).izzat).toBe(0);
    }
    const banned = await member();
    const bp = await post(banned);
    await db.update(s.ustaadMembers).set({ status: 'banned' }).where(eq(s.ustaadMembers.id, banned.memberId));
    await markUstaadPostUseful(t(), giver, bp.id).catch(() => undefined);
    expect(await izzatOf(banned)).toBe(0);
  });

  it('caps: one giver earns one author at most N a day, and all authors together at most M a day', async () => {
    await setSetting('ustaad.izzat.post_useful_pair_daily', 2);
    await setSetting('ustaad.izzat.post_useful_giver_daily', 3);
    const giver = await member();
    const a = await member();
    const b = await member();
    const got: number[] = [];
    for (let i = 0; i < 3; i += 1)
      got.push((await markUstaadPostUseful(t(), giver, (await post(a)).id)).izzat);
    expect(got).toEqual([1, 1, 0]);
    expect(await izzatOf(a)).toBe(2);
    const toB: number[] = [];
    for (let i = 0; i < 2; i += 1)
      toB.push((await markUstaadPostUseful(t(), giver, (await post(b)).id)).izzat);
    expect(toB).toEqual([1, 0]);
    expect(await izzatOf(b)).toBe(1);
    // The mark itself still counts (Kaam ka is a quality signal); only the Izzat is capped.
    const other = await member();
    const p = await post(other);
    expect(await markUstaadPostUseful(t(), giver, p.id)).toMatchObject({
      useful: true,
      usefulCount: 1,
      izzat: 0,
    });
  });

  it('with no settings saved, the default caps apply (2 a day from one giver to one author)', async () => {
    const giver = await member();
    const a = await member();
    const got: number[] = [];
    for (let i = 0; i < 3; i += 1)
      got.push((await markUstaadPostUseful(t(), giver, (await post(a)).id)).izzat);
    expect(got).toEqual([1, 1, 0]);
  });

  it('the author hiding the post reverses every point it earned', async () => {
    const author = await member();
    const g1 = await member();
    const g2 = await member();
    const p = await post(author);
    await markUstaadPostUseful(t(), g1, p.id);
    await markUstaadPostUseful(t(), g2, p.id);
    expect(await izzatOf(author)).toBe(2);
    await deleteUstaadPost(t(), author, p.id);
    expect(await izzatOf(author)).toBe(0);
    // A replay of the reversal writes nothing.
    await reverseUstaadPostUsefulIzzat(t(), { userId: null }, p.id);
    expect(await izzatOf(author)).toBe(0);
    expect(await ledgerOf(author)).toHaveLength(4);
  });

  it('staff removing the post (moderation status move) reverses its points', async () => {
    const author = await member();
    const giver = await member();
    const p = await post(author);
    await markUstaadPostUseful(t(), giver, p.id);
    expect(await izzatOf(author)).toBe(1);
    const target = await loadUstaadTarget(t(), 'post', p.id);
    if (!target) throw new Error('no target');
    await moveUstaadTarget(t(), target, 'removed');
    expect(await izzatOf(author)).toBe(0);
    const rows = await db
      .select({ reason: s.ustaadIzzatLedger.reasonCode, source: s.ustaadIzzatLedger.sourceId })
      .from(s.ustaadIzzatLedger)
      .where(
        and(
          eq(s.ustaadIzzatLedger.memberId, author.memberId),
          eq(s.ustaadIzzatLedger.reasonCode, 'reversal'),
        ),
      );
    expect(rows).toEqual([{ reason: 'reversal', source: p.id }]);
  });
});
