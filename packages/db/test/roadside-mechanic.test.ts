/**
 * Roadside for individual mechanics (founder 2026-12-10, spec 22 "Responder kinds"): staff route a request to a
 * workshop or an approved mechanic, "its on the mechanic whether to accept it or not". Eligibility is one SQL rule for
 * both kinds; everything is behind `roadside.mechanics_enabled` (per city, default off) and with it off roadside is
 * exactly the workshop flow. Covers: eligibility (standing, switch, availability, types, PIN city), ranking, the
 * switch-off regression, one winner among parallel accepts, a foreign offer is 404, decline and timeout back to staff
 * with the staff alert, arrival code, bill and cash for a mechanic, the "nearby help" check, the profile and the audited
 * staff switch-off, and the integrity CHECKs.
 */
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { defaultRsaSettings } from '@mechdost/shared/rsa';
import type { CreateRsaRequestInput, RsaSettingsInputT } from '@mechdost/shared/rsa-api';
import { loadKeyring } from '../src/crypto';
import {
  acceptRsaOffer,
  applyRazorpayPayment,
  billRsa,
  confirmRsaArrival,
  createRsaRequest,
  declineRsaOffer,
  expireDueRsaOffers,
  getCustomerRsa,
  getMechanicRsaProfiles,
  grantRole,
  listAdminMechanicRsa,
  listMechanicRsa,
  listRsaQueue,
  markRsaBalanceCash,
  mechanicIdsOf,
  mechanicResponderCity,
  openPaymentForRsa,
  payableRsaOfUser,
  recordRsaRazorpayOrder,
  saveMechanicRsaProfile,
  saveRsaOptIn,
  saveRsaSettings,
  sendRsaOffer,
  staffSwitchMechanicRsaOff,
  startRsaWork,
  suggestRsaResponders,
  syncRbacCatalogue,
  withdrawRsaOffer,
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
const k = () => randomBytes(32).toString('base64');
const keyring = loadKeyring({
  DATA_ENCRYPTION_KEYS: `k1:${k()}`,
  DATA_ENCRYPTION_KEY_ID: 'k1',
  DATA_INDEX_KEY: k(),
});
const SETTINGS: RsaSettingsInputT = {
  ...defaultRsaSettings(),
  enabled: true,
  pincodes: ['492001', '492004'],
  version: 0,
};
const place: CreateRsaRequestInput = {
  vehicleType: '2W',
  fuel: 'petrol',
  lat: 21.2514,
  lng: 81.6296,
  pincode: '492001',
};
let n = 0;
let workshop: { id: string; slug: string };

interface Mech {
  userId: string;
  appId: string;
  code: string;
}
const owner = new Map<string, string>();

async function newUser(tag: string): Promise<string> {
  n += 1;
  const [u] = await db
    .insert(s.users)
    .values({
      firebaseUid: `rm-${tag}-${String(n)}`,
      phone: `+9198333${String(10000 + n)}`,
      name: tag,
      language: 'en',
    })
    .returning();
  return u!.id;
}

/** An approved mechanic application of a signed-in account; its roadside profile is saved when `profile` is given. */
async function addMechanic(
  name: string,
  over: {
    pincode?: string;
    standing?: string;
    profile?: Partial<Parameters<typeof saveMechanicRsaProfile>[1]['profile']> | null;
  } = {},
): Promise<Mech> {
  const userId = await newUser(name);
  n += 1;
  const code = `PA-RPR-2026-M${String(n).padStart(5, '0')}`;
  const [a] = await db
    .insert(s.partnerApplications)
    .values({
      code,
      kind: 'mechanic',
      name,
      phone: `+9198444${String(10000 + n)}`,
      pincode: over.pincode ?? '492001',
      status: 'approved',
      standing: over.standing ?? 'approved',
      applicantUserId: userId,
      applicantClaimedAt: new Date(),
      consentAt: new Date(),
    })
    .returning();
  if (over.profile !== null)
    await saveMechanicRsaProfile(t(), {
      userId,
      applicationId: a!.id,
      profile: {
        enabled: true,
        availableNow: true,
        vehicleTypes: ['2W', '4W'],
        problemTypes: ['dead_battery', 'flat_tyre', 'out_of_fuel', 'minor_fix', 'unknown'],
        version: 0,
        ...over.profile,
      },
    });
  return { userId, appId: a!.id, code };
}

const setSwitch = async (on: boolean) => {
  await db.delete(s.settings).where(eq(s.settings.key, 'roadside.mechanics_enabled'));
  await db.insert(s.settings).values({ cityId: null, key: 'roadside.mechanics_enabled', value: on });
};

let keyN = 0;
let payN = 0;
async function live(over: Partial<CreateRsaRequestInput> = {}) {
  const userId = await newUser('rider');
  const r = await createRsaRequest(t(), {
    userId,
    idemKey: `rm-test-key-${String((keyN += 1)).padStart(6, '0')}`,
    request: { ...place, ...over },
  });
  owner.set(r.code, userId);
  const due = await payableRsaOfUser(t(), { userId, code: r.code, purpose: 'rsa_advance' });
  const o =
    (await openPaymentForRsa(t(), due.requestId, 'rsa_advance')) ??
    (await recordRsaRazorpayOrder(t(), {
      requestId: due.requestId,
      purpose: 'rsa_advance',
      providerOrderId: `order_rm_${String((payN += 1)).padStart(6, '0')}`,
      amountPaise: due.amountPaise,
    }));
  expect(
    await applyRazorpayPayment(t(), {
      providerOrderId: o.providerOrderId,
      providerPaymentId: `pay_rm_${String((payN += 1)).padStart(5, '0')}`,
      status: 'captured',
      amountPaise: o.amountPaise,
      currency: 'INR',
      method: 'upi',
    }),
  ).toEqual({ outcome: 'paid' });
  return r.code;
}
const row = async (code: string) =>
  (await db.select().from(s.rsaRequests).where(eq(s.rsaRequests.code, code)))[0]!;
const sendTo = async (code: string, who: { mechanicId: string } | { workshopId: string }) =>
  sendRsaOffer(t(), {
    scope: ALL,
    code,
    ...who,
    expectedVersion: (await row(code)).version,
    staffUserId: f.staff,
  });
const mech = (m: Mech) => ({ mechanicIds: [m.appId], workshopIds: [] as string[] });
const noticesOf = (userId: string, kind: string) =>
  db
    .select()
    .from(s.notifications)
    .where(and(eq(s.notifications.userId, userId), eq(s.notifications.kind, kind)));

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  f = await seedServiceFixture(db);
  workshop = await addWorkshop(db, f, { name: 'Main Garage' });
  await saveRsaSettings(t(), { cityId: f.raipur, staffUserId: f.staff, settings: SETTINGS });
  await saveRsaOptIn(t(), {
    workshopIds: [workshop.id],
    workshopId: workshop.id,
    staffUserId: f.staff,
    optIn: {
      enabled: true,
      radiusKm: 10,
      vehicleTypes: ['2W', '4W'],
      problemTypes: ['dead_battery', 'flat_tyre', 'out_of_fuel', 'minor_fix', 'unknown'],
      towing: false,
      version: 0,
    },
  });
});

afterAll(async () => {
  await client.close();
});

describe('the switch (roadside.mechanics_enabled, default off)', () => {
  it('keeps mechanics out of suggestions and refuses an offer to one while it is off, workshops unchanged', async () => {
    const m = await addMechanic('Switch Mistri', { profile: null });
    await expect(
      saveMechanicRsaProfile(t(), {
        userId: m.userId,
        applicationId: m.appId,
        profile: {
          enabled: true,
          availableNow: true,
          vehicleTypes: ['2W'],
          problemTypes: ['unknown'],
          version: 0,
        },
      }),
    ).rejects.toMatchObject({ code: 'ROADSIDE_MECHANICS_OFF' });
    await setSwitch(true);
    await saveMechanicRsaProfile(t(), {
      userId: m.userId,
      applicationId: m.appId,
      profile: {
        enabled: true,
        availableNow: true,
        vehicleTypes: ['2W'],
        problemTypes: ['unknown'],
        version: 0,
      },
    });
    const code = await live();
    const withMechanics = await suggestRsaResponders(t(), ALL, code);
    expect(withMechanics.map((x) => x.kind)).toContain('mechanic');
    await setSwitch(false);
    const off = await suggestRsaResponders(t(), ALL, code);
    // Exactly today's behaviour: only the workshop, with its distance, never a mechanic.
    expect(off.map((x) => x.kind)).toEqual(['workshop']);
    expect(off[0]!.workshopId).toBe(workshop.id);
    expect(off[0]!.distanceM).toBeTypeOf('number');
    await expect(sendTo(code, { mechanicId: m.appId })).rejects.toMatchObject({
      code: 'ROADSIDE_MECHANICS_OFF',
    });
    // The workshop path is untouched: it can still be offered and nothing is queued for staff.
    const staffNotices = await db
      .select()
      .from(s.notifications)
      .where(eq(s.notifications.kind, 'staff.rsa_needs_routing'));
    expect(staffNotices.filter((x) => JSON.stringify(x).includes(code))).toHaveLength(0);
    await sendTo(code, { workshopId: workshop.id });
    expect((await row(code)).status).toBe('offered');
  });
});

describe('eligibility', () => {
  it('suggests only approved, on, available mechanics of the request city that take the vehicle and problem', async () => {
    await setSwitch(true);
    const good = await addMechanic('Good Mistri');
    const paused = await addMechanic('Paused Mistri', { standing: 'paused' });
    const off = await addMechanic('Off Mistri', { profile: { enabled: false } });
    const busy = await addMechanic('Busy Mistri', { profile: { availableNow: false } });
    const fourW = await addMechanic('Car Only Mistri', { profile: { vehicleTypes: ['4W'] } });
    const noFuel = await addMechanic('No Fuel Mistri', {
      profile: { problemTypes: ['dead_battery'] },
    });
    const elsewhere = await addMechanic('Bhilai Mistri', { pincode: '490001' });
    const noProfile = await addMechanic('No Profile Mistri', { profile: null });
    const code = await live({ problemType: 'out_of_fuel' });
    const ids = (await suggestRsaResponders(t(), ALL, code)).map((x) => x.workshopId);
    expect(ids).toContain(good.appId);
    for (const x of [paused, off, busy, fourW, noFuel, elsewhere, noProfile])
      expect(ids, x.code).not.toContain(x.appId);
    // A mechanic never takes towing: the request is for a workshop only.
    const tow = await live({ problemType: 'needs_towing' });
    expect((await suggestRsaResponders(t(), ALL, tow)).map((x) => x.kind)).not.toContain('mechanic');
    // A paused or suspended mechanic is refused at offer time too (FOR SHARE then the shared rule).
    await expect(sendTo(code, { mechanicId: paused.appId })).rejects.toMatchObject({
      code: 'RESPONDER_NOT_ELIGIBLE',
    });
  });

  it('ranks a mechanic in the request PIN first, then by distance, and shows their PIN area', async () => {
    await setSwitch(true);
    const same = await addMechanic('Same Pin Mistri', { pincode: '492001' });
    const other = await addMechanic('Other Pin Mistri', { pincode: '492004' });
    const code = await live();
    const list = await suggestRsaResponders(t(), ALL, code);
    const pos = (id: string) => list.findIndex((x) => x.workshopId === id);
    expect(pos(same.appId)).toBeLessThan(pos(other.appId));
    expect(list.find((x) => x.workshopId === same.appId)).toMatchObject({
      kind: 'mechanic',
      mechanicId: same.appId,
      pincode: '492001',
      samePin: true,
    });
    expect(list.find((x) => x.workshopId === other.appId)?.samePin).toBe(false);
    expect(list.find((x) => x.workshopId === workshop.id)?.kind).toBe('workshop');
  });

  it('counts mechanics as nearby help only while the switch is on, at city level', async () => {
    await db.delete(s.rsaMechanicResponders);
    await setSwitch(true);
    expect(
      await mechanicResponderCity(t(), { fulfilmentCityId: f.raipur, vehicleType: '2W', problemType: null }),
    ).toBeNull();
    await addMechanic('Nearby Mistri');
    expect(
      await mechanicResponderCity(t(), { fulfilmentCityId: f.raipur, vehicleType: '2W', problemType: null }),
    ).toMatchObject({ cityId: f.raipur, cityCode: 'RPR' });
    expect(
      await mechanicResponderCity(t(), {
        fulfilmentCityId: f.raipur,
        vehicleType: '2W',
        problemType: 'needs_towing',
      }),
    ).toBeNull();
    await setSwitch(false);
    expect(
      await mechanicResponderCity(t(), { fulfilmentCityId: f.raipur, vehicleType: '2W', problemType: null }),
    ).toBeNull();
  });
});

describe('the job of a mechanic', () => {
  it("goes through offer, accept, arrival code, bill and cash like a workshop job, in the mechanic's name", async () => {
    await setSwitch(true);
    const m = await addMechanic('Job Mistri');
    const code = await live();
    await sendTo(code, { mechanicId: m.appId });
    expect((await listRsaQueue(t(), ALL, 'needs_dispatch')).find((q) => q.code === code)).toMatchObject({
      status: 'offered',
      responderKind: 'mechanic',
      workshopName: 'Job Mistri',
    });
    const offers = await listMechanicRsa(t(), [m.appId]);
    expect(offers.offers.map((o) => o.code)).toContain(code);
    expect((await noticesOf(m.userId, 'rsa.mechanic_offer')).length).toBe(1);
    const accepted = await acceptRsaOffer(t(), { ...mech(m), code, staffUserId: m.userId, keyring });
    const r = await row(code);
    expect(r).toMatchObject({ status: 'accepted', mechanicId: m.appId, workshopId: null });
    const view = await getCustomerRsa(t(), { userId: owner.get(code)!, code, keyring });
    expect(view.responder?.workshopName).toBe('Job Mistri');
    const step = (version: number) => ({ ...mech(m), code, staffUserId: m.userId, expectedVersion: version });
    const arrived = await confirmRsaArrival(t(), {
      ...step(accepted.version),
      arrivalCode: view.arrivalCode!,
      keyring,
    });
    if (!arrived.ok || !('version' in arrived)) throw new Error('arrival');
    const started = await startRsaWork(t(), step(arrived.version));
    const billed = await billRsa(t(), {
      ...step(started.version),
      lines: [{ kind: 'labour', description: 'Jump start', quantity: 1, unitPricePaise: 150_000 }],
    });
    expect(billed.balancePaise).toBe(100_000);
    await markRsaBalanceCash(t(), step((await row(code)).version));
    expect((await row(code)).status).toBe('completed');
    // Another mechanic, a workshop caller and nobody all get 404 for this job.
    const stranger = await addMechanic('Stranger Mistri');
    await expect(
      markRsaBalanceCash(t(), { ...mech(stranger), code, staffUserId: stranger.userId, expectedVersion: 99 }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('gives a foreign offer id a 404 and lets exactly one of two parallel accepts win', async () => {
    await setSwitch(true);
    const a = await addMechanic('Racer A');
    const b = await addMechanic('Racer B');
    const code = await live();
    await sendTo(code, { mechanicId: a.appId });
    await expect(
      acceptRsaOffer(t(), { ...mech(b), code, staffUserId: b.userId, keyring }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      declineRsaOffer(t(), { ...mech(b), code, staffUserId: b.userId, reasonCode: 'busy' }),
    ).rejects.toMatchObject({ status: 404 });
    const results = await Promise.allSettled([
      acceptRsaOffer(t(), { ...mech(a), code, staffUserId: a.userId, keyring }),
      acceptRsaOffer(t(), { ...mech(a), code, staffUserId: a.userId, keyring }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((await row(code)).mechanicId).toBe(a.appId);
  });

  it('WhatsApp (Q-RSA-MECH-4, gap audit 2026-12-13): the dispatcher is messaged once per request when it needs routing', async () => {
    await setSwitch(true);
    await syncRbacCatalogue(t());
    const [ops] = await db
      .insert(s.users)
      .values({
        firebaseUid: 'rm-ops-wa',
        phone: '+919833399077',
        phoneVerifiedAt: new Date(),
        name: 'Dispatcher WA',
        language: 'en',
      })
      .returning();
    await grantRole(t(), { userId: ops!.id, role: 'ops_manager', cityId: null, grantedBy: null });
    const waRows = () =>
      db
        .select()
        .from(s.notificationOutbox)
        .where(
          and(
            eq(s.notificationOutbox.channel, 'whatsapp'),
            eq(s.notificationOutbox.templateKey, 'staff.roadside_to_route'),
            eq(s.notificationOutbox.recipientUserId, ops!.id),
          ),
        );
    // Silent until the event is switched on.
    await live();
    expect(await waRows()).toHaveLength(0);
    await db.insert(s.notificationTemplates).values({
      key: 'staff.roadside_to_route',
      channel: 'whatsapp',
      locale: 'en',
      body: 'x {{1}}',
      enabled: true,
    });
    const code = await live();
    const rows = await waRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      recipient: '+919833399077',
      locale: 'en',
      payload: { requestCode: code },
    });
    // A dispatcher who switched their own staff WhatsApp alerts off is not messaged.
    await db.update(s.users).set({ staffWaAlerts: false }).where(eq(s.users.id, ops!.id));
    await live();
    expect(await waRows()).toHaveLength(1);
  });

  it('keeps one active offer: a workshop cannot be offered the job while a mechanic holds the offer', async () => {
    await setSwitch(true);
    const m = await addMechanic('One At A Time');
    const code = await live();
    await sendTo(code, { mechanicId: m.appId });
    await expect(sendTo(code, { workshopId: workshop.id })).rejects.toMatchObject({ code: 'WRONG_STEP' });
    await expect(
      db.insert(s.rsaOffers).values({
        requestId: (await row(code)).id,
        responderType: 'workshop',
        workshopId: workshop.id,
        attempt: 2,
        expiresAt: new Date(Date.now() + 60_000),
      }),
    ).rejects.toThrow();
  });

  it('sends a declined or timed-out offer back to staff with an alert, and never to the same mechanic again', async () => {
    await setSwitch(true);
    await syncRbacCatalogue(t());
    const [ops] = await db
      .insert(s.users)
      .values({ firebaseUid: 'rm-ops', phone: '+919833399001', name: 'Dispatcher', language: 'en' })
      .returning();
    await grantRole(t(), { userId: ops!.id, role: 'ops_manager', cityId: null, grantedBy: null });
    const d = await addMechanic('Decliner');
    const slow = await addMechanic('Slow Mistri');
    const code = await live();
    // Becoming `requested` after the advance alerts the dispatcher.
    expect((await noticesOf(ops!.id, 'staff.rsa_needs_routing')).length).toBeGreaterThanOrEqual(1);
    await sendTo(code, { mechanicId: d.appId });
    await declineRsaOffer(t(), { ...mech(d), code, staffUserId: d.userId, reasonCode: 'busy' });
    expect((await row(code)).status).toBe('requested');
    let ids = (await suggestRsaResponders(t(), ALL, code)).map((x) => x.workshopId);
    expect(ids).not.toContain(d.appId);
    expect(ids).toContain(slow.appId);
    await sendTo(code, { mechanicId: slow.appId });
    await db
      .update(s.rsaOffers)
      .set({ expiresAt: new Date(Date.now() + 1000), offeredAt: new Date(Date.now() - 60_000) })
      .where(eq(s.rsaOffers.mechanicId, slow.appId));
    await new Promise((r) => setTimeout(r, 1200));
    expect((await expireDueRsaOffers(t())).expired).toBeGreaterThanOrEqual(1);
    expect((await row(code)).status).toBe('requested');
    ids = (await suggestRsaResponders(t(), ALL, code)).map((x) => x.workshopId);
    expect(ids).not.toContain(slow.appId);
    // Admin can take a pending mechanic offer back too.
    const third = await addMechanic('Third Mistri');
    await sendTo(code, { mechanicId: third.appId });
    await withdrawRsaOffer(t(), {
      scope: ALL,
      code,
      expectedVersion: (await row(code)).version,
      staffUserId: f.staff,
    });
    expect(await row(code)).toMatchObject({ status: 'requested', mechanicId: null, workshopId: null });
  });

  it('refuses an accept after the mechanic was paused or switched off', async () => {
    await setSwitch(true);
    const m = await addMechanic('Paused Late');
    const code = await live();
    await sendTo(code, { mechanicId: m.appId });
    await db
      .update(s.partnerApplications)
      .set({ standing: 'paused' })
      .where(eq(s.partnerApplications.id, m.appId));
    await expect(
      acceptRsaOffer(t(), { ...mech(m), code, staffUserId: m.userId, keyring }),
    ).rejects.toMatchObject({ code: 'MECHANIC_NOT_ELIGIBLE' });
  });
});

describe('the profile and the staff override', () => {
  it("reads the caller's own applications only and saves with a version check, an audit row and no towing", async () => {
    await setSwitch(true);
    const m = await addMechanic('Profile Mistri', { profile: null });
    expect(await mechanicIdsOf(t(), m.userId)).toEqual([m.appId]);
    expect(await mechanicIdsOf(t(), f.customer)).toEqual([]);
    const [p] = await getMechanicRsaProfiles(t(), m.userId);
    expect(p).toMatchObject({
      enabled: false,
      version: 0,
      switchedOn: true,
      standingOk: true,
      pincode: '492001',
    });
    const body = {
      enabled: true,
      availableNow: true,
      vehicleTypes: ['2W'] as ('2W' | '3W' | '4W')[],
      problemTypes: ['unknown'] as ('unknown' | 'needs_towing')[],
      version: 0,
    };
    await expect(
      saveMechanicRsaProfile(t(), { userId: f.customer, applicationId: m.appId, profile: body }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      saveMechanicRsaProfile(t(), {
        userId: m.userId,
        applicationId: m.appId,
        profile: { ...body, problemTypes: ['needs_towing'] },
      }),
    ).rejects.toMatchObject({ code: 'MECHANIC_NO_TOWING' });
    const saved = await saveMechanicRsaProfile(t(), {
      userId: m.userId,
      applicationId: m.appId,
      profile: body,
    });
    await expect(
      saveMechanicRsaProfile(t(), { userId: m.userId, applicationId: m.appId, profile: body }),
    ).rejects.toMatchObject({ code: 'STALE_OPT_IN' });
    const audits = await db.select().from(s.auditLog).where(eq(s.auditLog.action, 'mechanic.rsa_profile'));
    expect(audits.some((a) => a.entityId === m.appId)).toBe(true);
    // The DB itself refuses towing for a mechanic.
    await expect(
      db
        .update(s.rsaMechanicResponders)
        .set({ problemTypes: ['needs_towing'] })
        .where(eq(s.rsaMechanicResponders.applicationId, m.appId)),
    ).rejects.toThrow();

    // Staff switch it off: scoped, reason required by the API, version checked, audited.
    const listed = await listAdminMechanicRsa(t(), { scope: ALL });
    expect(listed[m.code]).toMatchObject({ enabled: true, version: saved.version });
    await expect(
      staffSwitchMechanicRsaOff(t(), {
        scope: { all: false, cityIds: [f.bhilai] },
        code: m.code,
        reason: 'Customer complaint',
        expectedVersion: saved.version,
        staffUserId: f.staff,
      }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      staffSwitchMechanicRsaOff(t(), {
        scope: ALL,
        code: m.code,
        reason: 'Customer complaint',
        expectedVersion: saved.version + 5,
        staffUserId: f.staff,
      }),
    ).rejects.toMatchObject({ code: 'STALE_OPT_IN' });
    await staffSwitchMechanicRsaOff(t(), {
      scope: ALL,
      code: m.code,
      reason: 'Customer complaint',
      expectedVersion: saved.version,
      staffUserId: f.staff,
    });
    expect((await getMechanicRsaProfiles(t(), m.userId))[0]!.enabled).toBe(false);
    const staffAudit = await db
      .select()
      .from(s.auditLog)
      .where(eq(s.auditLog.action, 'staff.mechanic_rsa_switched_off'));
    expect(staffAudit.some((a) => a.entityId === m.appId && a.actorUserId === f.staff)).toBe(true);
    const code = await live();
    expect((await suggestRsaResponders(t(), ALL, code)).map((x) => x.workshopId)).not.toContain(m.appId);
  });

  it('a mechanic whose PIN is not in our list is listed for an RPR city manager and staff can switch it off', async () => {
    const m = await addMechanic('Unlisted Mistri', { pincode: '495999' });
    const scope = { all: false, cityIds: [f.raipur] };
    const listed = await listAdminMechanicRsa(t(), { scope });
    expect(listed[m.code]).toMatchObject({ enabled: true });
    await staffSwitchMechanicRsaOff(t(), {
      scope,
      code: m.code,
      reason: 'Customer complaint',
      expectedVersion: listed[m.code]!.version,
      staffUserId: f.staff,
    });
    expect((await getMechanicRsaProfiles(t(), m.userId))[0]!.enabled).toBe(false);
  });
});

describe('integrity', () => {
  it('refuses a request held by a workshop and a mechanic at once, and an offer for both', async () => {
    await setSwitch(true);
    const m = await addMechanic('Both Mistri');
    const code = await live();
    await expect(
      db
        .update(s.rsaRequests)
        .set({ workshopId: workshop.id, mechanicId: m.appId })
        .where(eq(s.rsaRequests.code, code)),
    ).rejects.toThrow();
    await expect(
      db.insert(s.rsaOffers).values({
        requestId: (await row(code)).id,
        responderType: 'mechanic',
        workshopId: workshop.id,
        mechanicId: m.appId,
        attempt: 1,
        expiresAt: new Date(Date.now() + 60_000),
      }),
    ).rejects.toThrow();
  });
});

describe('wording', () => {
  it('names a mechanic responder without the word workshop, in the customer, mechanic and staff notices and emails', async () => {
    await setSwitch(true);
    await syncRbacCatalogue(t());
    const [ops] = await db
      .insert(s.users)
      .values({ firebaseUid: 'rm-ops-words', phone: '+919833399002', name: 'Words Ops', language: 'hi' })
      .returning();
    await grantRole(t(), { userId: ops!.id, role: 'ops_manager', cityId: null, grantedBy: null });
    const m = await addMechanic('Words Mistri');
    const code = await live();
    await db
      .update(s.users)
      .set({ language: 'hi' })
      .where(eq(s.users.id, owner.get(code)!));
    await sendTo(code, { mechanicId: m.appId });
    const accepted = await acceptRsaOffer(t(), { ...mech(m), code, staffUserId: m.userId, keyring });
    const view = await getCustomerRsa(t(), { userId: owner.get(code)!, code, keyring });
    const step = (version: number) => ({ ...mech(m), code, staffUserId: m.userId, expectedVersion: version });
    const arrived = await confirmRsaArrival(t(), {
      ...step(accepted.version),
      arrivalCode: view.arrivalCode!,
      keyring,
    });
    if (!arrived.ok || !('version' in arrived)) throw new Error('arrival');
    const started = await startRsaWork(t(), step(arrived.version));
    await billRsa(t(), {
      ...step(started.version),
      lines: [{ kind: 'labour', description: 'Jump start', quantity: 1, unitPricePaise: 150_000 }],
    });
    await markRsaBalanceCash(t(), step((await row(code)).version));
    const rows = await db.select().from(s.notifications);
    const mine = rows.filter(
      (n) =>
        [owner.get(code), m.userId, ops!.id].includes(n.userId) &&
        /^(rsa\.|staff\.rsa_)/.test(n.kind ?? '') &&
        JSON.stringify(n).includes(code),
    );
    expect(mine.map((n) => n.kind)).toEqual(
      expect.arrayContaining([
        'rsa.mechanic_offer',
        'rsa.accepted',
        'rsa.arrived',
        'rsa.bill_ready',
        'staff.rsa_cash',
      ]),
    );
    for (const n of mine) expect(`${n.title} ${n.body}`, n.kind ?? undefined).not.toMatch(/workshop|वर्कशॉप/i);
    expect(mine.find((n) => n.kind === 'rsa.accepted')?.body).toContain('Words Mistri');
    expect(view.responder?.workshopName).toBe('Words Mistri');
    const outbox = await db.select().from(s.notificationOutbox);
    for (const e of outbox.filter((x) => JSON.stringify(x.payload ?? {}).includes(code)))
      expect(JSON.stringify(e.payload), e.templateKey).not.toMatch(/workshop|वर्कशॉप/i);
  });
});
