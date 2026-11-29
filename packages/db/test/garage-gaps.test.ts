/**
 * My Garage customer-side gaps (2026-11-29): the separate AI consent (opt-in, append-only, withdrawable, one row per
 * change of answer), per-model interval overrides (a maker's own number beats the segment default for that model and
 * year only; unlisted models are untouched; the seed is add-only) and the delete of an owner's own service entry.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { istDateString } from '@mechdost/shared/time';
import {
  addOwnerPartCheck,
  addServiceLog,
  createVehicle,
  deleteServiceLog,
  getGarage,
  getGarageAiConsent,
  hasGarageAiConsent,
  setGarageAiConsent,
  type Tx,
} from '../src/repo';
import {
  expandGarageOverrides,
  loadGaragePartOverridesSeed,
  loadGaragePartsSeed,
  seedGarageOverrides,
  seedGarageParts,
} from '../src/garage-parts-seed';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { seedServiceFixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
const TODAY = istDateString(new Date());
let n = 0;

async function freshUser(): Promise<string> {
  n += 1;
  const [u] = await db
    .insert(s.users)
    .values({ firebaseUid: `gg-${String(n)}`, phone: `+9198666000${String(n).padStart(2, '0')}` })
    .returning();
  return u!.id;
}
const bike = (userId: string, make: string, model: string, year: number | null = 2022) =>
  createVehicle(t(), userId, {
    type: '2W',
    fuel: 'petrol',
    make,
    model,
    variant: null,
    year,
    registration: null,
    odometerKm: 5000,
  });
const consentRows = (userId: string) =>
  db
    .select()
    .from(s.consents)
    .where(and(eq(s.consents.userId, userId), eq(s.consents.purpose, 'garage_ai')));

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedServiceFixture(db);
  const parts = loadGaragePartsSeed();
  await seedGarageParts(t(), parts);
  await seedGarageOverrides(t(), loadGaragePartOverridesSeed(), new Set(parts.map((p) => p.code)));
}, 120_000);
afterAll(async () => {
  await client.close();
});

describe('AI consent', () => {
  it('is off until the owner opts in, and the grant and the withdrawal are dated records', async () => {
    const u = await freshUser();
    expect(await getGarageAiConsent(t(), u)).toEqual({ granted: false, at: null, noticeVersion: null });
    expect(await hasGarageAiConsent(t(), u)).toBe(false);
    const on = await setGarageAiConsent(t(), u, true);
    expect(on.granted).toBe(true);
    expect(on.at).not.toBeNull();
    expect(on.noticeVersion).toBe('2026-11-29');
    expect(await hasGarageAiConsent(t(), u)).toBe(true);
    expect((await setGarageAiConsent(t(), u, false)).granted).toBe(false);
    expect(await hasGarageAiConsent(t(), u)).toBe(false);
    expect(await consentRows(u)).toHaveLength(2);
  });

  it('writes nothing when the answer does not change, and nothing for withdrawing what was never given', async () => {
    const u = await freshUser();
    await setGarageAiConsent(t(), u, false);
    expect(await consentRows(u)).toHaveLength(0);
    await setGarageAiConsent(t(), u, true);
    await setGarageAiConsent(t(), u, true);
    expect(await consentRows(u)).toHaveLength(1);
  });

  it("is per person: one person's grant is not another's", async () => {
    const a = await freshUser();
    const b = await freshUser();
    await setGarageAiConsent(t(), a, true);
    expect(await hasGarageAiConsent(t(), b)).toBe(false);
  });

  it('keeps the log append-only', async () => {
    const u = await freshUser();
    await setGarageAiConsent(t(), u, true);
    await expect(db.delete(s.consents).where(eq(s.consents.userId, u))).rejects.toThrow();
  });
});

describe('per-model overrides', () => {
  const oilKm = async (userId: string, vehicleId: string) => {
    await addOwnerPartCheck(
      t(),
      userId,
      vehicleId,
      {
        partCode: 'engine_oil',
        measurementValue: null,
        bucket: 'good',
        odometerKm: 5000,
        checkedOn: null,
        note: null,
      },
      TODAY,
    );
    const g = await getGarage(t(), userId, vehicleId, TODAY);
    const oil = g.parts.find((p) => p.code === 'engine_oil');
    return { km: oil?.replaceBy.km ?? null, confidence: oil?.confidence };
  };

  it('uses the maker interval for the Royal Enfield Classic 350, in any spelling', async () => {
    const u = await freshUser();
    const v = await bike(u, 'royal  enfield', 'Classic-350');
    expect(await oilKm(u, v.id)).toEqual({ km: 13_500, confidence: 'verified' });
  });

  it('leaves other models on the segment default', async () => {
    const u = await freshUser();
    const v = await bike(u, 'Royal Enfield', 'Bullet 350');
    expect(await oilKm(u, v.id)).toEqual({ km: 8400, confidence: 'verified_secondary' });
  });

  it('turns an override off with active = false', async () => {
    const u = await freshUser();
    const v = await bike(u, 'Royal Enfield', 'Classic 350');
    const row = and(
      eq(s.garagePartOverrides.modelKey, 'classic350'),
      eq(s.garagePartOverrides.code, 'engine_oil'),
    );
    await db.update(s.garagePartOverrides).set({ active: false }).where(row);
    expect((await oilKm(u, v.id)).km).toBe(8400);
    await db.update(s.garagePartOverrides).set({ active: true }).where(row);
  });

  it('respects a model-year range', async () => {
    await db.insert(s.garagePartOverrides).values({
      make: 'Hero',
      model: 'Splendor',
      makeKey: 'hero',
      modelKey: 'splendor',
      yearFrom: 2020,
      yearTo: 2023,
      code: 'engine_oil',
      kmInterval: 6000,
      confidence: 'verified',
    });
    const u = await freshUser();
    const inside = await bike(u, 'Hero', 'Splendor', 2021);
    expect((await oilKm(u, inside.id)).km).toBe(10_100);
    const u2 = await freshUser();
    const outside = await bike(u2, 'Hero', 'Splendor', 2018);
    expect((await oilKm(u2, outside.id)).km).toBe(8400);
  });

  it('seeds add-only: a second run adds nothing and an admin edit survives', async () => {
    const rows = loadGaragePartOverridesSeed();
    const codes = new Set(loadGaragePartsSeed().map((p) => p.code));
    await db
      .update(s.garagePartOverrides)
      .set({ kmInterval: 9999 })
      .where(
        and(eq(s.garagePartOverrides.modelKey, 'classic350'), eq(s.garagePartOverrides.code, 'brake_fluid')),
      );
    const again = await seedGarageOverrides(t(), rows, codes);
    expect(again.added).toBe(0);
    const [row] = await db
      .select()
      .from(s.garagePartOverrides)
      .where(
        and(eq(s.garagePartOverrides.modelKey, 'classic350'), eq(s.garagePartOverrides.code, 'brake_fluid')),
      );
    expect(row?.kmInterval).toBe(9999);
  });

  it('refuses a seed file with an unknown part, a missing interval or a duplicate', () => {
    const ok = {
      make: 'A',
      model: 'B',
      code: 'engine_oil',
      km: 1000,
      months: null,
      confidence: 'verified',
      src: '',
    } as const;
    const codes = new Set(['engine_oil']);
    expect(() => expandGarageOverrides([{ ...ok, code: 'nope' }], codes)).toThrow(/unknown part/);
    expect(() => expandGarageOverrides([{ ...ok, km: null }], codes)).toThrow(/without an interval/);
    expect(() => expandGarageOverrides([ok, ok], codes)).toThrow(/Duplicate/);
  });

  it('the database refuses an override with no interval or a bad year range', async () => {
    const base = { make: 'X', model: 'Y', makeKey: 'x', modelKey: 'y', code: 'engine_oil' };
    await expect(db.insert(s.garagePartOverrides).values(base)).rejects.toThrow();
    await expect(
      db.insert(s.garagePartOverrides).values({ ...base, kmInterval: 1000, yearFrom: 2024, yearTo: 2020 }),
    ).rejects.toThrow();
  });
});

describe('deleting your own service entry', () => {
  it('removes only an owner entry, with the right version, once, and writes a record', async () => {
    const u = await freshUser();
    const other = await freshUser();
    const v = await bike(u, 'Hero', 'Splendor');
    const made = await addServiceLog(
      t(),
      u,
      v.id,
      {
        date: TODAY,
        km: 5000,
        title: 'Chain lube',
        items: [],
        labourPaise: null,
        partsPaise: null,
        workshopName: null,
      },
      TODAY,
    );
    await expect(deleteServiceLog(t(), other, v.id, made.id, made.version)).rejects.toThrow();
    await expect(deleteServiceLog(t(), u, v.id, made.id, made.version + 5)).rejects.toThrow();
    await deleteServiceLog(t(), u, v.id, made.id, made.version);
    await expect(deleteServiceLog(t(), u, v.id, made.id, made.version)).rejects.toThrow();
    const g = await getGarage(t(), u, v.id, TODAY);
    expect(g.history.some((h) => h.id === `log:${made.id}`)).toBe(false);
  });
});
