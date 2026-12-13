/**
 * Area names for PIN codes (spec 15 "Area names", founder 2026-12-13: "customers should be able to search by area name").
 * The seed file (every PIN exists in our table, no duplicates, Hindi is Devanagari), the add-only load, and the search
 * ranking: exact, then prefix, then fuzzy; typos ("mova"), several PINs for one area (Mowa), Hindi input.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { searchLocalities, type Tx } from '../src/repo';
import { localityFileProblems, upsertLocalities, type LocalityFile } from '../src/pincode-localities-seed';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

const read = (rel: string): unknown =>
  JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8'));
const file = read('../seed/pincode-localities.json') as LocalityFile;
const cg = read('../seed/cg-pincodes.json') as { pincodes: { pincode: string; lat: number; lng: number }[] };
const known = new Set(cg.pincodes.map((p) => p.pincode));

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
const find = async (q: string, locale: 'en' | 'hi' = 'en') => searchLocalities(t(), { q, locale });

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  const [state] = await db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  if (!state) throw new Error('state');
  await db.insert(s.pincodes).values(
    cg.pincodes.map((p) => ({
      pincode: p.pincode,
      stateId: state.id,
      locality: null,
      localityHi: null,
    })),
  );
  // The two PINs the founder asked about carry their own names, like the live table.
  await db
    .update(s.pincodes)
    .set({ locality: 'Saddu', localityHi: 'सड्डू' })
    .where(eq(s.pincodes.pincode, '492014'));
  await db
    .update(s.pincodes)
    .set({ locality: 'WRS Colony / Khamtarai', localityHi: 'डब्ल्यूआरएस कॉलोनी / खमतराई' })
    .where(eq(s.pincodes.pincode, '492008'));
  await upsertLocalities(t(), file, { update: false });
}, 120_000);

afterAll(async () => {
  await client.close();
});

describe('the seed file', () => {
  it('has no problems: every PIN is in our table, no duplicate name per PIN, Hindi is Devanagari', () => {
    expect(localityFileProblems(file, known)).toEqual([]);
  });

  it("holds every kind and the founder's Mowa and Saddu", () => {
    const kinds = new Set(file.localities.map((r) => r.kind));
    expect(kinds).toEqual(new Set(['post_office', 'neighbourhood', 'alias']));
    const mowa = file.localities
      .filter((r) => r.nameEn === 'Mowa')
      .map((r) => r.pincode)
      .sort();
    expect(mowa).toEqual(['492008', '492014']);
    expect(file.localities.some((r) => r.nameEn === 'Saddu' && r.pincode === '492014')).toBe(true);
  });

  it('covers every Chhattisgarh PIN with a name except the three the directory has no office for', () => {
    // 490004, 494551 and 495002 came from other sources (docs/research/cg-pincodes.md); the PIN still works by number.
    const covered = new Set(file.localities.map((r) => r.pincode));
    expect([...known].filter((p) => !covered.has(p)).sort()).toEqual(['490004', '494551', '495002']);
  });
});

describe('the load', () => {
  it('is add-only and idempotent', async () => {
    const again = await upsertLocalities(t(), file, { update: false });
    expect(again.inserted).toBe(0);
    expect(again.unchanged).toBe(file.localities.length);
  });

  it('refreshes only rows no admin edited when asked', async () => {
    await db
      .update(s.pincodeLocalities)
      .set({ nameHi: 'कोटा बदला', adminEdited: true })
      .where(eq(s.pincodeLocalities.keyEn, 'kota'));
    const r = await upsertLocalities(t(), file, { update: true });
    expect(r.inserted).toBe(0);
    const [row] = await db
      .select()
      .from(s.pincodeLocalities)
      .where(eq(s.pincodeLocalities.keyEn, 'kota'))
      .limit(1);
    expect(row?.nameHi).toBe('कोटा बदला');
  });

  it('refuses a name with no Devanagari in the database too', async () => {
    await expect(
      db.update(s.pincodeLocalities).set({ nameHi: 'Mowa' }).where(eq(s.pincodeLocalities.keyEn, 'sadu')),
    ).rejects.toThrow();
  });
});

describe('search', () => {
  it("Mowa leads to both PINs, with the PIN's own place name", async () => {
    const hits = await find('mowa');
    const mowa = hits.filter((h) => h.nameEn === 'Mowa');
    expect(mowa.map((h) => h.pincode).sort()).toEqual(['492008', '492014']);
    expect(mowa.find((h) => h.pincode === '492014')?.place).toBe('Saddu');
    expect(mowa.every((h) => h.tier === 0 && h.kind === 'alias')).toBe(true);
  });

  it('finds Mowa from the typo "mova" and from "mow"', async () => {
    expect((await find('mova'))[0]?.nameEn).toBe('Mowa');
    expect((await find('mow')).some((h) => h.nameEn === 'Mowa')).toBe(true);
  });

  it('ranks exact before prefix before fuzzy', async () => {
    const hits = await find('saddu');
    expect(hits[0]?.nameEn).toBe('Saddu');
    expect(hits[0]?.tier).toBe(0);
    const prefix = await find('shankar');
    expect(prefix.length).toBeGreaterThan(0);
    const tiers = prefix.map((h) => h.tier);
    expect(tiers).toEqual([...tiers].sort((a, b) => a - b));
    const typo = await find('shankr nagar');
    expect(typo.some((h) => /shank/i.test(h.nameEn))).toBe(true);
  });

  it('matches the post office spelling the other way ("Shanker Nagar")', async () => {
    const hits = await find('shankar nagar');
    expect(hits.some((h) => h.pincode === '492004')).toBe(true);
  });

  it('answers a Hindi query with the Hindi name', async () => {
    const hits = await find('मोवा', 'hi');
    expect(hits.map((h) => h.pincode).sort()).toEqual(expect.arrayContaining(['492008', '492014']));
    expect(hits[0]?.name).toBe('मोवा');
    const place = hits.find((h) => h.pincode === '492014')?.place;
    expect(place).toBe('सड्डू');
  });

  it('returns nothing for text that is too short or has no letters, and never raises on wildcards', async () => {
    expect(await find('m')).toEqual([]);
    expect(await find('%%')).toEqual([]);
    expect(await find("_'; drop table pincodes; --")).toEqual([]);
  });

  it('honours the limit and stays inside the cap', async () => {
    const hits = await searchLocalities(t(), { q: 'pur', locale: 'en', limit: 3 });
    expect(hits.length).toBe(3);
    expect((await searchLocalities(t(), { q: 'pur', locale: 'en', limit: 500 })).length).toBeLessThanOrEqual(
      12,
    );
  });
});
