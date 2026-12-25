/**
 * Workshop applications (founder 2026-12-17, Q111): the signed-in form writes the same `partner_applications` row as the
 * other kinds; staff approve it into an unpublished workshop whose owner is the applicant, or reject it with a reason.
 * Real constraints, real state machine (PGlite).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import {
  approveMechanicApplication,
  approveWorkshopApplication,
  getAdminWorkshop,
  getApplication,
  grantRole,
  myWorkshopApplication,
  rejectApplication,
  submitMechanicApplication,
  submitWorkshopApplication,
  syncRbacCatalogue,
  workshopFleetOf,
  workshopSlugOf,
  type CityScope,
  type SubmitWorkshopInput,
  type Tx,
} from '../src/repo';
import { randomBytes } from 'node:crypto';
import { loadKeyring } from '../src/crypto';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
let reviewer = '';
const t = () => db as unknown as Tx;
const ALL = { all: true } as const;
const keyring = loadKeyring({
  DATA_ENCRYPTION_KEYS: `k1:${randomBytes(32).toString('base64')}`,
  DATA_ENCRYPTION_KEY_ID: 'k1',
  DATA_INDEX_KEY: randomBytes(32).toString('base64'),
});
let n = 0;

async function user(opts: { verified?: boolean } = {}): Promise<string> {
  n += 1;
  const [u] = await db
    .insert(s.users)
    .values({
      firebaseUid: `wapply-${String(n)}`,
      phone: `+9198500${String(n).padStart(5, '0')}`,
      name: `Malik ${String(n)}`,
      phoneVerifiedAt: opts.verified === false ? null : new Date(),
    })
    .returning({ id: s.users.id });
  return u!.id;
}

const form = (over: Partial<SubmitWorkshopInput> = {}): Omit<SubmitWorkshopInput, 'userId'> => ({
  name: 'Raju Sahu',
  business: 'Sahu Auto Works',
  pincode: '492004',
  addressLine: 'Shop 7, Pachpedi Naka Road, Tikrapara',
  landmark: 'Opposite the petrol pump',
  location: { lat: 21.2335, lng: 81.6612, accuracyM: 12, source: 'gps' },
  applicantRole: 'owner',
  vehicles: ['2W', 'EV'],
  details: 'Two-wheeler service and repair, twelve years in Raipur.',
  labourPromise: true,
  consent: true,
  ...over,
});
const submit = async (over: Partial<SubmitWorkshopInput> = {}, userId?: string) =>
  submitWorkshopApplication(t(), { userId: userId ?? (await user()), ...form(), ...over });
const rowOf = async (code: string) =>
  (await db.select().from(s.partnerApplications).where(eq(s.partnerApplications.code, code)))[0]!;
/** An application from before 2026-12-25, when the form did not ask where the workshop is. */
const forgetPlace = (code: string) =>
  db
    .update(s.partnerApplications)
    .set({ addressLine: null, landmark: null, location: null, locationAccuracyM: null, locationSource: null })
    .where(eq(s.partnerApplications.code, code));
const approve = async (code: string, scope: CityScope = ALL) =>
  approveWorkshopApplication(t(), {
    scope,
    code,
    expectedVersion: await versionOf(code),
    staffUserId: f.staff,
  });
const versionOf = async (code: string) => (await rowOf(code)).version;

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  f = await seedServiceFixture(db);
  await syncRbacCatalogue(t());
  reviewer = await user();
  await grantRole(t(), { userId: reviewer, role: 'super_admin', grantedBy: null });
});
afterAll(async () => {
  await client.close();
});

describe('submitWorkshopApplication', () => {
  it('writes a PA- application of kind garage with the typed answers and the account phone', async () => {
    const userId = await user();
    const r = await submitWorkshopApplication(t(), { userId, ...form() });
    expect(r.status).toBe('new');
    expect(r.code).toMatch(/^PA-RPR-\d{4}-[0-9A-Z]{6}$/);
    const row = await rowOf(r.code);
    const [account] = await db.select().from(s.users).where(eq(s.users.id, userId));
    expect(row).toMatchObject({
      kind: 'garage',
      status: 'new',
      source: 'public',
      applicantUserId: userId,
      business: 'Sahu Auto Works',
      pincode: '492004',
      applicantRole: 'owner',
      vehicleTypes: ['2W', 'EV'],
      phone: account!.phone,
    });
    expect(row.consentAt).toBeInstanceOf(Date);
  });

  it('audits, records the event and queues the staff notice once', async () => {
    const r = await submit();
    const row = await rowOf(r.code);
    const audit = await db.select().from(s.auditLog).where(eq(s.auditLog.entityId, row.id));
    expect(audit.map((a) => a.action)).toEqual(['partner_application.submitted']);
    const notices = await db.select().from(s.notifications).where(eq(s.notifications.entityId, row.id));
    expect(notices.filter((x) => x.kind === 'staff.new_application' && x.userId === reviewer)).toHaveLength(
      1,
    );
  });

  it('needs a verified phone', async () => {
    await expect(submit({}, await user({ verified: false }))).rejects.toMatchObject({
      code: 'VERIFICATION_REQUIRED',
    });
  });

  it('accepts a Chhattisgarh PIN that is not on the served list (partners type their own PIN)', async () => {
    const r = await submit({ pincode: '495999' });
    expect((await rowOf(r.code)).pincode).toBe('495999');
  });

  it('saves the areas served, deduped; staff see area names where known and "unknown" otherwise', async () => {
    const r = await submit({ servicePincodes: ['492001', '495999', '492001'] });
    expect((await rowOf(r.code)).servicePincodes).toEqual(['492001', '495999']);
    const d = await getApplication(t(), ALL, r.code, keyring);
    expect(d.servicePincodes.map((p) => [p.pincode, p.known])).toEqual([
      ['492001', true],
      ['495999', false],
    ]);
  });

  it('refuses a served-area list with a PIN outside Chhattisgarh or more than 30 PINs (the schema refuses it)', async () => {
    await expect(submit({ servicePincodes: ['492001', '110001'] })).rejects.toMatchObject({
      code: 'PINCODE_OUTSIDE_REGION',
    });
    const many = Array.from({ length: 31 }, (_, i) => String(490000 + i));
    await expect(submit({ servicePincodes: many })).rejects.toMatchObject({ code: 'APPLICATION_INVALID' });
  });

  it('refuses a PIN outside Chhattisgarh (422)', async () => {
    await expect(submit({ pincode: '110001' })).rejects.toMatchObject({ code: 'PINCODE_OUTSIDE_REGION' });
  });

  it('one open application per account; a rejected one can be followed by a new one', async () => {
    const userId = await user();
    const first = await submit({}, userId);
    await expect(submit({}, userId)).rejects.toMatchObject({ code: 'APPLICATION_OPEN' });
    await rejectApplication(t(), {
      scope: ALL,
      code: first.code,
      expectedVersion: await versionOf(first.code),
      staffUserId: f.staff,
      reasonCode: 'not_serviceable',
    });
    const again = await submit({}, userId);
    expect(again.code).not.toBe(first.code);
  });

  it('two sessions of one account at once make exactly one application', async () => {
    const userId = await user();
    const results = await Promise.allSettled([submit({}, userId), submit({}, userId), submit({}, userId)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rows = await db
      .select()
      .from(s.partnerApplications)
      .where(
        and(eq(s.partnerApplications.applicantUserId, userId), eq(s.partnerApplications.kind, 'garage')),
      );
    expect(rows).toHaveLength(1);
  });

  it('while the labour promise is on the tick is required; off, it is not', async () => {
    await db.insert(s.settings).values({ cityId: null, key: 'service.labour_promise_enabled', value: true });
    await expect(submit({ labourPromise: false })).rejects.toMatchObject({ code: 'LABOUR_PROMISE_REQUIRED' });
    await expect(submit({ labourPromise: undefined })).rejects.toMatchObject({
      code: 'LABOUR_PROMISE_REQUIRED',
    });
    expect((await submit({ labourPromise: true })).status).toBe('new');
    await db
      .update(s.settings)
      .set({ value: false })
      .where(eq(s.settings.key, 'service.labour_promise_enabled'));
    expect((await submit({ labourPromise: undefined })).status).toBe('new');
  });

  it('every vehicle combination the form can send is accepted', async () => {
    for (const vehicles of [['2W'], ['3W'], ['4W'], ['EV'], ['2W', '3W', '4W', 'EV']] as const)
      expect((await submit({ vehicles: [...vehicles] })).status).toBe('new');
  });

  it('refuses a body the schema refuses (no phone field, short details)', async () => {
    await expect(submit({ details: 'short' })).rejects.toMatchObject({ code: 'APPLICATION_INVALID' });
  });

  it('myWorkshopApplication returns the latest of the caller only', async () => {
    const userId = await user();
    expect(await myWorkshopApplication(t(), userId)).toBeNull();
    const r = await submit({}, userId);
    expect(await myWorkshopApplication(t(), userId)).toMatchObject({ code: r.code, status: 'new' });
    expect(await myWorkshopApplication(t(), await user())).toBeNull();
  });
});

/** Founder 2026-12-25: "is their real location not there?" */
describe('the place of a workshop, from its application to the workshop', () => {
  it('is kept with the application: address, landmark, pin, accuracy and how the pin was set', async () => {
    const r = await submit();
    expect(await rowOf(r.code)).toMatchObject({
      addressLine: 'Shop 7, Pachpedi Naka Road, Tikrapara',
      landmark: 'Opposite the petrol pump',
      locationAccuracyM: 12,
      locationSource: 'gps',
    });
    const seen = await getApplication(t(), ALL, r.code, keyring);
    expect(seen.location).toEqual({ lat: 21.2335, lng: 81.6612, accuracyM: 12, source: 'gps' });
  });

  it('a place outside Chhattisgarh is refused, also with a Chhattisgarh PIN (Delhi, Mumbai, and numbers the wrong way round)', async () => {
    for (const at of [
      { lat: 28.61, lng: 77.2 },
      { lat: 19.07, lng: 72.87 },
    ])
      await expect(submit({ location: { ...at, accuracyM: 20, source: 'pin' } })).rejects.toMatchObject({
        code: 'LOCATION_OUTSIDE_REGION',
      });
    // The wrong way round: no place in India has such numbers.
    await expect(
      submit({ location: { lat: 81.6612, lng: 21.2335, accuracyM: 20, source: 'pin' } }),
    ).rejects.toMatchObject({ code: 'APPLICATION_INVALID' });
  });

  it('approval puts the workshop at that address and pin, still unpublished and not checked', async () => {
    const r = await submit();
    const { workshopId } = await approve(r.code);
    const w = await getAdminWorkshop(t(), ALL, workshopId);
    expect(w).toMatchObject({
      addressLine: 'Shop 7, Pachpedi Naka Road, Tikrapara, Opposite the petrol pump',
      pincode: '492004',
      published: false,
      locationVerified: false,
      listing: { addressMissing: false, pinAtPinCentre: false, pinWaiting: false, hoursConfirmed: false },
    });
    expect(w.lat).toBeCloseTo(21.2335, 5);
    expect(w.lng).toBeCloseTo(81.6612, 5);
  });

  it('a PIN without a map centre is no obstacle once the application says where the workshop is', async () => {
    const { workshopId } = await approve((await submit({ pincode: '492009' })).code);
    expect((await getAdminWorkshop(t(), ALL, workshopId)).lat).toBeCloseTo(21.2335, 5);
  });

  it('an older application without a place starts at the PIN centre and says so', async () => {
    const r = await submit();
    await forgetPlace(r.code);
    const w = await getAdminWorkshop(t(), ALL, (await approve(r.code)).workshopId);
    expect(w).toMatchObject({
      addressLine: 'PIN 492004',
      published: false,
      locationVerified: false,
      listing: { addressMissing: true, pinAtPinCentre: true, pinWaiting: false, hoursConfirmed: false },
    });
    expect(w.lat).toBeCloseTo(21.2621, 5);
  });
});

describe('approveWorkshopApplication', () => {
  it('creates exactly one unpublished workshop and makes the applicant its owner', async () => {
    const userId = await user();
    const r = await submit({ business: 'Sahu Auto Works', vehicles: ['2W', 'EV'] }, userId);
    const out = await approveWorkshopApplication(t(), {
      scope: ALL,
      code: r.code,
      expectedVersion: await versionOf(r.code),
      staffUserId: f.staff,
    });
    const [w] = await db.select().from(s.workshops).where(eq(s.workshops.id, out.workshopId));
    expect(w).toMatchObject({
      name: 'Sahu Auto Works',
      pincode: '492004',
      published: false,
      locationVerified: false,
      status: 'approved',
      vehicleTypes: ['2W'],
      evBasic: true,
      createdBy: f.staff,
    });
    expect(w!.slug).toBe(workshopSlugOf('Sahu Auto Works', r.code));
    const row = await rowOf(r.code);
    expect(row).toMatchObject({
      status: 'approved',
      convertedWorkshopId: out.workshopId,
      ownerUserId: userId,
      reviewedBy: f.staff,
    });
    const grants = await db
      .select()
      .from(s.userRoles)
      .where(and(eq(s.userRoles.userId, userId), eq(s.userRoles.workshopId, out.workshopId)));
    expect(grants).toHaveLength(1);
    const audit = await db.select().from(s.auditLog).where(eq(s.auditLog.entityId, row.id));
    expect(audit.map((a) => a.action)).toEqual([
      'partner_application.submitted',
      'partner_application.approved',
    ]);
  });

  it('a second approval, a stale version and a replay create nothing more', async () => {
    const r = await submit();
    const v = await versionOf(r.code);
    await expect(
      approveWorkshopApplication(t(), {
        scope: ALL,
        code: r.code,
        expectedVersion: v + 1,
        staffUserId: f.staff,
      }),
    ).rejects.toMatchObject({ code: 'STALE_APPLICATION' });
    const before = (await db.select().from(s.workshops)).length;
    const results = await Promise.allSettled([
      approveWorkshopApplication(t(), { scope: ALL, code: r.code, expectedVersion: v, staffUserId: f.staff }),
      approveWorkshopApplication(t(), { scope: ALL, code: r.code, expectedVersion: v, staffUserId: f.staff }),
    ]);
    expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect((await db.select().from(s.workshops)).length).toBe(before + 1);
    await expect(
      approveWorkshopApplication(t(), {
        scope: ALL,
        code: r.code,
        expectedVersion: await versionOf(r.code),
        staffUserId: f.staff,
      }),
    ).rejects.toBeDefined();
  });

  it('refuses another kind of application and another city scope (404)', async () => {
    const r = await submit();
    await expect(
      approveWorkshopApplication(t(), {
        scope: { all: false, cityIds: [f.bhilai] },
        code: r.code,
        expectedVersion: await versionOf(r.code),
        staffUserId: f.staff,
      }),
    ).rejects.toMatchObject({ name: 'NotFoundError' });
    const [mech] = await db
      .insert(s.partnerApplications)
      .values({
        code: 'PA-RPR-2026-MECH01',
        kind: 'mechanic',
        name: 'M',
        phone: '+919850099999',
        pincode: '492004',
        consentAt: new Date(),
      })
      .returning();
    await expect(
      approveWorkshopApplication(t(), {
        scope: ALL,
        code: mech!.code,
        expectedVersion: 1,
        staffUserId: f.staff,
      }),
    ).rejects.toMatchObject({ code: 'NOT_A_WORKSHOP' });
  });

  it('an older application on a PIN without a map centre is refused and nothing is created', async () => {
    const r = await submit({ pincode: '492009' });
    await forgetPlace(r.code);
    const before = (await db.select().from(s.workshops)).length;
    await expect(
      approveWorkshopApplication(t(), {
        scope: ALL,
        code: r.code,
        expectedVersion: await versionOf(r.code),
        staffUserId: f.staff,
      }),
    ).rejects.toMatchObject({ code: 'PINCODE_NO_CENTRE' });
    expect((await db.select().from(s.workshops)).length).toBe(before);
    expect((await rowOf(r.code)).status).toBe('new');
  });

  it('an older workshop application (no vehicles, Garage Malik fast track) lists every type', () => {
    expect(workshopFleetOf(null)).toEqual({ types: ['2W', '3W', '4W'], evBasic: false });
    expect(workshopFleetOf(['EV'])).toEqual({ types: ['2W', '3W', '4W'], evBasic: true });
    expect(workshopFleetOf(['4W', '2W'])).toEqual({ types: ['2W', '4W'], evBasic: false });
  });

  it('a name with no Latin letters still gets a valid slug', () => {
    expect(workshopSlugOf('साहू ऑटो', 'PA-RPR-2026-ABC123')).toBe('workshop-abc123');
    expect(workshopSlugOf('Sahu & Sons Auto!', 'PA-RPR-2026-ABC123')).toBe('sahu-sons-auto-abc123');
  });
});

describe('the applicant is told, like every other partner kind (founder 2026-12-17)', () => {
  const EVENT = 'partner.application_approved';
  const outbox = (channel: string, template: string, appId: string) =>
    db
      .select()
      .from(s.notificationOutbox)
      .where(and(eq(s.notificationOutbox.channel, channel), eq(s.notificationOutbox.templateKey, template)))
      .then((rows) =>
        rows.filter((r) => r.dedupeKey.includes(appId) || JSON.stringify(r.payload).includes(appId)),
      );

  it('approval queues the Partner approved WhatsApp, the bell notice and the email, once', async () => {
    for (const locale of ['en', 'hi'] as const)
      await db
        .insert(s.notificationTemplates)
        .values({ key: EVENT, channel: 'whatsapp', locale, body: 'x {{1}} {{2}}', enabled: true })
        .onConflictDoNothing();
    const userId = await user();
    const r = await submit({}, userId);
    const v = await versionOf(r.code);
    await approveWorkshopApplication(t(), {
      scope: ALL,
      code: r.code,
      expectedVersion: v,
      staffUserId: f.staff,
    });
    await expect(
      approveWorkshopApplication(t(), { scope: ALL, code: r.code, expectedVersion: v, staffUserId: f.staff }),
    ).rejects.toBeDefined();
    const app = await rowOf(r.code);
    const wa = await db
      .select()
      .from(s.notificationOutbox)
      .where(eq(s.notificationOutbox.dedupeKey, `partner_application_approved:${app.id}:whatsapp`));
    expect(wa).toHaveLength(1);
    expect(wa[0]).toMatchObject({ channel: 'whatsapp', templateKey: EVENT });
    const bells = await db
      .select()
      .from(s.notifications)
      .where(and(eq(s.notifications.userId, userId), eq(s.notifications.kind, EVENT)));
    expect(bells).toHaveLength(1);
    // The email goes out only when the account has an address; this one has none, like most mechanics.
    expect(await outbox('email', 'application_approved', app.id)).toHaveLength(0);
  });

  it('with an address on the account, approval and rejection each queue their email once (workshop and mechanic alike)', async () => {
    const withEmail = async () => {
      const id = await user();
      await db
        .update(s.users)
        .set({ email: `owner-${String(n)}@example.com` })
        .where(eq(s.users.id, id));
      return id;
    };
    const decided = async (kind: 'garage' | 'mechanic', decision: 'approve' | 'reject') => {
      const userId = await withEmail();
      const r =
        kind === 'garage'
          ? await submit({}, userId)
          : await submitMechanicApplication(t(), {
              userId,
              name: 'Raju Sahu',
              pincode: '492004',
              specialities: ['two_wheeler', 'engine'],
              yearsClaimed: 5,
              serviceRadiusKm: 5,
            });
      const version = await versionOf(r.code);
      if (decision === 'reject')
        await rejectApplication(t(), {
          scope: ALL,
          code: r.code,
          expectedVersion: version,
          staffUserId: f.staff,
          reasonCode: 'other',
        });
      else if (kind === 'garage')
        await approveWorkshopApplication(t(), {
          scope: ALL,
          code: r.code,
          expectedVersion: version,
          staffUserId: f.staff,
        });
      else
        await approveMechanicApplication(t(), {
          scope: ALL,
          code: r.code,
          expectedVersion: version,
          staffUserId: f.staff,
        });
      const app = await rowOf(r.code);
      return outbox(
        'email',
        decision === 'approve' ? 'application_approved' : 'application_rejected',
        app.id,
      );
    };
    for (const kind of ['garage', 'mechanic'] as const)
      for (const decision of ['approve', 'reject'] as const)
        expect(await decided(kind, decision), `${kind} ${decision}`).toHaveLength(1);
  });

  it('rejection sends the rejection email path only, never the approval WhatsApp', async () => {
    const r = await submit();
    await rejectApplication(t(), {
      scope: ALL,
      code: r.code,
      expectedVersion: await versionOf(r.code),
      staffUserId: f.staff,
      reasonCode: 'other',
    });
    const app = await rowOf(r.code);
    expect(
      await db
        .select()
        .from(s.notificationOutbox)
        .where(eq(s.notificationOutbox.dedupeKey, `partner_application_approved:${app.id}:whatsapp`)),
    ).toHaveLength(0);
  });
});

describe('reject (the same path as every kind)', () => {
  it('rejects with a reason code, once, and the applicant may apply again', async () => {
    const userId = await user();
    const r = await submit({}, userId);
    const v = await versionOf(r.code);
    await rejectApplication(t(), {
      scope: ALL,
      code: r.code,
      expectedVersion: v,
      staffUserId: f.staff,
      reasonCode: 'not_a_business',
      note: 'Please add a shop photo',
    });
    expect(await rowOf(r.code)).toMatchObject({ status: 'rejected', reasonCode: 'not_a_business' });
    await expect(
      rejectApplication(t(), {
        scope: ALL,
        code: r.code,
        expectedVersion: v,
        staffUserId: f.staff,
        reasonCode: 'other',
      }),
    ).rejects.toBeDefined();
  });
});
