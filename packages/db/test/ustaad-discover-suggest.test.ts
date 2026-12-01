/**
 * Discover autocomplete (spec 23 § 9.4, founder 2026-12-01 "the discover section search for mechanics should have
 * autocomplete too"): prefix before contains before sound-alike before typo, Hindi and Latin spellings, blocks both
 * ways, opted-out members found by name only, never non-members, at most 6, tags and work words as extra groups.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import {
  blockUstaadMember,
  ensureUser,
  joinUstaad,
  suggestUstaadDiscover,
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

async function member(name: string, opts: { nameHi?: string; area?: string; helpful?: number } = {}) {
  n += 1;
  const id = String(n).padStart(4, '0');
  const user = await ensureUser(db, {
    firebaseUid: `ustaad-suggest-${id}`,
    phone: `+9195600${id.padStart(5, '0')}`,
    email: `ustaad-suggest-${id}@example.com`,
    emailVerified: true,
  });
  const m = await joinUstaad(
    t(),
    { userId: user.id },
    {
      track: 'ustaad',
      specialities: ['two_wheeler', 'battery'] as never,
      displayName: name,
      showGarage: false,
      pincode: '492001',
      areaLabel: opts.area ?? 'Pandri',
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
    .set({ displayNameHi: opts.nameHi ?? null })
    .where(eq(s.ustaadMembers.id, m.id));
  if (opts.helpful)
    await db
      .update(s.ustaadMemberCounters)
      .set({ helpfulAnswers: opts.helpful })
      .where(eq(s.ustaadMemberCounters.memberId, m.id));
  return { userId: user.id, memberId: m.id } satisfies M;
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

const names = async (viewer: M, q: string) =>
  (await suggestUstaadDiscover(t(), viewer, { q })).members.map((m) => m.displayName);

describe('Discover suggestions', () => {
  let viewer: M;
  let blockedByMe: M;
  let blocksMe: M;

  beforeAll(async () => {
    viewer = await member('Viewer Kumar');
    await member('Rakesh Yadav', { helpful: 5 });
    await member('Abrakesh Sahu', { helpful: 50 });
    await member('Suresh Sahu');
    await member('Ramesh Verma', { nameHi: 'रमेश वर्मा', area: 'Shankar Nagar' });
    const hidden = await member('Quiet Mistri');
    await db.update(s.ustaadMembers).set({ suggestMe: false }).where(eq(s.ustaadMembers.id, hidden.memberId));
    blockedByMe = await member('Rakesh Blocked');
    blocksMe = await member('Rakesh Blocker');
    await blockUstaadMember(t(), viewer, blockedByMe.memberId);
    await blockUstaadMember(t(), blocksMe, viewer.memberId);
  });

  it('ranks a name that starts with the typing before one that only contains it, whatever the score', async () => {
    const r = await names(viewer, 'rak');
    expect(r.indexOf('Rakesh Yadav')).toBe(0);
    expect(r).toContain('Abrakesh Sahu');
    expect(r.indexOf('Rakesh Yadav')).toBeLessThan(r.indexOf('Abrakesh Sahu'));
  });

  it('matches the second word of a name', async () => {
    expect(await names(viewer, 'yad')).toContain('Rakesh Yadav');
  });

  it('finds Hindi names from a Latin spelling and the other way round, and is tolerant of a typo', async () => {
    expect(await names(viewer, 'ramesh')).toContain('Ramesh Verma');
    expect(await names(viewer, 'रमेश')).toContain('Ramesh Verma');
    expect(await names(viewer, 'सुरेश')).toContain('Suresh Sahu');
    expect(await names(viewer, 'suresh sahoo')).toContain('Suresh Sahu');
    expect(await names(viewer, 'rakehs')).toContain('Rakesh Yadav');
  });

  it('never suggests the caller, a member they blocked or one who blocked them', async () => {
    const r = await names(viewer, 'rak');
    expect(r).not.toContain('Rakesh Blocked');
    expect(r).not.toContain('Rakesh Blocker');
    expect(await names(viewer, 'viewer')).not.toContain('Viewer Kumar');
  });

  it('finds an opted-out member by name only, never by area or work word', async () => {
    expect(await names(viewer, 'quiet')).toContain('Quiet Mistri');
    expect(await names(viewer, 'pandri')).not.toContain('Quiet Mistri');
  });

  it('never suggests restricted, banned or left members', async () => {
    const gone = await member('Rakesh Gone');
    await db.update(s.ustaadMembers).set({ status: 'banned' }).where(eq(s.ustaadMembers.id, gone.memberId));
    expect(await names(viewer, 'rakesh')).not.toContain('Rakesh Gone');
  });

  it('returns at most six, with area and top speciality and no phone or distance', async () => {
    for (let i = 0; i < 8; i += 1) await member(`Mohan ${String(i)}`);
    const r = await suggestUstaadDiscover(t(), viewer, { q: 'mohan' });
    expect(r.members).toHaveLength(6);
    expect(r.members[0]?.areaLabel).toBe('Pandri');
    expect(r.members[0]?.topSpeciality).not.toBeNull();
    expect(JSON.stringify(r)).not.toMatch(/phone|distance|lat|lng/i);
  });

  it('adds matching work words and tags as extra groups', async () => {
    await db
      .insert(s.ustaadTags)
      .values({ slug: 'batterycare', nameEn: 'Battery care', nameHi: 'बैटरी देखभाल', group: 'repair' });
    const r = await suggestUstaadDiscover(t(), viewer, { q: 'batt' });
    expect(r.works).toContain('battery');
    expect(r.tags.map((x) => x.slug)).toContain('batterycare');
  });

  it('treats the typing as text, never as a pattern', async () => {
    expect((await suggestUstaadDiscover(t(), viewer, { q: '%' })).members).toHaveLength(0);
    expect(
      (await suggestUstaadDiscover(t(), viewer, { q: "x'; drop table ustaad_members;--" })).members,
    ).toHaveLength(0);
    const res = await db.execute(sql`select count(*)::int as c from ustaad_members`);
    expect((res.rows[0] as { c: number }).c).toBeGreaterThan(5);
  });

  it('stops listing members once the daily allowance is used, keeps work words and tags, never errors', async () => {
    await db.delete(s.settings).where(sql`${s.settings.key} = 'ustaad.discover.suggest_profiles_per_day'`);
    await db
      .insert(s.settings)
      .values({ key: 'ustaad.discover.suggest_profiles_per_day', cityId: null, value: 50 });
    try {
      const greedy = await member('Greedy Lister');
      let last = await suggestUstaadDiscover(t(), greedy, { q: 'mohan' });
      expect(last.capped).toBe(false);
      for (let i = 0; i < 12 && !last.capped; i += 1)
        last = await suggestUstaadDiscover(t(), greedy, { q: 'mohan' });
      expect(last.capped).toBe(true);
      expect(last.members).toEqual([]);
      const words = await suggestUstaadDiscover(t(), greedy, { q: 'batt' });
      expect(words.capped).toBe(false);
      expect(words.works).toContain('battery');
      // Another member has their own allowance.
      expect((await suggestUstaadDiscover(t(), viewer, { q: 'mohan' })).capped).toBe(false);
    } finally {
      await db.delete(s.settings).where(sql`${s.settings.key} = 'ustaad.discover.suggest_profiles_per_day'`);
    }
  });

  it('answers 404 for a caller who is not a member', async () => {
    const user = await ensureUser(db, {
      firebaseUid: 'ustaad-suggest-out',
      phone: '+919560099999',
      email: 'ustaad-suggest-out@example.com',
      emailVerified: true,
    });
    await expect(
      suggestUstaadDiscover(t(), { userId: user.id, memberId: crypto.randomUUID() }, { q: 'rak' }),
    ).rejects.toMatchObject({ status: 404 });
  });
});
