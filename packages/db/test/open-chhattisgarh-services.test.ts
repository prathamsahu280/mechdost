/**
 * Open Chhattisgarh, services and roadside (founder 2026-12-09: "they can only request a service if there is a workshop
 * nearby ... and for roadside if theres mechanics nearby"). A courier PIN may request a service only with a verified
 * workshop within the search radius, roadside only with an opted-in responder whose own radius covers the pin;
 * otherwise a friendly code and no stored request. A local PIN is unchanged; the admin switches restore today.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { defaultRsaSettings } from '@mechdost/shared/rsa';
import { istDateString } from '@mechdost/shared/time';
import {
  createRsaRequest,
  createServiceRequest,
  getRsaAvailability,
  saveRsaOptIn,
  saveRsaSettings,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { addWorkshop, seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;
const NEAR = '493001'; // about 5 km from the workshop
const FAR = '495001'; // Bilaspur, over 100 km away
const OUTSIDE = '110001';
let workshopSlug = '';
let n = 0;
let users = 0;

const svc = (over: Record<string, unknown> = {}) => {
  n += 1;
  return createServiceRequest(t(), {
    userId: f.customer,
    idempotencyKey: `open-cg-svc-key-${String(n).padStart(6, '0')}`,
    request: {
      workshopSlug,
      vehicleType: '2W',
      vehicleId: null,
      vehicle: 'Honda Activa 6G',
      serviceKeys: ['general_service'],
      concern: null,
      pincode: NEAR,
      lat: null,
      lng: null,
      preferredDate: istDateString(new Date()),
      preferredSlot: 'morning',
      pickup: false,
      ...over,
    } as never,
  });
};

async function rsa(pincode: string, lat: number, lng: number) {
  users += 1;
  const [u] = await db
    .insert(s.users)
    .values({ firebaseUid: `open-cg-rsa-${String(users)}`, phone: `+9198222${String(10000 + users)}` })
    .returning();
  n += 1;
  return createRsaRequest(t(), {
    userId: u!.id,
    idemKey: `open-cg-rsa-key-${String(n).padStart(6, '0')}`,
    request: { vehicleType: '2W', fuel: 'petrol', lat, lng, pincode },
  });
}

const setFlag = (key: string, value: boolean) =>
  db
    .insert(s.settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: [s.settings.cityId, s.settings.key], set: { value } });

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  f = await seedServiceFixture(db);
  const [state] = await db.select().from(s.states);
  await db.insert(s.pincodes).values(
    [
      [NEAR, 21.3, 81.63],
      [FAR, 22.08, 82.15],
    ].map(([pincode, lat, lng]) => ({
      pincode: pincode as string,
      stateId: state!.id,
      cityId: null,
      fulfilmentCityId: f.raipur,
      servedMode: 'remote',
      locality: 'Raipur',
      localityHi: 'रायपुर',
      centroid: { lng: lng as number, lat: lat as number },
      source: 'seed',
    })),
  );
  const w = await addWorkshop(db, f, { name: 'Main Garage' });
  workshopSlug = w.slug;
  await saveRsaOptIn(t(), {
    workshopIds: [w.id],
    workshopId: w.id,
    staffUserId: f.staff,
    optIn: {
      enabled: true,
      radiusKm: 10,
      vehicleTypes: ['2W', '4W'],
      problemTypes: ['flat_tyre', 'unknown'],
      towing: false,
      version: 0,
    },
  });
  await saveRsaSettings(t(), {
    cityId: f.raipur,
    staffUserId: f.staff,
    settings: { ...defaultRsaSettings(), enabled: true, pincodes: ['492001'], version: 0 },
  });
});

afterAll(async () => {
  await client.close();
});

describe('service requests from a courier PIN', () => {
  it('are allowed with a workshop nearby and belong to the workshop city', async () => {
    const r = await svc();
    expect(r.code).toMatch(/^SR-RPR-/);
    const [row] = await db.select().from(s.serviceRequests).where(eq(s.serviceRequests.code, r.code));
    expect(row).toMatchObject({ cityId: f.raipur });
  });

  it('"Let MechDost choose" also needs a workshop nearby', async () => {
    const ok = await svc({ workshopSlug: null, serviceKeys: [], concern: 'Strange noise' });
    expect(ok.status).toBeTruthy();
    await expect(
      svc({ workshopSlug: null, serviceKeys: [], concern: 'Noise', pincode: FAR }),
    ).rejects.toMatchObject({
      code: 'SERVICE_NO_WORKSHOP_NEARBY',
    });
  });

  it('are refused with the friendly code and store nothing when no workshop is near', async () => {
    const before = await db.$count(s.serviceRequests);
    await expect(svc({ pincode: FAR })).rejects.toMatchObject({ code: 'SERVICE_NO_WORKSHOP_NEARBY' });
    expect(await db.$count(s.serviceRequests)).toBe(before);
  });

  it('are refused outside Chhattisgarh and when the admin switch is off', async () => {
    await expect(svc({ pincode: OUTSIDE })).rejects.toMatchObject({ code: 'PINCODE_NOT_SERVED' });
    await setFlag('service.remote_pincodes_enabled', false);
    await expect(svc()).rejects.toMatchObject({ code: 'PINCODE_NOT_SERVED' });
    await setFlag('service.remote_pincodes_enabled', true);
  });

  it('leave a local PIN exactly as it was', async () => {
    const r = await svc({ pincode: '492001' });
    expect(r.code).toMatch(/^SR-RPR-/);
  });
});

describe('roadside from a courier PIN', () => {
  // The older rule (founder 2026-12-09) applies with `roadside.open_all_state` off; the open state has its own test file.
  beforeAll(async () => {
    await setFlag('roadside.open_all_state', false);
  });
  afterAll(async () => {
    await db.execute(sql`delete from settings where key = 'roadside.open_all_state'`);
  });

  it('reports availability: open with a responder in reach, honest message without one', async () => {
    const near = await getRsaAvailability(t(), { pincode: NEAR });
    expect(near).toMatchObject({ available: true, reason: null, cityCode: 'RPR' });
    expect(near.centroid).toEqual({ lat: 21.3, lng: 81.63 });
    expect(await getRsaAvailability(t(), { pincode: FAR })).toMatchObject({
      available: false,
      reason: 'RSA_NO_RESPONDER_NEARBY',
    });
    expect(await getRsaAvailability(t(), { pincode: OUTSIDE })).toMatchObject({
      available: false,
      reason: 'RSA_OUT_OF_AREA',
    });
  });

  it('creates a request when a responder covers the pin, and refuses otherwise', async () => {
    const ok = await rsa(NEAR, 21.29, 81.63);
    expect(ok.status).toBe('awaiting_payment');
    await expect(rsa(FAR, 22.08, 82.15)).rejects.toMatchObject({ code: 'RSA_NO_RESPONDER_NEARBY' });
    // A pin far from its PIN code's centre is refused (abuse guard), even with a responder there.
    await expect(rsa(NEAR, 21.2514, 81.6296 + 0.4)).rejects.toMatchObject({
      code: 'RSA_NO_RESPONDER_NEARBY',
    });
    await expect(rsa(OUTSIDE, 21.29, 81.63)).rejects.toMatchObject({ code: 'PINCODE_NOT_SERVED' });
  });

  it('the admin switch off restores today', async () => {
    await setFlag('roadside.remote_pincodes_enabled', false);
    await expect(rsa(NEAR, 21.29, 81.63)).rejects.toMatchObject({ code: 'PINCODE_NOT_SERVED' });
    expect(await getRsaAvailability(t(), { pincode: NEAR })).toMatchObject({
      available: false,
      reason: 'RSA_OUT_OF_AREA',
    });
    await db.execute(sql`delete from settings where key = 'roadside.remote_pincodes_enabled'`);
  });
});
