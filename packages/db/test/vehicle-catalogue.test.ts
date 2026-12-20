/**
 * Vehicle catalogue (founder 2026-12-01; decision closes pending #4): the research files build into a checked catalogue,
 * the seed is add-only and idempotent and never overwrites an admin edit (`--update` refreshes only untouched rows),
 * the public lists put popular makes and models first, a form's pick is checked against the catalogue (ids, type,
 * active), a typed "Other" vehicle is counted once per normalised name in the admin queue, and "Add to catalogue" /
 * "Dismiss" are compare-and-set.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { istDateString } from '@mechdost/shared/time';
import { searchVehicleIndex } from '@mechdost/shared/vehicle-index';
import {
  addCustomVehicleToCatalogue,
  adminListVehicleMakes,
  adminListVehicleModels,
  createServiceRequest,
  createVehicle,
  dismissCustomVehicle,
  listCatalogueMakes,
  listCatalogueModels,
  listCustomVehicles,
  listVehicleIndex,
  saveVehicleModel,
  updateVehicle,
  type Tx,
} from '../src/repo';
import {
  buildVehicleCatalogue,
  loadVehicleCatalogue,
  seedVehicleCatalogue,
  vehicleCatalogueCsv,
  type CatalogueFile,
} from '../src/vehicle-catalogue-seed';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { addWorkshop, seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
let main: { id: string; slug: string };
const t = () => db as unknown as Tx;
const cat = loadVehicleCatalogue();

const OPEN_DATE = (() => {
  for (let i = 1; i < 9; i += 1) {
    const d = istDateString(new Date(Date.now() + i * 86_400_000));
    if (new Date(`${d}T00:00:00Z`).getUTCDay() !== 0) return d;
  }
  throw new Error('no open date');
})();

async function modelBySlug(slug: string) {
  const [m] = await db.select().from(s.vehicleModels).where(eq(s.vehicleModels.slug, slug)).limit(1);
  if (!m) throw new Error(`no model ${slug}`);
  return m;
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  f = await seedServiceFixture(db);
  main = await addWorkshop(db, f, { name: 'Main Garage', gstin: '22AAAAA0000A1Z5' });
});
afterAll(async () => {
  await client.close();
});

describe('catalogue file', () => {
  it('is broad: every type covered, major makes present, every row sourced', () => {
    const per = (t: string) => cat.models.filter((m) => m.type === t).length;
    expect(per('2W')).toBeGreaterThan(300);
    expect(per('3W')).toBeGreaterThan(40);
    expect(per('4W')).toBeGreaterThan(300);
    const makes = new Set(cat.makes.map((m) => m.name));
    for (const name of [
      'Hero MotoCorp',
      'Honda',
      'TVS',
      'Bajaj',
      'Royal Enfield',
      'Maruti Suzuki',
      'Tata',
      'Mahindra',
      'Piaggio',
    ])
      expect(makes.has(name)).toBe(true);
    const ids = new Set(cat.sources.map((x) => x.id));
    for (const m of cat.models) for (const src of m.sources) expect(ids.has(src)).toBe(true);
    expect(cat.models.find((m) => m.make === 'Honda' && m.name === 'Activa 6G')?.type).toBe('2W');
  });

  it('refuses a broken research file (bad body, duplicate, unlisted source)', () => {
    const base: CatalogueFile = {
      sources: [
        {
          id: 'K',
          title: 'k',
          url: null,
          publisher: 'x',
          licence: 'n/a',
          accessed: '2026-12-01',
          usedFor: 'x',
        },
      ],
      makes: [
        {
          name: 'Acme',
          slug: 'acme',
          nameHi: null,
          aliases: [],
          popularTypes: [],
          sortOrder: 1,
          sources: ['K'],
        },
      ],
      models: [],
    };
    const row = {
      make: 'Acme',
      name: 'One',
      type: '2W' as const,
      segment: 'scooter' as const,
      fuels: ['petrol' as const],
      yearFrom: 2020,
      yearTo: null,
      yearsApprox: false,
      discontinued: false,
      nameHi: null,
      aliases: [],
      popular: false,
      sources: ['K'],
    };
    expect(buildVehicleCatalogue([{ ...base, models: [row] }], '2026-12-01').models[0]?.body).toBe('scooter');
    expect(() =>
      buildVehicleCatalogue([{ ...base, models: [{ ...row, segment: 'sedan' }] }], '2026-12-01'),
    ).toThrow(/does not fit/);
    expect(() => buildVehicleCatalogue([{ ...base, models: [row, { ...row }] }], '2026-12-01')).toThrow(
      /Duplicate/,
    );
    expect(() =>
      buildVehicleCatalogue([{ ...base, models: [{ ...row, sources: ['Z'] }] }], '2026-12-01'),
    ).toThrow(/source/);
    expect(() =>
      buildVehicleCatalogue([{ ...base, models: [{ ...row, yearTo: 2021 }] }], '2026-12-01'),
    ).toThrow(/discontinued/);
  });

  it('writes a CSV line per model', () => {
    expect(vehicleCatalogueCsv(cat).trim().split('\n')).toHaveLength(cat.models.length + 1);
  });
});

describe('seed', () => {
  it('adds every row once; a second run adds nothing', async () => {
    const first = await seedVehicleCatalogue(t(), cat);
    expect(first.makesAdded).toBe(cat.makes.length);
    expect(first.modelsAdded).toBe(cat.models.length);
    const again = await seedVehicleCatalogue(t(), cat, { update: true });
    expect(again).toEqual({ makesAdded: 0, modelsAdded: 0, makesUpdated: 0, modelsUpdated: 0 });
  });

  it('--update refreshes untouched rows but never an admin edit', async () => {
    const activa = await modelBySlug('honda-activa-6g-2w');
    const [staff] = await db.select({ id: s.users.id }).from(s.users).limit(1);
    if (!staff) throw new Error('user');
    await saveVehicleModel(t(), {
      modelId: activa.id,
      staffUserId: f.staff,
      input: {
        makeId: activa.makeId,
        name: activa.name,
        nameHi: 'एक्टिवा 6G',
        aliases: activa.aliases,
        type: '2W',
        body: 'scooter',
        fuels: ['petrol'],
        yearFrom: activa.yearFrom,
        yearTo: null,
        yearsApprox: false,
        popular: true,
        active: true,
        expectedVersion: activa.version,
      },
    });
    const edited = cat.models.map((m) => ({ ...m, aliases: [...m.aliases, 'seed-change'] }));
    const r = await seedVehicleCatalogue(t(), { ...cat, models: edited }, { update: true });
    expect(r.modelsUpdated).toBe(cat.models.length - 1);
    const after = await modelBySlug('honda-activa-6g-2w');
    expect(after.nameHi).toBe('एक्टिवा 6G');
    expect(after.aliases).not.toContain('seed-change');
    await seedVehicleCatalogue(t(), cat, { update: true });
  });
});

describe('public lists', () => {
  it('lists makes for a type with popular makes first, and only makes with models of that type', async () => {
    const twoW = await listCatalogueMakes(t(), '2W');
    expect(twoW[0]?.popular).toBe(true);
    expect(twoW.some((m) => m.name === 'Maruti Suzuki')).toBe(false);
    const firstPlain = twoW.findIndex((m) => !m.popular);
    expect(twoW.slice(firstPlain).every((m) => !m.popular)).toBe(true);
    const fourW = await listCatalogueMakes(t(), '4W');
    expect(fourW.some((m) => m.name === 'Maruti Suzuki')).toBe(true);
  });

  it('lists models of a make and type, popular first, with years and fuels', async () => {
    const honda = (await listCatalogueMakes(t(), '2W')).find((m) => m.name === 'Honda');
    if (!honda) throw new Error('honda');
    const models = await listCatalogueModels(t(), honda.id, '2W');
    expect(models.every((m) => m.fuels.length > 0 && m.yearFrom > 1950)).toBe(true);
    expect(models.some((m) => m.name === 'City')).toBe(false); // a car is not a 2W
    expect(models[0]?.popular).toBe(true);
  });
});

describe('forms store a typed vehicle', () => {
  it('a service request keeps the catalogue ids and the shown text', async () => {
    const activa = await modelBySlug('honda-activa-6g-2w');
    const r = await createServiceRequest(t(), {
      userId: f.customer,
      idempotencyKey: 'vehicle-catalogue-0001',
      request: {
        workshopSlug: main.slug,
        vehicleType: '2W',
        vehicle: 'Honda Activa 6G 2022',
        vehicleMakeId: activa.makeId,
        vehicleModelId: activa.id,
        serviceKeys: ['general_service'],
        concern: null,
        pincode: '492001',
        lat: null,
        lng: null,
        preferredDate: OPEN_DATE,
        preferredSlot: 'morning',
        pickup: false,
      },
    });
    const [row] = await db.select().from(s.serviceRequests).where(eq(s.serviceRequests.code, r.code));
    expect(row?.vehicleModelId).toBe(activa.id);
    expect(row?.vehicleCustom).toBe(false);
    expect(row?.vehicleText).toBe('Honda Activa 6G 2022');
  });

  it('refuses a model id of another type', async () => {
    const swift = await modelBySlug('maruti-suzuki-swift-4w');
    await expect(
      createServiceRequest(t(), {
        userId: f.customer,
        idempotencyKey: 'vehicle-catalogue-0002',
        request: {
          workshopSlug: main.slug,
          vehicleType: '2W',
          vehicle: 'Maruti Swift',
          vehicleModelId: swift.id,
          serviceKeys: ['general_service'],
          concern: null,
          pincode: '492001',
          lat: null,
          lng: null,
          preferredDate: OPEN_DATE,
          preferredSlot: 'morning',
          pickup: false,
        },
      }),
    ).rejects.toMatchObject({ code: 'VEHICLE_NOT_IN_CATALOGUE' });
  });

  it('counts a typed "Other" vehicle once per normalised name, across forms', async () => {
    const v = await createVehicle(t(), f.customer, {
      type: '2W',
      fuel: 'electric',
      make: 'Zoomo',
      model: 'Rider X',
      vehicleCustom: true,
    });
    const [saved] = await db.select().from(s.vehicles).where(eq(s.vehicles.id, v.id));
    expect(saved?.vehicleCustom).toBe(true);
    expect(saved?.vehicleModelId).toBeNull();
    await createVehicle(t(), f.other, {
      type: '2W',
      fuel: 'electric',
      make: 'ZOOMO',
      model: 'rider-x',
      vehicleCustom: true,
    });
    const open = await listCustomVehicles(t(), 'open');
    const entry = open.find((e) => e.makeText.toLowerCase() === 'zoomo');
    expect(entry?.useCount).toBe(2);
    expect(entry?.lastSurface).toBe('garage');
  });

  it('an old client (no ids, no custom flag) stores its text and counts nothing', async () => {
    const before = (await listCustomVehicles(t(), 'open')).length;
    const v = await createVehicle(t(), f.customer, {
      type: '4W',
      fuel: 'petrol',
      make: 'Old',
      model: 'Text',
    });
    const [saved] = await db.select().from(s.vehicles).where(eq(s.vehicles.id, v.id));
    expect(saved?.vehicleCustom).toBe(false);
    expect((await listCustomVehicles(t(), 'open')).length).toBe(before);
  });

  it('an edit to a catalogue pick stores the catalogue names', async () => {
    const v = await createVehicle(t(), f.customer, {
      type: '2W',
      fuel: 'petrol',
      make: 'x1',
      model: 'y',
      vehicleCustom: true,
    });
    const pulsar = await modelBySlug('bajaj-pulsar-150-2w');
    const u = await updateVehicle(t(), f.customer, v.id, v.version, {
      make: 'bajaj',
      model: 'pulsar',
      vehicleMakeId: pulsar.makeId,
      vehicleModelId: pulsar.id,
    });
    expect(u.make).toBe('Bajaj');
    expect(u.model).toBe('Pulsar 150');
    expect(u.vehicleModelId).toBe(pulsar.id);
  });
});

describe('admin queue', () => {
  it('"Add to catalogue" creates the make and model and closes the entry; a stale version is refused', async () => {
    const entry = (await listCustomVehicles(t(), 'open')).find((e) => e.makeText.toLowerCase() === 'zoomo');
    if (!entry) throw new Error('entry');
    const input = {
      expectedVersion: entry.version,
      makeId: null,
      makeName: 'Zoomo',
      name: 'Rider X',
      nameHi: null,
      aliases: ['rider x'],
      type: '2W' as const,
      body: 'scooter' as const,
      fuels: ['electric' as const],
      yearFrom: 2024,
      yearTo: null,
      yearsApprox: true,
      popular: false,
      active: true,
    };
    const done = await addCustomVehicleToCatalogue(t(), { entryId: entry.id, staffUserId: f.staff, input });
    const [model] = await db
      .select()
      .from(s.vehicleModels)
      .where(and(eq(s.vehicleModels.id, done.modelId), eq(s.vehicleModels.source, 'custom')));
    expect(model?.name).toBe('Rider X');
    expect((await adminListVehicleMakes(t())).find((m) => m.name === 'Zoomo')?.models).toBe(1);
    await expect(
      addCustomVehicleToCatalogue(t(), { entryId: entry.id, staffUserId: f.staff, input }),
    ).rejects.toMatchObject({ code: 'VEHICLE_CUSTOM_CLOSED' });
    expect((await listCustomVehicles(t(), 'added')).some((e) => e.id === entry.id)).toBe(true);
  });

  it('"Dismiss" is compare-and-set', async () => {
    const [e] = await listCustomVehicles(t(), 'open');
    if (!e) throw new Error('no open entry');
    await expect(
      dismissCustomVehicle(t(), { entryId: e.id, staffUserId: f.staff, expectedVersion: e.version + 5 }),
    ).rejects.toMatchObject({ code: 'STALE_VERSION' });
    await dismissCustomVehicle(t(), { entryId: e.id, staffUserId: f.staff, expectedVersion: e.version });
    expect((await listCustomVehicles(t(), 'dismissed')).some((x) => x.id === e.id)).toBe(true);
  });

  it('admin search finds models by alias across makes', async () => {
    const hits = await adminListVehicleModels(t(), { q: 'splendor' });
    expect(hits.some((m) => m.makeName === 'Hero MotoCorp' || m.makeName === 'Hero Honda')).toBe(true);
  });
});

// Founder 2026-12-09 ("make sure it covers all the models of the vehicles that were listed"): the add-vehicle search
// runs on `GET /v1/vehicles/index`, which is `listVehicleIndex` over the seeded catalogue tables. Every active model
// is in the index and is found by its make and name (top 10), by its name alone, and by each of its aliases, including
// a model and an alias an admin adds later.
describe('add-vehicle index covers the whole catalogue', () => {
  it('every seeded model is served and found by "make model", by its name, and by each alias', async () => {
    const { items } = await listVehicleIndex(t());
    const active = await db
      .select({ id: s.vehicleModels.id })
      .from(s.vehicleModels)
      .where(eq(s.vehicleModels.active, true));
    expect(items).toHaveLength(active.length);
    expect(items.length).toBeGreaterThanOrEqual(cat.models.length);
    const bySlug = new Set(items.map((i) => i.slug));
    expect(cat.models.filter((m) => !bySlug.has(m.slug)).map((m) => m.slug)).toEqual([]);
    const missed: string[] = [];
    let aliasChecks = 0;
    for (const m of items) {
      if (!searchVehicleIndex(items, `${m.make} ${m.name}`, 'all', 10).some((h) => h.id === m.id))
        missed.push(`make+model: ${m.slug}`);
      if (!searchVehicleIndex(items, m.name, 'all', 2000).some((h) => h.id === m.id))
        missed.push(`name: ${m.slug}`);
      for (const a of m.aliases) {
        aliasChecks += 1;
        if (!searchVehicleIndex(items, a, 'all', 2000).some((h) => h.id === m.id))
          missed.push(`alias ${a}: ${m.slug}`);
      }
    }
    expect(missed).toEqual([]);
    // Every seed model (997) and every seed alias (1,920) was searched.
    expect(items.length).toBeGreaterThanOrEqual(997);
    expect(aliasChecks).toBeGreaterThanOrEqual(1920);
  }, 180_000);

  it('a model an admin adds, with its own alias, is served and found at once', async () => {
    const activa = await modelBySlug('honda-activa-6g-2w');
    const added = await saveVehicleModel(t(), {
      modelId: null,
      staffUserId: f.staff,
      input: {
        makeId: activa.makeId,
        name: 'Zippa 99',
        nameHi: null,
        aliases: ['zipster'],
        type: '2W',
        body: 'scooter',
        fuels: ['electric'],
        yearFrom: 2025,
        yearTo: null,
        yearsApprox: false,
        popular: false,
        active: true,
      },
    });
    const { items } = await listVehicleIndex(t());
    expect(items.some((i) => i.id === added.id)).toBe(true);
    expect(searchVehicleIndex(items, 'zipster')[0]?.id).toBe(added.id);
    expect(searchVehicleIndex(items, 'honda zippa')[0]?.id).toBe(added.id);
  });
});
