/**
 * "Verified since {year}" (decision 2026-12-03, research idea 7): `workshops.verified_at` is owned by the database.
 * The trigger stamps it when `location_verified` turns true, keeps it while it stays true (no writer can move it),
 * and clears it when the location is un-verified, so the year shown is never earlier than the real verification.
 * The public answer carries the IST year of that moment.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import {
  findNearbyWorkshops,
  getAdminWorkshop,
  getPublicWorkshop,
  syncRbacCatalogue,
  updateWorkshop,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { addWorkshop, seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  f = await seedServiceFixture(db);
});

afterAll(async () => {
  await client.close();
});

async function stamp(id: string) {
  const [row] = await db
    .select({ at: s.workshops.verifiedAt, backfilled: s.workshops.verifiedAtBackfilled })
    .from(s.workshops)
    .where(eq(s.workshops.id, id));
  return row!;
}

async function patch(id: string, p: Record<string, unknown>) {
  const w = await getAdminWorkshop(t(), { all: true }, id);
  await updateWorkshop(t(), {
    scope: { all: true },
    approveScope: { all: true },
    staffUserId: f.staff,
    workshopId: id,
    patch: { version: w.version, ...p },
  });
}

describe('workshops.verified_at', () => {
  it('is stamped when a workshop is created verified, and empty when created unverified', async () => {
    const yes = await addWorkshop(db, f, { name: 'Stamped' });
    const no = await addWorkshop(db, f, { name: 'Not yet', published: false, locationVerified: false });
    const a = await stamp(yes.id);
    expect(a.at).toBeInstanceOf(Date);
    expect(Math.abs(a.at!.getTime() - Date.now())).toBeLessThan(60_000);
    expect(a.backfilled).toBe(false);
    expect((await stamp(no.id)).at).toBeNull();
  });

  it('keeps the date through other edits and cannot be written by the application', async () => {
    const w = await addWorkshop(db, f, { name: 'Kept' });
    const first = (await stamp(w.id)).at!;
    await patch(w.id, { name: 'Kept renamed', locationVerified: true });
    expect((await stamp(w.id)).at!.getTime()).toBe(first.getTime());
    await db
      .update(s.workshops)
      .set({ verifiedAt: new Date('2020-01-01T00:00:00Z'), verifiedAtBackfilled: true })
      .where(eq(s.workshops.id, w.id));
    const after = await stamp(w.id);
    expect(after.at!.getTime()).toBe(first.getTime());
    expect(after.backfilled).toBe(false);
  });

  it('is cleared when the location is un-verified and stamped again when re-verified', async () => {
    const w = await addWorkshop(db, f, { name: 'Moved' });
    await patch(w.id, { lat: 21.26, lng: 81.64 }); // moving the pin un-verifies and unpublishes
    expect((await stamp(w.id)).at).toBeNull();
    await expect(
      db.execute(sql`update workshops set verified_at = now() where id = ${w.id}::uuid`),
    ).resolves.toBeDefined();
    expect((await stamp(w.id)).at).toBeNull();
    await patch(w.id, { locationVerified: true });
    expect((await stamp(w.id)).at).toBeInstanceOf(Date);
  });

  it('the public answers carry the IST year of the verification', async () => {
    const w = await addWorkshop(db, f, { name: 'Year', slug: 'verified-year-ws' });
    // 31 Dec 2025 19:00 UTC is 1 Jan 2026 00:30 IST: the year shown is the Indian one.
    await db.execute(sql`alter table workshops disable trigger workshops_stamp_verified_at`);
    await db.execute(sql`update workshops set verified_at = '2025-12-31T19:00:00Z' where id = ${w.id}::uuid`);
    await db.execute(sql`alter table workshops enable trigger workshops_stamp_verified_at`);
    expect((await getPublicWorkshop(t(), w.slug, 'en')).verifiedSinceYear).toBe(2026);
    const near = await findNearbyWorkshops(t(), { at: { pincode: '492001' }, radiusKm: 15, locale: 'hi' });
    expect(near.workshops.find((x) => x.slug === w.slug)?.verifiedSinceYear).toBe(2026);
  });
});
