/**
 * My Garage over HTTP (design 2026-11-29, spec 01 / 06 / 13): sign-in required, strict bodies (no mass assignment),
 * every answer matches the shared schemas, another customer's vehicle, paper, flag target and reminder are 404, stale
 * versions are 409, the workshop inspection route needs `vehicle_inspection:write` and a request the workshop holds.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createWorkshop, ensureUser, grantRole } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { loadGaragePartsSeed, seedGarageParts } from '@mechdost/db/garage-parts-seed';
import {
  GarageAiConsentDto,
  GarageDto,
  GarageFullDto,
  GarageListDto,
  ReminderPrefsDto,
} from '@mechdost/shared/garage';
import { istDateString } from '@mechdost/shared/time';
import { createGarageRecords } from '../src/garage-ai/db-records';
import { bearer, buildApp, type ErrorJson } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
const TODAY = istDateString(new Date());
const addDays = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

interface Person {
  id: string;
  headers: Record<string, string>;
}

async function person(n: string, role?: { role: string; workshopId: string | null }): Promise<Person> {
  const identity = {
    firebaseUid: `garage-api-${n}`,
    phone: `+9198555555${n}`,
    email: `garage-api-${n}@example.com`,
    emailVerified: true,
  };
  const token = ctx.verifier.add(`token-garage-api-000000${n}`, identity);
  const user = await ensureUser(ctx.db, identity);
  if (role) await grantRole(ctx.db, { userId: user.id, ...role, grantedBy: null });
  return { id: user.id, headers: { ...bearer(token), 'content-type': 'application/json' } };
}

const call = async (p: Person | null, method: string, path: string, payload?: unknown) => {
  const res = await ctx.app.request(`/v1${path}`, {
    method,
    headers: p?.headers ?? {},
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
  });
  const text = await res.text();
  return {
    status: res.status,
    body: (text ? JSON.parse(text) : null) as Record<string, unknown> & ErrorJson,
  };
};

const paper = (over: Record<string, unknown> = {}) => ({
  kind: 'insurance_tp',
  validUntil: addDays(TODAY, 20),
  issuer: 'ICICI Lombard',
  last4: '4821',
  notNeeded: false,
  ...over,
});

let owner: Person;
let other: Person;
let vehicleId: string;

beforeAll(async () => {
  ctx = await buildApp();
  await seedGarageParts(ctx.db, loadGaragePartsSeed());
  owner = await person('01');
  other = await person('02');
  const created = await call(owner, 'POST', '/me/vehicles', {
    type: '2W',
    fuel: 'petrol',
    make: 'Hero',
    model: 'Splendor',
    year: 2023,
    odometerKm: 14_000,
  });
  expect(created.status).toBe(201);
  vehicleId = created.body.id as string;
});

describe('sign-in and ownership', () => {
  it('needs a signed-in customer on every route', async () => {
    for (const [method, path] of [
      ['GET', '/me/garage'],
      ['GET', '/me/garage/full'],
      ['GET', `/me/garage/${vehicleId}`],
      ['POST', `/me/garage/${vehicleId}/papers`],
      ['GET', '/me/garage/reminder-prefs'],
      ['GET', '/me/garage/ai-consent'],
      ['PUT', '/me/garage/ai-consent'],
    ] as const)
      expect((await call(null, method, path)).status).toBe(401);
  });

  it('answers with the shared schemas and keeps another customer out (404)', async () => {
    const list = await call(owner, 'GET', '/me/garage');
    expect(list.status).toBe(200);
    expect(GarageListDto.parse(list.body).vehicles).toHaveLength(1);
    expect(GarageListDto.parse((await call(other, 'GET', '/me/garage')).body).vehicles).toHaveLength(0);
    const g = await call(owner, 'GET', `/me/garage/${vehicleId}`);
    expect(g.status).toBe(200);
    const parsed = GarageDto.parse(g.body);
    expect(parsed.vehicle.segment).toBe('2w_motorcycle');
    expect(parsed.parts.find((p) => p.code === 'tyre')?.status).toBe('not_checked');
    expect((await call(other, 'GET', `/me/garage/${vehicleId}`)).status).toBe(404);
  });
});

describe('the whole garage in one call (GET /me/garage/full)', () => {
  it("answers every vehicle's full garage, equal to the per-vehicle answers, and only the caller's own", async () => {
    const mine = await person('05');
    const stranger = await person('06');
    const ids: string[] = [];
    for (const [make, model] of [
      ['Hero', 'Splendor'],
      ['Honda', 'Activa'],
    ] as const) {
      const created = await call(mine, 'POST', '/me/vehicles', {
        type: '2W',
        fuel: 'petrol',
        make,
        model,
        year: 2022,
        odometerKm: 9000,
      });
      expect(created.status).toBe(201);
      ids.push(created.body.id as string);
    }
    const full = await call(mine, 'GET', '/me/garage/full');
    expect(full.status).toBe(200);
    const { vehicles } = GarageFullDto.parse(full.body);
    expect(vehicles.map((g) => g.vehicle.id).sort()).toEqual([...ids].sort());
    for (const g of vehicles) {
      const one = await call(mine, 'GET', `/me/garage/${g.vehicle.id}`);
      expect(GarageDto.parse(one.body)).toEqual(g);
    }
    // Another customer sees none of it; a signed-in customer with no vehicle gets an empty list, never 404.
    const theirs = GarageFullDto.parse((await call(stranger, 'GET', '/me/garage/full')).body);
    expect(theirs.vehicles).toEqual([]);
    expect((await call(stranger, 'GET', `/me/garage/${ids[0] ?? ''}`)).status).toBe(404);
  });

  it('says whether vehicle photos are on (admin switch garage.vehicle_photos_enabled, on by default)', async () => {
    const me = await person('07');
    const on = GarageFullDto.parse((await call(me, 'GET', '/me/garage/full')).body);
    expect(on.vehiclePhotos).toBe(true);
    await ctx.db
      .insert(s.settings)
      .values({ key: 'garage.vehicle_photos_enabled', cityId: null, value: false });
    const off = GarageFullDto.parse((await call(me, 'GET', '/me/garage/full')).body);
    expect(off.vehiclePhotos).toBe(false);
    await ctx.db
      .insert(s.settings)
      .values({ key: 'garage.vehicle_photos_enabled', cityId: null, value: true })
      .onConflictDoUpdate({ target: [s.settings.cityId, s.settings.key], set: { value: true } });
  });

  it('says whether the bay lamp is pulled by its cord (admin switch garage.bay_light_cord, on by default)', async () => {
    const me = await person('08');
    const on = GarageFullDto.parse((await call(me, 'GET', '/me/garage/full')).body);
    expect(on.bayLightCord).toBe(true);
    await ctx.db.insert(s.settings).values({ key: 'garage.bay_light_cord', cityId: null, value: false });
    const off = GarageFullDto.parse((await call(me, 'GET', '/me/garage/full')).body);
    expect(off.bayLightCord).toBe(false);
    // The photo switch is a separate row: turning the cord off leaves the photos on.
    expect(off.vehiclePhotos).toBe(true);
    await ctx.db
      .insert(s.settings)
      .values({ key: 'garage.bay_light_cord', cityId: null, value: true })
      .onConflictDoUpdate({ target: [s.settings.cityId, s.settings.key], set: { value: true } });
  });
});

describe('papers', () => {
  it('adds, edits with a version, refuses a stale one, and another customer cannot touch it', async () => {
    const created = await call(owner, 'POST', `/me/garage/${vehicleId}/papers`, paper());
    expect(created.status).toBe(201);
    const id = created.body.id as string;
    expect((await call(owner, 'POST', `/me/garage/${vehicleId}/papers`, paper())).status).toBe(409);
    expect((await call(other, 'POST', `/me/garage/${vehicleId}/papers`, paper({ kind: 'puc' }))).status).toBe(
      404,
    );
    expect(
      (await call(other, 'PATCH', `/me/garage/${vehicleId}/papers/${id}`, { version: 1, issuer: 'X' }))
        .status,
    ).toBe(404);
    const saved = await call(owner, 'PATCH', `/me/garage/${vehicleId}/papers/${id}`, {
      version: 1,
      validUntil: addDays(TODAY, 90),
    });
    expect(saved.status).toBe(200);
    expect(
      (await call(owner, 'PATCH', `/me/garage/${vehicleId}/papers/${id}`, { version: 1, issuer: 'Y' }))
        .status,
    ).toBe(409);
    expect((await call(other, 'DELETE', `/me/garage/${vehicleId}/papers/${id}?version=2`)).status).toBe(404);
    expect((await call(owner, 'DELETE', `/me/garage/${vehicleId}/papers/${id}?version=2`)).status).toBe(200);
  });

  it('refuses unknown fields and full numbers (no mass assignment, last four only)', async () => {
    expect(
      (
        await call(
          owner,
          'POST',
          `/me/garage/${vehicleId}/papers`,
          paper({ kind: 'rc', vehicleId: other.id }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await call(
          owner,
          'POST',
          `/me/garage/${vehicleId}/papers`,
          paper({ kind: 'rc', last4: 'CG04AB1234' }),
        )
      ).status,
    ).toBe(400);
    expect(
      (await call(owner, 'POST', `/me/garage/${vehicleId}/papers`, paper({ kind: 'nope' }))).status,
    ).toBe(400);
  });

  it('a paper photo without storage configured is 503 and a foreign paper is never reached', async () => {
    const created = await call(owner, 'POST', `/me/garage/${vehicleId}/papers`, paper({ kind: 'licence' }));
    const id = created.body.id as string;
    const res = await ctx.app.request(`/v1/me/garage/${vehicleId}/papers/${id}/photo`, {
      method: 'POST',
      headers: { Authorization: owner.headers.Authorization ?? '' },
    });
    expect([422, 503]).toContain(res.status);
    const res2 = await ctx.app.request(`/v1/garage-photos/00000000-0000-4000-8000-000000000000/thumb`);
    expect([404, 503]).toContain(res2.status);
  });
});

describe('checks, odometer, logs, flags', () => {
  it('records a part check and shows it; a bad part code is 422; another customer is 404', async () => {
    const ok = await call(owner, 'POST', `/me/garage/${vehicleId}/part-checks`, {
      partCode: 'tyre',
      measurementValue: 3.3,
    });
    expect(ok.status).toBe(201);
    expect(ok.body.lifeLeftPct).toBe(50);
    expect(
      (await call(owner, 'POST', `/me/garage/${vehicleId}/part-checks`, { partCode: 'nope', bucket: 'good' }))
        .status,
    ).toBe(422);
    expect(
      (await call(owner, 'POST', `/me/garage/${vehicleId}/part-checks`, { partCode: 'tyre' })).status,
    ).toBe(400);
    expect(
      (await call(other, 'POST', `/me/garage/${vehicleId}/part-checks`, { partCode: 'tyre', bucket: 'good' }))
        .status,
    ).toBe(404);
    const g = GarageDto.parse((await call(owner, 'GET', `/me/garage/${vehicleId}`)).body);
    expect(g.parts.find((p) => p.code === 'tyre')).toMatchObject({ source: 'owner', status: 'watch' });
    // The replace-at limit travels with the measurement (the card shows "replace at 1.6 mm").
    expect(g.parts.find((p) => p.code === 'tyre')?.measurement).toEqual({
      value: 3.3,
      unit: 'mm',
      limit: 1.6,
    });
  });

  it('a logged service with parts done resets those parts; a bad part code is refused (I1)', async () => {
    const bad = await call(owner, 'POST', `/me/garage/${vehicleId}/service-logs`, {
      date: TODAY,
      title: 'Oil change',
      partsDone: ['Engine Oil!'],
    });
    expect(bad.status).toBe(400);
    // Dated before the next test's entry, so that test still finds its own entry first in the history.
    const ok = await call(owner, 'POST', `/me/garage/${vehicleId}/service-logs`, {
      date: addDays(TODAY, -60),
      title: 'Chain and oil',
      partsDone: ['engine_oil'],
    });
    expect(ok.status).toBe(201);
    const g = GarageDto.parse((await call(owner, 'GET', `/me/garage/${vehicleId}`)).body);
    expect(g.parts.find((p) => p.code === 'engine_oil')).toMatchObject({ source: 'owner', bucket: 'good' });
  });

  it('odometer never goes down; service logs are listed in the history', async () => {
    expect((await call(owner, 'POST', `/me/garage/${vehicleId}/odometer`, { km: 14_500 })).status).toBe(201);
    expect((await call(owner, 'POST', `/me/garage/${vehicleId}/odometer`, { km: 14_000 })).status).toBe(422);
    const log = await call(owner, 'POST', `/me/garage/${vehicleId}/service-logs`, {
      date: addDays(TODAY, -30),
      km: 13_000,
      title: 'Oil change',
      labourPaise: 10_000,
    });
    expect(log.status).toBe(201);
    const g = GarageDto.parse((await call(owner, 'GET', `/me/garage/${vehicleId}`)).body);
    expect(g.history[0]).toMatchObject({
      title: 'Oil change',
      source: 'owner',
      totalPaise: 10_000,
      version: 1,
    });
    expect(g.vehicle.odometerAt).not.toBeNull();
    expect(Date.now() - Date.parse(g.vehicle.odometerAt ?? '')).toBeLessThan(60_000);
    expect(
      (await call(other, 'DELETE', `/me/garage/${vehicleId}/service-logs/${log.body.id as string}?version=1`))
        .status,
    ).toBe(404);
  });

  it('deletes only your own logged entry, with the version; a stale version is 409; never a MechDost job', async () => {
    const made = await call(owner, 'POST', `/me/garage/${vehicleId}/service-logs`, {
      date: addDays(TODAY, -3),
      title: 'Chain lube',
    });
    const id = made.body.id as string;
    const url = `/me/garage/${vehicleId}/service-logs/${id}`;
    expect((await call(owner, 'DELETE', `${url}?version=7`)).status).toBe(409);
    expect((await call(other, 'DELETE', `${url}?version=1`)).status).toBe(404);
    expect((await call(owner, 'DELETE', `${url}?version=1`)).status).toBe(200);
    const g = GarageDto.parse((await call(owner, 'GET', `/me/garage/${vehicleId}`)).body);
    expect(g.history.some((h) => h.id === `log:${id}`)).toBe(false);
    // Deleting twice is 404, and a "sr:" id (a MechDost job) is not a log id at all.
    expect((await call(owner, 'DELETE', `${url}?version=1`)).status).toBe(404);
    expect(
      (await call(owner, 'DELETE', `/me/garage/${vehicleId}/service-logs/sr:${id}?version=1`)).status,
    ).toBe(400);
  });

  it('a flag on a row that is not a workshop row is 404', async () => {
    expect(
      (
        await call(owner, 'POST', `/me/garage/${vehicleId}/flags`, {
          target: 'part_check',
          targetId: '00000000-0000-4000-8000-000000000000',
          reason: 'wrong_reading',
        })
      ).status,
    ).toBe(404);
  });
});

describe('reminders and preferences', () => {
  it('saves channels, snoozes and ticks off a reminder, and refuses a key that is not shown', async () => {
    const prefs = await call(owner, 'PUT', '/me/garage/reminder-prefs', {
      channels: ['in_app', 'email', 'whatsapp'],
      leadDaysOverride: null,
    });
    expect(prefs.status).toBe(200);
    expect(ReminderPrefsDto.parse(prefs.body).channels).toContain('whatsapp');
    expect(
      ReminderPrefsDto.parse((await call(owner, 'GET', '/me/garage/reminder-prefs')).body).version,
    ).toBeGreaterThan(0);
    expect(
      (await call(owner, 'PUT', '/me/garage/reminder-prefs', { channels: ['fax'], leadDaysOverride: null }))
        .status,
    ).toBe(400);
    await call(
      owner,
      'POST',
      `/me/garage/${vehicleId}/papers`,
      paper({ kind: 'puc', validUntil: addDays(TODAY, 3) }),
    );
    expect(
      (await call(owner, 'POST', `/me/garage/${vehicleId}/reminders/paper:puc/snooze`, { days: 2 })).status,
    ).toBe(200);
    expect((await call(owner, 'POST', `/me/garage/${vehicleId}/reminders/paper:puc/done`)).status).toBe(200);
    expect((await call(owner, 'POST', `/me/garage/${vehicleId}/reminders/paper:rc/done`)).status).toBe(404);
    expect((await call(other, 'POST', `/me/garage/${vehicleId}/reminders/paper:puc/done`)).status).toBe(404);
    expect(
      (await call(owner, 'POST', `/me/garage/${vehicleId}/reminders/paper:puc/snooze`, { days: 500 })).status,
    ).toBe(400);
  });
});

describe('workshop inspection route', () => {
  const body = { odometerKm: 14_500, checks: [{ partCode: 'tyre', measurementValue: 3 }] };
  const code = 'SR-RPR-2026-ABCDEF';

  it('needs sign-in and the permission; a customer is 403', async () => {
    expect((await call(null, 'POST', `/workshop/requests/${code}/inspection`, body)).status).toBe(401);
    expect((await call(owner, 'POST', `/workshop/requests/${code}/inspection`, body)).status).toBe(403);
  });

  it('a workshop that holds no such request gets 404, and a malformed code is 400', async () => {
    const [state] = await ctx.db
      .insert(s.states)
      .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
      .returning();
    const [city] = await ctx.db
      .insert(s.cities)
      .values({ stateId: state!.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' })
      .returning();
    await ctx.db.insert(s.pincodes).values({
      pincode: '492001',
      stateId: state!.id,
      cityId: city!.id,
      centroid: { lng: 81.6296, lat: 21.2514 },
    });
    const workshop = await createWorkshop(ctx.db, {
      scope: { all: true },
      approveScope: { all: true },
      staffUserId: owner.id,
      workshop: {
        slug: 'garage-api-workshop',
        name: 'Garage API Workshop',
        nameHi: 'गैराज एपीआई वर्कशॉप',
        addressLine: 'GE Road',
        addressLineHi: 'जीई रोड',
        area: 'Shankar Nagar',
        areaHi: 'शंकर नगर',
        pincode: '492001',
        lat: 21.2514,
        lng: 81.6296,
        phone: '+919811199999',
        vehicleTypes: ['2W'],
        evBasic: false,
        pickup: false,
        hours: { open: '09:00', close: '19:00', days: [1, 2, 3, 4, 5, 6] },
        gstin: null,
        locationVerified: true,
        published: true,
        menu: [
          {
            key: 'general_service',
            title: 'General service (2W)',
            titleHi: 'जनरल सर्विस (2W)',
            included: null,
            includedHi: null,
            lowPaise: 80_000,
            highPaise: 150_000,
            minMinutes: 120,
            maxMinutes: 180,
            vehicleType: '2W',
            active: true,
          },
        ],
      },
    });
    const mech = await person('03', { role: 'workshop_staff', workshopId: workshop.id });
    expect((await call(mech, 'POST', `/workshop/requests/${code}/inspection`, body)).status).toBe(404);
    expect((await call(mech, 'POST', `/workshop/requests/not-a-code/inspection`, body)).status).toBe(400);
  });
});

describe('AI consent', () => {
  it('is off until given, can be withdrawn, is per person and refuses extra fields', async () => {
    expect(GarageAiConsentDto.parse((await call(owner, 'GET', '/me/garage/ai-consent')).body).granted).toBe(
      false,
    );
    const on = await call(owner, 'PUT', '/me/garage/ai-consent', { granted: true });
    expect(on.status).toBe(200);
    expect(GarageAiConsentDto.parse(on.body)).toMatchObject({ granted: true, noticeVersion: '2026-11-29' });
    expect(GarageAiConsentDto.parse((await call(other, 'GET', '/me/garage/ai-consent')).body).granted).toBe(
      false,
    );
    expect(
      (await call(owner, 'PUT', '/me/garage/ai-consent', { granted: true, userId: other.id })).status,
    ).toBe(400);
    expect((await call(owner, 'PUT', '/me/garage/ai-consent', {})).status).toBe(400);
    const off = await call(owner, 'PUT', '/me/garage/ai-consent', { granted: false });
    expect(GarageAiConsentDto.parse(off.body).granted).toBe(false);
  });

  it('is what the AI records adapter asks before anything is read: withdrawal is effective at once', async () => {
    const records = createGarageRecords(ctx.db);
    expect('hasAiConsent' in records).toBe(true);
    const asked = (id: string) => records.hasAiConsent?.(id);
    const p = await person('04');
    expect(await asked(p.id)).toBe(false);
    await call(p, 'PUT', '/me/garage/ai-consent', { granted: true });
    expect(await asked(p.id)).toBe(true);
    await call(p, 'PUT', '/me/garage/ai-consent', { granted: false });
    expect(await asked(p.id)).toBe(false);
  });
});
