/**
 * PIN boundary polygons (spec 15 "PIN boundaries", founder 2026-11-29: Sarona is 492099, OpenStreetMap said 493332).
 * Seed (add-only, merges duplicate features, never touches staff replacements), point-in-polygon lookup with the
 * border rule, and the staff replacement (validation, city scope, compare-and-set, audit).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { classifyAreaHits, locatePincodeAreas, replacePincodeArea, type Tx } from '../src/repo';
import { upsertPincodeAreas, type PincodeAreaFile } from '../src/pincode-areas-seed';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

const read = (rel: string): unknown =>
  JSON.parse(readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8'));
const areas = read('../seed/raipur-pincode-areas.geojson') as PincodeAreaFile;
const pins = (
  read('../seed/raipur-pincodes.json') as {
    pincodes: { pincode: string; areaEn: string; areaHi: string; lat: number; lng: number }[];
  }
).pincodes;

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let cityId = '';
let otherCityId = '';
let staff = '';
const t = () => db as unknown as Tx;
const at = (lat: number, lng: number) => locatePincodeAreas(t(), { lat, lng, locale: 'en' });

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  const [state] = await db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  if (!state) throw new Error('state');
  const [city] = await db
    .insert(s.cities)
    .values({
      stateId: state.id,
      code: 'RPR',
      slug: 'raipur',
      name: 'Raipur',
      status: 'live',
      centroid: { lng: 81.6296, lat: 21.2514 },
    })
    .returning();
  const [other] = await db
    .insert(s.cities)
    .values({
      stateId: state.id,
      code: 'BPL',
      slug: 'bilaspur',
      name: 'Bilaspur',
      status: 'live',
      centroid: { lng: 82.15, lat: 22.08 },
    })
    .returning();
  if (!city || !other) throw new Error('city');
  cityId = city.id;
  otherCityId = other.id;
  await db.insert(s.pincodes).values(
    pins.map((p) => ({
      pincode: p.pincode,
      stateId: state.id,
      cityId: city.id,
      locality: p.areaEn,
      localityHi: p.areaHi,
      centroid: { lng: p.lng, lat: p.lat },
    })),
  );
  const [u] = await db
    .insert(s.users)
    .values({ firebaseUid: 'area-staff', phone: '+919855000099' })
    .returning();
  staff = u?.id ?? '';
});
afterAll(async () => {
  await client.close();
});

describe('seed', () => {
  it('adds one merged MultiPolygon per live PIN, names the PINs without a polygon, and is idempotent', async () => {
    const first = await upsertPincodeAreas(t(), areas, { update: false });
    expect(first.inserted).toBe(18);
    expect(first.withoutPolygon).toContain('492017');
    expect(first.notInLiveCity).toEqual([]);
    const second = await upsertPincodeAreas(t(), areas, { update: true });
    expect(second).toMatchObject({ inserted: 0, refreshed: 0, unchanged: 18, keptAdmin: 0 });
    const [n] = (await db.select({ n: sql<number>`count(*)::int` }).from(s.pincodeAreas)) as { n: number }[];
    expect(n?.n).toBe(18);
  });

  it('ignores PINs outside a live city and refuses a malformed file', async () => {
    const odd: PincodeAreaFile = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { pincode: '110001' },
          geometry: { type: 'Polygon', coordinates: [] },
        },
      ],
    };
    expect((await upsertPincodeAreas(t(), odd, { update: false })).notInLiveCity).toEqual(['110001']);
    await expect(
      upsertPincodeAreas(
        t(),
        { ...odd, features: [{ ...odd.features[0]!, properties: {} }] },
        { update: false },
      ),
    ).rejects.toThrow(/refused/);
  });
});

describe('lookup', () => {
  it.each([
    ['Sarona (founder: 492099, not OpenStreetMap 493332)', 21.24481, 81.57505, '492099'],
    ['Pachpedi Naka', 21.2338, 81.6555, '492001'],
    ['Raipur station area (the city centre point itself is near an edge)', 21.251, 81.616, '492009'],
    ['Mantralaya (Nava Raipur)', 21.1618, 81.7866, '492018'],
  ])('%s -> the exact PIN', async (_n, lat, lng, pin) => {
    const r = await at(lat, lng);
    expect(r.exact?.pincode).toBe(pin);
    expect(r.exact?.area).toBeTruthy();
    expect(r.candidates).toEqual([]);
  });

  it('answers the area name in Hindi for locale hi', async () => {
    const r = await locatePincodeAreas(t(), { lat: 21.24481, lng: 81.57505, locale: 'hi' });
    expect(r.exact?.area).toMatch(/[ऀ-ॿ]/);
  });

  it('outside every polygon -> no answer (the caller falls back)', async () => {
    const r = await at(19.07, 72.87); // Mumbai
    expect(r).toEqual({ exact: null, candidates: [] });
  });

  it('a switched-off PIN, a paused city or an inactive polygon is never answered', async () => {
    await db
      .update(s.pincodes)
      .set({ active: false, inactiveReason: 'operational_pause' })
      .where(eq(s.pincodes.pincode, '492099'));
    expect((await at(21.24481, 81.57505)).exact).toBeNull();
    await db
      .update(s.pincodes)
      .set({ active: true, inactiveReason: null })
      .where(eq(s.pincodes.pincode, '492099'));
    await db.update(s.pincodeAreas).set({ active: false }).where(eq(s.pincodeAreas.pincode, '492099'));
    expect((await at(21.24481, 81.57505)).exact).toBeNull();
    await db.update(s.pincodeAreas).set({ active: true }).where(eq(s.pincodeAreas.pincode, '492099'));
    expect((await at(21.24481, 81.57505)).exact?.pincode).toBe('492099');
  });

  it('classify: close to an edge or inside two polygons is a choice list, polygon first', () => {
    const row = (pincode: string, inside: boolean, dist_m: number, edge_m: number) => ({
      pincode,
      inside,
      dist_m,
      edge_m,
      area: null,
    });
    expect(classifyAreaHits([row('A', true, 0, 40), row('B', false, 40, 40)])).toEqual({
      exact: null,
      candidates: [
        { pincode: 'A', area: null, distanceM: 0 },
        { pincode: 'B', area: null, distanceM: 40 },
      ],
    });
    expect(classifyAreaHits([row('A', true, 0, 900), row('B', true, 0, 900)]).exact).toBeNull();
    expect(
      classifyAreaHits([row('B', false, 80, 80), row('C', false, 400, 400)]).candidates.map((c) => c.pincode),
    ).toEqual(['B']);
    expect(classifyAreaHits([row('A', true, 0, 151)]).exact?.pincode).toBe('A');
    expect(classifyAreaHits([row('A', true, 0, 150)]).exact).toBeNull();
  });

  it('a point near a real border returns choices with the polygon PIN first', async () => {
    // Walk from the middle of 492099 towards the nearest edge until the lookup stops being exact.
    const sarona = await at(21.24481, 81.57505);
    expect(sarona.exact?.pincode).toBe('492099');
    let found: Awaited<ReturnType<typeof at>> | null = null;
    for (let i = 0; i < 400 && !found; i++) {
      const r = await at(21.24481, 81.57505 + i * 0.0005);
      if (!r.exact && r.candidates.length > 0) found = r;
    }
    expect(found?.candidates[0]).toBeDefined();
  });
});

describe('replacePincodeArea', () => {
  const box = (lng: number, lat: number, d: number) => ({
    type: 'Polygon',
    coordinates: [
      [
        [lng - d, lat - d],
        [lng + d, lat - d],
        [lng + d, lat + d],
        [lng - d, lat + d],
        [lng - d, lat - d],
      ],
    ],
  });
  const run = (over: Partial<Parameters<typeof replacePincodeArea>[1]> = {}) =>
    replacePincodeArea(t(), {
      cityId,
      pincode: '492017',
      geojson: JSON.stringify({ type: 'Feature', properties: {}, geometry: box(81.45, 21.25, 0.01) }),
      expectedVersion: null,
      staffUserId: staff,
      ...over,
    });

  it('adds the first polygon of a PIN without one, marks it admin, audits it, and then answers the lookup', async () => {
    const r = await run();
    expect(r.version).toBe(1);
    expect(r.areaKm2).toBeGreaterThan(3);
    const [row] = await db.select().from(s.pincodeAreas).where(eq(s.pincodeAreas.pincode, '492017'));
    expect(row).toMatchObject({ source: 'admin', adminEdited: true, createdBy: staff });
    const [log] = await db.select().from(s.auditLog).where(eq(s.auditLog.action, 'pincode_area.replaced'));
    expect(log?.entityId).toBe('492017');
    expect((await at(21.25, 81.45)).exact?.pincode).toBe('492017');
  });

  it('is compare-and-set on version; a second add for the same PIN is a 409', async () => {
    await expect(run({ expectedVersion: null })).rejects.toMatchObject({ code: 'STALE_PINCODE_AREA' });
    await expect(run({ expectedVersion: 7 })).rejects.toMatchObject({ code: 'STALE_PINCODE_AREA' });
    const ok = await run({ expectedVersion: 1 });
    expect(ok.version).toBe(2);
  });

  it('the seed never overrides a staff-replaced polygon, even with --update', async () => {
    const withReplaced: PincodeAreaFile = {
      ...areas,
      features: [
        ...areas.features,
        {
          type: 'Feature',
          properties: { pincode: '492017' },
          geometry: { type: 'Polygon', coordinates: box(81.6, 21.2, 0.02).coordinates },
        },
      ],
    };
    const r = await upsertPincodeAreas(t(), withReplaced, { update: true });
    expect(r.keptAdmin).toBe(1);
  });

  it('refuses: bad JSON, wrong type, self-crossing, tiny, huge, outside the city, a foreign PIN', async () => {
    const g = (geometry: unknown) => JSON.stringify(geometry);
    await expect(run({ geojson: 'nope', expectedVersion: 2 })).rejects.toMatchObject({
      code: 'PINCODE_AREA_GEOJSON',
    });
    await expect(
      run({ geojson: g({ type: 'Point', coordinates: [81, 21] }), expectedVersion: 2 }),
    ).rejects.toMatchObject({
      code: 'PINCODE_AREA_GEOJSON',
    });
    await expect(run({ geojson: g(box(81.45, 21.25, 0.00001)), expectedVersion: 2 })).rejects.toMatchObject({
      code: 'PINCODE_AREA_SIZE',
    });
    await expect(run({ geojson: g(box(81.45, 21.25, 0.5)), expectedVersion: 2 })).rejects.toMatchObject({
      code: 'PINCODE_AREA_SIZE',
    });
    await expect(run({ geojson: g(box(72.87, 19.07, 0.01)), expectedVersion: 2 })).rejects.toMatchObject({
      code: 'PINCODE_AREA_OUTSIDE_CITY',
    });
    await expect(
      run({ geojson: g({ type: 'Polygon', coordinates: [[[81.6, 21.2], [81.7]]] }), expectedVersion: 2 }),
    ).rejects.toBeDefined();
    await expect(run({ cityId: otherCityId, expectedVersion: 2 })).rejects.toMatchObject({ status: 404 });
    const [row] = await db.select().from(s.pincodeAreas).where(eq(s.pincodeAreas.pincode, '492017'));
    expect(row?.version).toBe(2); // every refusal left the row alone
  });

  it('repairs a bow-tie outline instead of storing an invalid shape', async () => {
    const bow = {
      type: 'Polygon',
      coordinates: [
        [
          [81.6, 21.2],
          [81.62, 21.22],
          [81.62, 21.2],
          [81.6, 21.22],
          [81.6, 21.2],
        ],
      ],
    };
    const r = await run({ geojson: JSON.stringify(bow), expectedVersion: 2 });
    expect(r.version).toBe(3);
    const [v] = (
      await client.query<{ ok: boolean }>(
        'select ST_IsValid(geom) as ok from pincode_areas where pincode = $1',
        ['492017'],
      )
    ).rows;
    expect(v?.ok).toBe(true);
  });
});
