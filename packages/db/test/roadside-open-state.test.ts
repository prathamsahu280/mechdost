/**
 * Roadside from any Chhattisgarh PIN, staff route it (founder 2026-12-10: "All of Chhattisgarh, admin routes"; supersedes
 * the 2026-12-09 "only where responders are nearby" for roadside). Behind `roadside.open_all_state` (default on, per city
 * with a global fallback). Covers: availability (local PIN unchanged, remote PIN open, off = older rule, non-CG PIN out
 * of area, city roadside off), a routed request (created, staff alerted, no offer), staff routing to a faraway workshop
 * and to a mechanic, accept, decline and timeout back to staff, cancel with the refund of the advance, and the
 * unassigned-reminder sweep (threshold, dedupe, per-row isolation).
 */
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { defaultRsaSettings } from '@mechdost/shared/rsa';
import { OPERATIONAL_SETTINGS } from '@mechdost/shared/settings';
import { loadKeyring } from '../src/crypto';
import {
  acceptRsaOffer,
  alertUnassignedRsa,
  applyRazorpayPayment,
  cancelRsaByStaff,
  createRsaRequest,
  declineRsaOffer,
  expireDueRsaOffers,
  getRsaAvailability,
  grantRole,
  openPaymentForRsa,
  payableRsaOfUser,
  recordRsaRazorpayOrder,
  saveMechanicRsaProfile,
  saveRsaOptIn,
  saveRsaSettings,
  sendRsaOffer,
  suggestRsaResponders,
  syncRbacCatalogue,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { addWorkshop, seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;
const ALL = { all: true as const };
const key = () => randomBytes(32).toString('base64');
const keyring = loadKeyring({
  DATA_ENCRYPTION_KEYS: `k1:${key()}`,
  DATA_ENCRYPTION_KEY_ID: 'k1',
  DATA_INDEX_KEY: key(),
});
const LOCAL = '492001';
const DURG = '490001'; // about 35 km from the workshop, outside its 10 km radius
const OUTSIDE = '110001';
const DURG_AT = { lat: 21.19, lng: 81.28 };
let workshop: { id: string; slug: string };
let ops: string;
let n = 0;
let payN = 0;

const setFlag = (k: string, value: boolean | number) =>
  db
    .insert(s.settings)
    .values({ key: k, value })
    .onConflictDoUpdate({ target: [s.settings.cityId, s.settings.key], set: { value } });
const clearFlag = (k: string) => db.execute(sql`delete from settings where key = ${k}`);

async function newUser(tag: string): Promise<string> {
  n += 1;
  const [u] = await db
    .insert(s.users)
    .values({ firebaseUid: `os-${tag}-${String(n)}`, phone: `+9198555${String(10000 + n)}`, name: tag })
    .returning();
  return u!.id;
}

/** A paid request from a PIN, now `requested`. */
async function live(pincode = DURG, at = DURG_AT) {
  const userId = await newUser('rider');
  n += 1;
  const r = await createRsaRequest(t(), {
    userId,
    idemKey: `os-key-${String(n).padStart(6, '0')}`,
    request: { vehicleType: '2W', fuel: 'petrol', lat: at.lat, lng: at.lng, pincode },
  });
  const due = await payableRsaOfUser(t(), { userId, code: r.code, purpose: 'rsa_advance' });
  const o =
    (await openPaymentForRsa(t(), due.requestId, 'rsa_advance')) ??
    (await recordRsaRazorpayOrder(t(), {
      requestId: due.requestId,
      purpose: 'rsa_advance',
      providerOrderId: `order_os_${String((payN += 1)).padStart(6, '0')}`,
      amountPaise: due.amountPaise,
    }));
  await applyRazorpayPayment(t(), {
    providerOrderId: o.providerOrderId,
    providerPaymentId: `pay_os_${String((payN += 1)).padStart(5, '0')}`,
    status: 'captured',
    amountPaise: o.amountPaise,
    currency: 'INR',
    method: 'upi',
  });
  return r.code;
}
const row = async (code: string) =>
  (await db.select().from(s.rsaRequests).where(eq(s.rsaRequests.code, code)))[0]!;
const offersOf = async (code: string) =>
  db
    .select()
    .from(s.rsaOffers)
    .where(eq(s.rsaOffers.requestId, (await row(code)).id));
const bells = async (code: string) =>
  (await db.select().from(s.notifications).where(eq(s.notifications.kind, 'staff.rsa_needs_routing'))).filter(
    (x) => JSON.stringify(x).includes(code),
  );

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  f = await seedServiceFixture(db);
  const [state] = await db.select().from(s.states);
  // The seeded Durg PIN, made a courier (remote) PIN of Raipur with a known centre.
  await db
    .update(s.pincodes)
    .set({
      stateId: state!.id,
      cityId: null,
      fulfilmentCityId: f.raipur,
      servedMode: 'remote',
      district: 'Durg',
      active: true,
      centroid: { lng: DURG_AT.lng, lat: DURG_AT.lat },
    })
    .where(eq(s.pincodes.pincode, DURG));
  workshop = await addWorkshop(db, f, { name: 'Main Garage' });
  await saveRsaOptIn(t(), {
    workshopIds: [workshop.id],
    workshopId: workshop.id,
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
    settings: { ...defaultRsaSettings(), enabled: true, pincodes: [LOCAL], version: 0 },
  });
  await syncRbacCatalogue(t());
  const [o] = await db
    .insert(s.users)
    .values({ firebaseUid: 'os-ops', phone: '+919855599001', name: 'Dispatcher', language: 'en' })
    .returning();
  ops = o!.id;
  await grantRole(t(), { userId: ops, role: 'ops_manager', cityId: null, grantedBy: null });
});

afterAll(async () => {
  await client.close();
});

describe('availability', () => {
  it('a local PIN is unchanged and a remote PIN is open with the fulfilment city settings', async () => {
    const local = await getRsaAvailability(t(), { pincode: LOCAL });
    expect(local).toMatchObject({ available: true, reason: null, cityCode: 'RPR' });
    const durg = await getRsaAvailability(t(), { pincode: DURG });
    expect(durg).toMatchObject({ available: true, reason: null, cityCode: 'RPR' });
    expect(durg.vehicleTypes).toEqual(local.vehicleTypes);
    expect(durg.advancePaise).toEqual(local.advancePaise);
    expect(durg.centroid).toEqual(DURG_AT);
  });

  it('off gives the older rule, a non-CG PIN is out of area, a city with roadside off is not available', async () => {
    await setFlag('roadside.open_all_state', false);
    expect(await getRsaAvailability(t(), { pincode: DURG })).toMatchObject({
      available: false,
      reason: 'RSA_NO_RESPONDER_NEARBY',
    });
    expect(await getRsaAvailability(t(), { pincode: LOCAL })).toMatchObject({ available: true });
    await clearFlag('roadside.open_all_state');
    expect(await getRsaAvailability(t(), { pincode: OUTSIDE })).toMatchObject({
      available: false,
      reason: 'RSA_OUT_OF_AREA',
    });
    await saveRsaSettings(t(), {
      cityId: f.raipur,
      staffUserId: f.staff,
      settings: { ...defaultRsaSettings(), enabled: false, pincodes: [LOCAL], version: 1 },
    });
    expect(await getRsaAvailability(t(), { pincode: DURG })).toMatchObject({
      available: false,
      reason: 'RSA_NOT_AVAILABLE',
    });
    await saveRsaSettings(t(), {
      cityId: f.raipur,
      staffUserId: f.staff,
      settings: { ...defaultRsaSettings(), enabled: true, pincodes: [LOCAL], version: 2 },
    });
  });

  it('a pin far from its PIN code centre is refused with the location code', async () => {
    const userId = await newUser('far');
    await expect(
      createRsaRequest(t(), {
        userId,
        idemKey: 'os-far-key-000001',
        request: { vehicleType: '2W', fuel: 'petrol', lat: 21.19, lng: 81.9, pincode: DURG },
      }),
    ).rejects.toMatchObject({ code: 'RSA_LOCATION_OUTSIDE' });
  });
});

describe('a routed request', () => {
  it('is created, alerts staff, makes no offer, and staff can route it to a faraway workshop', async () => {
    const code = await live();
    const r = await row(code);
    expect(r.status).toBe('requested');
    expect(r.cityId).toBe(f.raipur);
    expect(await offersOf(code)).toHaveLength(0);
    expect((await bells(code)).filter((x) => x.userId === ops).length).toBeGreaterThanOrEqual(1);
    const sug = await suggestRsaResponders(t(), ALL, code);
    expect(sug.map((x) => x.workshopId)).toContain(workshop.id);
    await sendRsaOffer(t(), {
      scope: ALL,
      code,
      workshopId: workshop.id,
      expectedVersion: r.version,
      staffUserId: f.staff,
    });
    await acceptRsaOffer(t(), {
      workshopIds: [workshop.id],
      mechanicIds: [],
      code,
      staffUserId: f.staff,
      keyring,
    });
    expect((await row(code)).status).toBe('accepted');
  });

  it('routes to a mechanic only with the switch on', async () => {
    await setFlag('roadside.mechanics_enabled', true);
    const mUser = await newUser('mistri');
    n += 1;
    const [a] = await db
      .insert(s.partnerApplications)
      .values({
        code: `PA-RPR-2026-O${String(n).padStart(5, '0')}`,
        kind: 'mechanic',
        name: 'Mistri',
        phone: `+9198666${String(10000 + n)}`,
        pincode: LOCAL,
        status: 'approved',
        standing: 'approved',
        applicantUserId: mUser,
        applicantClaimedAt: new Date(),
        consentAt: new Date(),
      })
      .returning();
    await saveMechanicRsaProfile(t(), {
      userId: mUser,
      applicationId: a!.id,
      profile: {
        enabled: true,
        availableNow: true,
        vehicleTypes: ['2W'],
        problemTypes: ['flat_tyre', 'unknown'],
        version: 0,
      },
    });
    await setFlag('roadside.mechanics_enabled', false);
    const code = await live();
    expect((await suggestRsaResponders(t(), ALL, code)).map((x) => x.kind)).not.toContain('mechanic');
    await setFlag('roadside.mechanics_enabled', true);
    expect((await suggestRsaResponders(t(), ALL, code)).map((x) => x.mechanicId)).toContain(a!.id);
    await sendRsaOffer(t(), {
      scope: ALL,
      code,
      mechanicId: a!.id,
      expectedVersion: (await row(code)).version,
      staffUserId: f.staff,
    });
    await acceptRsaOffer(t(), {
      workshopIds: [],
      mechanicIds: [a!.id],
      code,
      staffUserId: mUser,
      keyring,
    });
    expect((await row(code)).status).toBe('accepted');
    await clearFlag('roadside.mechanics_enabled');
  });

  it('a decline and a timeout go back to staff, and a cancel refunds the advance', async () => {
    const code = await live();
    await sendRsaOffer(t(), {
      scope: ALL,
      code,
      workshopId: workshop.id,
      expectedVersion: (await row(code)).version,
      staffUserId: f.staff,
    });
    await declineRsaOffer(t(), {
      workshopIds: [workshop.id],
      mechanicIds: [],
      code,
      staffUserId: f.staff,
      reasonCode: 'busy',
    });
    expect((await row(code)).status).toBe('requested');
    // The only workshop declined: nobody left to suggest, staff can cancel with the refund.
    expect(await suggestRsaResponders(t(), ALL, code)).toHaveLength(0);
    const { refundId } = await cancelRsaByStaff(t(), {
      scope: ALL,
      code,
      reasonCode: 'other',
      expectedVersion: (await row(code)).version,
      staffUserId: f.staff,
    });
    expect(refundId).not.toBeNull();
    expect((await row(code)).status).toBe('cancelled');

    const code2 = await live();
    await sendRsaOffer(t(), {
      scope: ALL,
      code: code2,
      workshopId: workshop.id,
      expectedVersion: (await row(code2)).version,
      staffUserId: f.staff,
    });
    await db
      .update(s.rsaOffers)
      .set({ expiresAt: new Date(Date.now() + 500), offeredAt: new Date(Date.now() - 60_000) })
      .where(eq(s.rsaOffers.requestId, (await row(code2)).id));
    await new Promise((r) => setTimeout(r, 700));
    expect((await expireDueRsaOffers(t())).expired).toBeGreaterThanOrEqual(1);
    expect((await row(code2)).status).toBe('requested');
  });
});

describe('the unassigned reminder sweep', () => {
  // The touch trigger stamps `updated_at` on every update, so it is switched off for the backdating only.
  const age = async (code: string, minutes: number) => {
    await db.execute(sql`alter table rsa_requests disable trigger user`);
    await db.execute(
      sql`update rsa_requests set updated_at = now() - make_interval(mins => ${minutes}) where code = ${code}`,
    );
    await db.execute(sql`alter table rsa_requests enable trigger user`);
  };
  const reminders = async (code: string) =>
    (await bells(code)).filter((x) => x.userId === ops && JSON.stringify(x).includes('unassigned'));

  it('alerts once after the wait, never before, never cancels, and respects the setting', async () => {
    const code = await live();
    await age(code, 20);
    await alertUnassignedRsa(t());
    expect(await reminders(code)).toHaveLength(0);
    await age(code, 50);
    const first = await alertUnassignedRsa(t());
    expect(first.alerted).toBeGreaterThanOrEqual(1);
    expect(await reminders(code)).toHaveLength(1);
    await alertUnassignedRsa(t());
    expect(await reminders(code)).toHaveLength(1);
    expect((await row(code)).status).toBe('requested');
    // A shorter wait set by admin applies.
    const code2 = await live();
    await age(code2, 20);
    await setFlag('roadside.unassigned_alert_minutes', 10);
    await alertUnassignedRsa(t());
    expect(await reminders(code2)).toHaveLength(1);
    await clearFlag('roadside.unassigned_alert_minutes');
  });

  it('one bad row never blocks the rest', async () => {
    await age(await live(), 60);
    await age(await live(), 61);
    const real = db.transaction.bind(db);
    let calls = 0;
    const wrapped = new Proxy(db, {
      get(target, prop, recv) {
        if (prop === 'transaction')
          return (...args: Parameters<typeof real>) => {
            calls += 1;
            if (calls === 1) return Promise.reject(new Error('boom'));
            return real(...args);
          };
        return Reflect.get(target, prop, recv) as unknown;
      },
    });
    const res = await alertUnassignedRsa(wrapped);
    expect(res.failed).toHaveLength(1);
    expect(res.alerted).toBe(1);
  });
});

describe('the settings', () => {
  it('are registered with defaults', () => {
    expect(OPERATIONAL_SETTINGS['roadside.open_all_state']).toMatchObject({ kind: 'boolean', default: true });
    expect(OPERATIONAL_SETTINGS['roadside.unassigned_alert_minutes']).toMatchObject({ default: 45 });
  });
});
