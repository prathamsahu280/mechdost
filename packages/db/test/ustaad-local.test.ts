/**
 * Ustaad Local repositories (spec 23 § 9.6, § 6.6, § 7.7; plan workstream E): garage pin with region and pin-change
 * limits (AT-LOC-1, AT-REGION-1), hidden location (AT-LOC-3), zone counts and bands (AT-LOC-2), jobs with employer
 * check, attestation and scam hold (AT-JOB-1), applications and job closing.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import type { Join } from '@mechdost/shared/ustaad/dto/members';
import {
  applyToUstaadJob,
  buildUstaadZoneCounts,
  ensureUser,
  expireUstaadJobs,
  getUstaadJob,
  joinUstaad,
  listUstaadJobApplicants,
  listUstaadJobs,
  moveUstaadApplication,
  moveUstaadJob,
  postUstaadJob,
  listUstaadSavedItems,
  saveUstaadItem,
  saveUstaadLocation,
  setWorkshopStanding,
  syncRbacCatalogue,
  ustaadDistanceBands,
  ustaadJobEmployerOptions,
  ustaadPairNoise,
  ustaadZonesBanded,
  ustaadZonesExact,
  type PostUstaadJobInput,
  type Tx,
  type UstaadLocationInput,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;
let a: { memberId: string; userId: string };
let b: { memberId: string; userId: string };

const join = (over: Partial<Join> = {}): Join => ({
  track: 'ustaad',
  specialities: ['two_wheeler', 'electrical'],
  displayName: 'Ramesh Sahu',
  garageName: 'Sahu Auto Works',
  showGarage: false,
  pincode: '492001',
  areaLabel: 'Pandri',
  yearsClaimed: 8,
  workPlace: 'shop',
  verifyMethods: [],
  consents: { ustaad_profile: true, ustaad_directory: false, ustaad_training: true, ustaad_offers: false },
  turnstileToken: 'human-token-123',
  ...over,
});

const pin = (over: Partial<UstaadLocationInput> = {}): UstaadLocationInput => ({
  lat: 21.2514,
  lng: 81.6296,
  accuracyM: 15,
  source: 'gps',
  landmark: null,
  mockSuspected: false,
  useForVerify: true,
  countInZone: true,
  shareExact: false,
  exactAudience: 'connections',
  hidden: false,
  ...over,
});

const job = (over: Partial<PostUstaadJobInput> = {}): PostUstaadJobInput => ({
  employer: { kind: 'trade' },
  roleCode: 'mechanic_2w',
  title: 'Two-wheeler mechanic',
  description: 'Bike servicing and repair at our Pandri garage.',
  areaLabel: 'Pandri',
  areaLabelHi: 'पंडरी',
  payMinPaiseMonth: 1_500_000,
  payMaxPaiseMonth: 2_000_000,
  timing: '10am to 7pm',
  experienceMinYears: 1,
  segmentCodes: [],
  adultAttested: true,
  idemKey: null,
  ...over,
});

async function expectCode(p: Promise<unknown>, code: string): Promise<void> {
  await expect(p).rejects.toMatchObject({ code });
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  f = await seedServiceFixture(db);
  await db.insert(s.ustaadReachCities).values([{ cityId: f.raipur }, { cityId: f.bhilai, enabled: false }]);
  const ma = await joinUstaad(t(), { userId: f.customer }, join(), { via: 'ustaad' });
  const mb = await joinUstaad(t(), { userId: f.other }, join({ displayName: 'Suresh Verma' }), {
    via: 'ustaad',
  });
  a = { memberId: ma.id, userId: f.customer };
  b = { memberId: mb.id, userId: f.other };
  // Verified Karigars (founder 2026-12-08: applying for jobs opens at Karigar, after the verification).
  await db
    .update(s.ustaadMembers)
    .set({ verificationState: 'verified', level: 'naya' })
    .where(sql`id in (${a.memberId}::uuid, ${b.memberId}::uuid)`);
});

afterAll(async () => {
  await client.close();
});

describe('garage pin (SR-30, AT-LOC-1, AT-REGION-1)', () => {
  it('a Nagpur point is refused with USTAAD_REGION', async () => {
    await expectCode(saveUstaadLocation(t(), a, pin({ lat: 21.1458, lng: 79.0882 })), 'USTAAD_REGION');
  });

  it('weak GPS is not a pin', async () => {
    expect(await saveUstaadLocation(t(), a, pin({ accuracyM: 300 }))).toEqual({
      ok: false,
      code: 'USTAAD_PIN_GPS_WEAK',
    });
  });

  it('first pin saves; the circle centre is never the garage; 4th move in 24 h → USTAAD_PIN_LIMIT', async () => {
    const now = new Date('2026-11-26T05:00:00Z');
    const first = await saveUstaadLocation(t(), a, pin(), now);
    expect(first.ok).toBe(true);
    const [row] = await db
      .select({ zone: s.ustaadLocations.zoneCell })
      .from(s.ustaadLocations)
      .where(eq(s.ustaadLocations.memberId, a.memberId));
    expect(row?.zone).toMatch(/^hx:/);
    for (let i = 1; i <= 3; i += 1) {
      const r = await saveUstaadLocation(t(), a, pin({ lat: 21.2514 + i * 0.001 }), now);
      expect(r.ok).toBe(true);
    }
    expect(await saveUstaadLocation(t(), a, pin({ lat: 21.2564 }), now)).toEqual({
      ok: false,
      code: 'USTAAD_PIN_LIMIT',
    });
    // Choices only (no move) still save.
    const same = await saveUstaadLocation(t(), a, pin({ lat: 21.2544, countInZone: true }), now);
    expect(same.ok).toBe(true);
  });

  it('a move over 1 km without a precise fix is refused', async () => {
    const later = new Date('2026-11-28T05:00:00Z');
    expect(await saveUstaadLocation(t(), a, pin({ lat: 21.27, accuracyM: 80 }), later)).toEqual({
      ok: false,
      code: 'USTAAD_PIN_FIX_REQUIRED',
    });
  });
});

describe('the exact pin is never offered (founder 2026-12-24, Q-PIN-1)', () => {
  const stored = async (memberId: string) =>
    db
      .select({ share: s.ustaadLocations.shareExact, audience: s.ustaadLocations.exactAudience })
      .from(s.ustaadLocations)
      .where(eq(s.ustaadLocations.memberId, memberId));
  const plain = () => {
    const { shareExact: _share, exactAudience: _audience, ...rest } = pin();
    return rest;
  };

  it('a save that does not name the choice leaves the stored one alone; a first pin starts with it off', async () => {
    expect((await saveUstaadLocation(t(), b, plain())).ok).toBe(true);
    expect(await stored(b.memberId)).toEqual([{ share: false, audience: 'connections' }]);
    await db
      .update(s.ustaadLocations)
      .set({ shareExact: true, exactAudience: 'all_verified' })
      .where(eq(s.ustaadLocations.memberId, b.memberId));
    expect((await saveUstaadLocation(t(), b, { ...plain(), countInZone: false })).ok).toBe(true);
    expect(await stored(b.memberId)).toEqual([{ share: true, audience: 'all_verified' }]);
    await db.delete(s.ustaadPinChanges).where(eq(s.ustaadPinChanges.memberId, b.memberId));
    await db.delete(s.ustaadLocations).where(eq(s.ustaadLocations.memberId, b.memberId));
  });
});

describe('distance bands (SR-29, AT-LOC-3)', () => {
  it('same pair → same band, never a number; hidden → no band', async () => {
    await saveUstaadLocation(t(), b, pin({ lat: 21.262, lng: 81.66 }));
    const one = await ustaadDistanceBands(t(), a.memberId, [b.memberId], 'test-secret-0123456789');
    const two = await ustaadDistanceBands(t(), a.memberId, [b.memberId], 'test-secret-0123456789');
    expect(one.get(b.memberId)).toBeDefined();
    expect(one.get(b.memberId)).toBe(two.get(b.memberId));
    expect(['lt2', '2to5', '5to10', '10plus']).toContain(one.get(b.memberId));
    expect(ustaadPairNoise('k', a.memberId, b.memberId)).toBe(ustaadPairNoise('k', b.memberId, a.memberId));
    await saveUstaadLocation(t(), b, pin({ lat: 21.262, lng: 81.66, hidden: true }));
    const hidden = await ustaadDistanceBands(t(), a.memberId, [b.memberId], 'test-secret-0123456789');
    expect(hidden.size).toBe(0);
    await saveUstaadLocation(t(), b, pin({ lat: 21.262, lng: 81.66 }));
  });
});

describe('zone counts (SR-31, AT-LOC-2)', () => {
  it('two counted members → members see "few"; staff see the exact number; a disabled city shows none', async () => {
    const r = await buildUstaadZoneCounts(t());
    expect(r.ran).toBe(true);
    const exact = await ustaadZonesExact(t(), f.raipur);
    expect(exact.reduce((n, z) => n + z.members, 0)).toBe(2);
    const banded = await ustaadZonesBanded(t(), f.raipur);
    for (const z of banded) {
      expect(z.total).toEqual({ kind: 'few' });
      for (const seg of Object.values(z.segments)) expect(seg).toEqual({ kind: 'few' });
    }
    expect(JSON.stringify(banded)).not.toMatch(/"members"/);
    expect(await ustaadZonesBanded(t(), f.bhilai)).toEqual([]);
  });
});

describe('jobs (AT-JOB-1)', () => {
  it('without a workshop grant or verified trade account → USTAAD_EMPLOYER_REQUIRED', async () => {
    await expectCode(postUstaadJob(t(), a, job()), 'USTAAD_EMPLOYER_REQUIRED');
  });

  it('missing attestation → USTAAD_ADULT_ATTESTATION', async () => {
    await expectCode(postUstaadJob(t(), a, job({ adultAttested: false })), 'USTAAD_ADULT_ATTESTATION');
  });

  it('a clean job opens; a fee phrase or UPI id is held for review and hidden from others', async () => {
    await db
      .insert(s.tradeAccounts)
      .values({ userId: a.userId, status: 'verified', businessName: 'Sahu Auto', businessType: 'garage' });
    const open = await postUstaadJob(t(), a, job());
    expect(open.status).toBe('open');
    expect(open.code).toMatch(/^UJ-RPR-\d{4}-[A-Z2-7]{6}$/);
    const held = await postUstaadJob(
      t(),
      a,
      job({ description: 'Registration fee 500, pay to ramesh@okaxis' }),
    );
    expect(held.status).toBe('pending_review');
    expect(held.underReview).toBe(true);
    await expectCode(getUstaadJob(t(), b.memberId, held.code), 'NOT_FOUND');
    const list = await listUstaadJobs(t(), b.memberId, {});
    expect(list.items.map((j) => j.code)).toEqual([open.code]);
    expect(JSON.stringify(list)).not.toContain('+91');
  });

  it('apply (idempotent), employer moves, outsiders get 404, closing the job closes applications', async () => {
    const list = await listUstaadJobs(t(), b.memberId, {});
    const code = list.items[0]?.code ?? '';
    const app = await applyToUstaadJob(t(), b, code, { sharePhone: false, voiceIntroMediaId: null });
    const again = await applyToUstaadJob(t(), b, code, { sharePhone: false, voiceIntroMediaId: null });
    expect(again.applicationId).toBe(app.applicationId);
    await expectCode(moveUstaadApplication(t(), b, app.applicationId, 'hired'), 'NOT_FOUND');
    expect(await moveUstaadApplication(t(), a, app.applicationId, 'seen')).toEqual({ status: 'seen' });
    await expectCode(moveUstaadApplication(t(), a, app.applicationId, 'hired'), 'INVALID_TRANSITION');
    await expectCode(moveUstaadJob(t(), b, code, 'closed'), 'NOT_FOUND');
    expect(await moveUstaadJob(t(), a, code, 'closed')).toEqual({ status: 'closed' });
    const [row] = await db
      .select({ status: s.ustaadJobApplications.status, reason: s.ustaadJobApplications.closedReasonCode })
      .from(s.ustaadJobApplications)
      .where(eq(s.ustaadJobApplications.id, app.applicationId));
    expect(row).toEqual({ status: 'closed', reason: 'job_closed' });
    await expectCode(
      applyToUstaadJob(t(), b, code, { sharePhone: true, voiceIntroMediaId: null }),
      'USTAAD_JOB_CLOSED',
    );
  });

  it('a scam phrase in the area label is held too', async () => {
    const held = await postUstaadJob(t(), a, job({ areaLabel: 'Pay at paytm karo first' }));
    expect(held.status).toBe('pending_review');
  });

  it('a restricted or no-longer-verified employer cannot resume a job or hire; jobs off refuses moves', async () => {
    const j = await postUstaadJob(t(), a, job({ title: 'Electrician needed' }));
    expect(await moveUstaadJob(t(), a, j.code, 'paused')).toEqual({ status: 'paused' });
    await db
      .update(s.tradeAccounts)
      .set({ status: 'revoked', reasonCode: 'misuse' })
      .where(eq(s.tradeAccounts.userId, a.userId));
    await expectCode(moveUstaadJob(t(), a, j.code, 'open'), 'USTAAD_EMPLOYER_REQUIRED');
    await db
      .update(s.tradeAccounts)
      .set({ status: 'verified', reasonCode: null })
      .where(eq(s.tradeAccounts.userId, a.userId));
    await db
      .update(s.ustaadMembers)
      .set({ restrictedMode: 'review' })
      .where(eq(s.ustaadMembers.id, a.memberId));
    await expectCode(moveUstaadJob(t(), a, j.code, 'open'), 'USTAAD_RESTRICTED');
    await db
      .update(s.ustaadMembers)
      .set({ restrictedMode: 'none' })
      .where(eq(s.ustaadMembers.id, a.memberId));
    expect(await moveUstaadJob(t(), a, j.code, 'open')).toEqual({ status: 'open' });
    const app = await applyToUstaadJob(t(), b, j.code, { sharePhone: false, voiceIntroMediaId: null });
    await db
      .update(s.ustaadMembers)
      .set({ restrictedMode: 'review' })
      .where(eq(s.ustaadMembers.id, a.memberId));
    await expectCode(moveUstaadApplication(t(), a, app.applicationId, 'shortlisted'), 'USTAAD_RESTRICTED');
    await db
      .update(s.ustaadMembers)
      .set({ restrictedMode: 'none' })
      .where(eq(s.ustaadMembers.id, a.memberId));
    await db.insert(s.settings).values({ key: 'ustaad.jobs.enabled', value: false });
    await expectCode(moveUstaadApplication(t(), a, app.applicationId, 'shortlisted'), 'NOT_FOUND');
    // The applicant can always withdraw.
    expect(await moveUstaadApplication(t(), b, app.applicationId, 'withdrawn')).toEqual({
      status: 'withdrawn',
    });
    await db.delete(s.settings).where(eq(s.settings.key, 'ustaad.jobs.enabled'));
  });

  it('restricted members cannot apply; expired jobs move to expired', async () => {
    const fresh = await postUstaadJob(t(), a, job({ title: 'Helper wanted' }));
    await db
      .update(s.ustaadMembers)
      .set({ restrictedMode: 'review' })
      .where(eq(s.ustaadMembers.id, b.memberId));
    await expectCode(
      applyToUstaadJob(t(), b, fresh.code, { sharePhone: false, voiceIntroMediaId: null }),
      'USTAAD_RESTRICTED',
    );
    await db
      .update(s.ustaadMembers)
      .set({ restrictedMode: 'none' })
      .where(eq(s.ustaadMembers.id, b.memberId));
    const n = await expireUstaadJobs(t(), new Date(Date.now() + 400 * 86_400_000));
    expect(n).toBeGreaterThanOrEqual(1);
    await expectCode(
      applyToUstaadJob(t(), b, fresh.code, { sharePhone: false, voiceIntroMediaId: null }),
      'USTAAD_JOB_CLOSED',
    );
  });
});

describe('employer sees and hears about applications (SIM-P18)', () => {
  let c: { memberId: string; userId: string };
  let seq = 0;
  async function extraMember(name: string): Promise<{ memberId: string; userId: string }> {
    seq += 1;
    const id = String(seq).padStart(4, '0');
    const u = await ensureUser(db, {
      firebaseUid: `ustaad-local-x-${id}`,
      phone: `+9197300${id.padStart(5, '0')}`,
      email: `ustaad-local-x-${id}@example.com`,
      emailVerified: true,
    });
    const m = await joinUstaad(t(), { userId: u.id }, join({ displayName: name }), { via: 'ustaad' });
    // Applying opens at a verified Karigar (founder 2026-12-08).
    await db
      .update(s.ustaadMembers)
      .set({ verificationState: 'verified', level: 'naya' })
      .where(eq(s.ustaadMembers.id, m.id));
    return { memberId: m.id, userId: u.id };
  }
  const noticesFor = async (userId: string, code: string) =>
    db
      .select({ id: s.notifications.id })
      .from(s.notifications)
      .where(
        sql`${s.notifications.userId} = ${userId}::uuid and ${s.notifications.kind} = 'ustaad.job_application'
        and ${s.notifications.link} like ${`%/ustaad/jobs/${code}`}`,
      );
  beforeAll(async () => {
    const mc = await joinUstaad(t(), { userId: f.staff }, join({ displayName: 'Mahesh Patel' }), {
      via: 'ustaad',
    });
    c = { memberId: mc.id, userId: f.staff };
    await db
      .update(s.ustaadMembers)
      .set({ verificationState: 'verified', level: 'naya' })
      .where(eq(s.ustaadMembers.id, mc.id));
    // Suresh is a verified Pakka Ustaad here (the tick needs a verified state and a level past the pre-verified ones).
    await db.update(s.ustaadMembers).set({ level: 'pakka' }).where(eq(s.ustaadMembers.id, b.memberId));
  });

  it('security: a member blocked either way with the employer cannot apply (404) and rings nothing', async () => {
    const j = await postUstaadJob(t(), a, job({ title: 'Tyre fitter' }));
    const d = await extraMember('Dinesh Sahu');
    await db.insert(s.ustaadBlocks).values({ memberId: a.memberId, targetId: d.memberId });
    await expectCode(
      applyToUstaadJob(t(), d, j.code, { sharePhone: false, voiceIntroMediaId: null }),
      'NOT_FOUND',
    );
    expect(await noticesFor(a.userId, j.code)).toHaveLength(0);
  });

  it('security: blocked, banned, left and withdrawn applicants are not listed', async () => {
    const j = await postUstaadJob(t(), a, job({ title: 'Painter' }));
    const e = await extraMember('Ganesh Yadav');
    const g = await extraMember('Harish Netam');
    const h = await extraMember('Kamal Dhruw');
    for (const m of [b, e, g, h])
      await applyToUstaadJob(t(), m, j.code, { sharePhone: false, voiceIntroMediaId: null });
    await db.insert(s.ustaadBlocks).values({ memberId: e.memberId, targetId: a.memberId });
    await db.update(s.ustaadMembers).set({ status: 'banned' }).where(eq(s.ustaadMembers.id, g.memberId));
    const [hApp] = await db
      .select({ id: s.ustaadJobApplications.id })
      .from(s.ustaadJobApplications)
      .where(eq(s.ustaadJobApplications.memberId, h.memberId));
    await moveUstaadApplication(t(), h, hApp?.id ?? '', 'withdrawn');
    const list = await listUstaadJobApplicants(t(), a, j.code, {});
    expect(list.items.map((i) => i.member.displayName)).toEqual(['Suresh Verma']);
  });

  it('security: a restricted employer is refused; a held or removed job answers 404', async () => {
    const held = await postUstaadJob(t(), a, job({ description: 'Registration fee 500, pay to x@okaxis' }));
    await expectCode(listUstaadJobApplicants(t(), a, held.code, {}), 'NOT_FOUND');
    const j = await postUstaadJob(t(), a, job({ title: 'Washer' }));
    await db.update(s.ustaadJobs).set({ status: 'removed' }).where(eq(s.ustaadJobs.code, j.code));
    await expectCode(listUstaadJobApplicants(t(), a, j.code, {}), 'NOT_FOUND');
    const open = await postUstaadJob(t(), a, job({ title: 'Spare helper' }));
    await db
      .update(s.ustaadMembers)
      .set({ restrictedMode: 'review' })
      .where(eq(s.ustaadMembers.id, a.memberId));
    await expectCode(listUstaadJobApplicants(t(), a, open.code, {}), 'USTAAD_RESTRICTED');
    await db
      .update(s.ustaadMembers)
      .set({ restrictedMode: 'none' })
      .where(eq(s.ustaadMembers.id, a.memberId));
  });

  it('security: a pre-verified level shows no verified tick (same rule as member cards)', async () => {
    const j = await postUstaadJob(t(), a, job({ title: 'Apprentice' }));
    const p = await extraMember('Pawan Sen');
    await applyToUstaadJob(t(), p, j.code, { sharePhone: false, voiceIntroMediaId: null });
    // Back at a pre-verified level after applying (a staff level review): the tick goes, the application stays.
    await db
      .update(s.ustaadMembers)
      .set({ verificationState: 'verified', level: 'ustaad_pending' })
      .where(eq(s.ustaadMembers.id, p.memberId));
    const list = await listUstaadJobApplicants(t(), a, j.code, {});
    expect(list.items[0]?.member).toMatchObject({ displayName: 'Pawan Sen', verified: false });
  });

  it('each new application rings the employer once (ustaad.job_application); a repeat tap does not', async () => {
    const j = await postUstaadJob(t(), a, job({ title: 'Denter wanted' }));
    await applyToUstaadJob(t(), b, j.code, { sharePhone: false, voiceIntroMediaId: null });
    await applyToUstaadJob(t(), b, j.code, { sharePhone: false, voiceIntroMediaId: null });
    await applyToUstaadJob(t(), c, j.code, { sharePhone: true, voiceIntroMediaId: null });
    const rows = await db
      .select({ link: s.notifications.link, body: s.notifications.body })
      .from(s.notifications)
      .where(
        sql`${s.notifications.userId} = ${a.userId}::uuid and ${s.notifications.kind} = 'ustaad.job_application'
        and ${s.notifications.link} like ${`%/ustaad/jobs/${j.code}`}`,
      );
    expect(rows).toHaveLength(2);
    expect(rows[0]?.body).toContain(j.code);
  });

  it('only the employer lists the applicants (404 for anyone else), newest first, cursor, no phone', async () => {
    const j = await postUstaadJob(t(), a, job({ title: 'AC technician' }));
    await applyToUstaadJob(t(), b, j.code, { sharePhone: false, voiceIntroMediaId: null });
    await applyToUstaadJob(t(), c, j.code, { sharePhone: true, voiceIntroMediaId: null });
    await expectCode(listUstaadJobApplicants(t(), b, j.code, {}), 'NOT_FOUND');
    await expectCode(listUstaadJobApplicants(t(), a, 'UJ-RPR-2026-AAAAAA', {}), 'NOT_FOUND');
    const first = await listUstaadJobApplicants(t(), a, j.code, { limit: 1 });
    expect(first.items).toHaveLength(1);
    expect(first.items[0]).toMatchObject({
      member: { displayName: 'Mahesh Patel', verified: true }, // a verified Karigar (applying needs it)
      status: 'applied',
      sharePhone: true,
    });
    expect(first.next).not.toBeNull();
    const second = await listUstaadJobApplicants(t(), a, j.code, { limit: 1, cursor: first.next });
    expect(second.items[0]?.member).toMatchObject({ displayName: 'Suresh Verma', verified: true });
    expect(second.next).toBeNull();
    expect(JSON.stringify([first, second])).not.toMatch(/\+91|"phone/);
  });
});
describe('employer kind is decided by the server (SIM-P17)', () => {
  it('a workshop owner without a trade account posts as their workshop when no kind is sent', async () => {
    const [w] = await db
      .insert(s.workshops)
      .values({
        cityId: f.raipur,
        slug: 'ustl-garage',
        name: 'Garage L',
        addressLine: 'GE Road',
        area: 'Pandri',
        pincode: '492001',
        location: { lng: 81.66, lat: 21.26 },
        vehicleTypes: ['2W'],
        hours: { open: '09:00', close: '19:00', days: [1] },
      })
      .returning({ id: s.workshops.id });
    const [role] = await db.select({ id: s.roles.id }).from(s.roles).where(eq(s.roles.key, 'workshop_owner'));
    await db
      .insert(s.userRoles)
      .values({ userId: b.userId, roleId: role?.id ?? '', workshopId: w?.id ?? null });
    const posted = await postUstaadJob(t(), b, job({ employer: undefined, title: 'Workshop helper' }));
    expect(posted.status).toBe('open');
    const [row] = await db
      .select({ workshopId: s.ustaadJobs.workshopId, trade: s.ustaadJobs.tradeAccountId })
      .from(s.ustaadJobs)
      .where(eq(s.ustaadJobs.code, posted.code));
    expect(row).toEqual({ workshopId: w?.id, trade: null });
    // A workshop the member holds no grant on stays refused even when named.
    await expectCode(
      postUstaadJob(t(), a, job({ employer: { kind: 'workshop', workshopId: w?.id ?? '' } })),
      'USTAAD_EMPLOYER_REQUIRED',
    );
  });
});

/** Finding 1 of docs/plans/dead-settings.md (founder 2026-12-24): only a workshop in good standing speaks as an employer. */
describe('a paused or suspended workshop is not an employer', () => {
  let boss: { memberId: string; userId: string };
  let workshopId: string;
  let code: string;
  let jobId: string;
  const standing = async (status: 'approved' | 'paused' | 'suspended') => {
    const [w] = await db
      .select({ version: s.workshops.version })
      .from(s.workshops)
      .where(eq(s.workshops.id, workshopId));
    await setWorkshopStanding(t(), {
      scope: { all: true },
      staffUserId: f.staff,
      workshopId,
      status,
      reason: 'Papers under review',
      expectedVersion: w?.version ?? 0,
    });
  };
  const asWorkshop = () => postUstaadJob(t(), boss, job({ employer: { kind: 'workshop', workshopId } }));
  const listed = async (memberId: string) =>
    (await listUstaadJobs(t(), memberId, { limit: 50 })).items.some((j) => j.code === code);

  beforeAll(async () => {
    // A person whose only way to be an employer is this workshop: no trade account, no post-as-self level.
    const user = await ensureUser(db, {
      firebaseUid: 'ustl-standing',
      phone: '+919600098001',
      email: 'ustl-standing@example.com',
      emailVerified: true,
    });
    const m = await joinUstaad(t(), { userId: user.id }, join({ displayName: 'Standing Boss' }), {
      via: 'ustaad',
    });
    boss = { memberId: m.id, userId: user.id };
    const [w] = await db
      .insert(s.workshops)
      .values({
        cityId: f.raipur,
        slug: 'ustl-standing',
        name: 'Standing Garage',
        addressLine: 'GE Road',
        area: 'Pandri',
        pincode: '492001',
        location: { lng: 81.66, lat: 21.26 },
        vehicleTypes: ['2W'],
        hours: { open: '09:00', close: '19:00', days: [1] },
      })
      .returning({ id: s.workshops.id });
    workshopId = w?.id ?? '';
    const [role] = await db.select({ id: s.roles.id }).from(s.roles).where(eq(s.roles.key, 'workshop_owner'));
    await db.insert(s.userRoles).values({ userId: user.id, roleId: role?.id ?? '', workshopId });
    const posted = await asWorkshop();
    code = posted.code;
    jobId = posted.id;
    await saveUstaadItem(t(), a, { kind: 'job', id: jobId });
  });

  it.each(['paused', 'suspended'] as const)(
    '%s: no posting, named or not, and not in the employer list',
    async (to) => {
      await standing(to);
      expect(await ustaadJobEmployerOptions(t(), boss.userId)).toEqual([]);
      await expectCode(asWorkshop(), 'USTAAD_EMPLOYER_REQUIRED');
      await expectCode(postUstaadJob(t(), boss, job({ employer: undefined })), 'USTAAD_WORKSHOP_PAUSED');
      await standing('approved');
      expect(await ustaadJobEmployerOptions(t(), boss.userId)).toEqual([{ kind: 'workshop', workshopId }]);
      expect((await asWorkshop()).status).toBe('open');
    },
  );

  it.each([
    ['paused', '+919600098011'],
    ['suspended', '+919600098012'],
  ] as const)(
    '%s: its owner does not post as a Garage Malik or through a trade account without saying so',
    async (to, phone) => {
      const user = await ensureUser(db, {
        firebaseUid: `ustl-owner-${to}`,
        phone,
        email: `ustl-owner-${to}@example.com`,
        emailVerified: true,
      });
      const m = await joinUstaad(t(), { userId: user.id }, join({ displayName: 'Two Garages' }), {
        via: 'ustaad',
      });
      const owner = { memberId: m.id, userId: user.id };
      await db
        .update(s.ustaadMembers)
        .set({ level: 'master', verificationState: 'verified' })
        .where(eq(s.ustaadMembers.id, m.id));
      const [role] = await db
        .select({ id: s.roles.id })
        .from(s.roles)
        .where(eq(s.roles.key, 'workshop_owner'));
      const garage = async (name: string, status: 'approved' | typeof to) => {
        const [w] = await db
          .insert(s.workshops)
          .values({
            cityId: f.raipur,
            slug: `ustl-${name.toLowerCase()}-${to}`,
            name,
            addressLine: 'GE Road',
            area: 'Pandri',
            pincode: '492001',
            location: { lng: 81.66, lat: 21.26 },
            vehicleTypes: ['2W'],
            hours: { open: '09:00', close: '19:00', days: [1] },
            status,
            ...(status === 'approved'
              ? {}
              : {
                  statusReason: 'Papers under review',
                  statusChangedBy: f.staff,
                  statusChangedAt: new Date(),
                }),
          })
          .returning({ id: s.workshops.id });
        await db
          .insert(s.userRoles)
          .values({ userId: user.id, roleId: role?.id ?? '', workshopId: w?.id ?? '' });
      };
      const unnamed = () => postUstaadJob(t(), owner, job({ employer: undefined }));
      await garage('First', to);
      await expectCode(unnamed(), 'USTAAD_WORKSHOP_PAUSED');
      expect((await postUstaadJob(t(), owner, job({ employer: { kind: 'self' } }))).employer?.kind).toBe(
        'member',
      );
      await db
        .insert(s.tradeAccounts)
        .values({ userId: user.id, status: 'verified', businessName: 'Owner Auto', businessType: 'garage' });
      await expectCode(unnamed(), 'USTAAD_WORKSHOP_PAUSED');
      expect((await postUstaadJob(t(), owner, job({ employer: { kind: 'trade' } }))).status).toBe('open');
      // Another workshop of theirs in good standing is the employer, as before.
      await garage('Second', 'approved');
      expect((await unnamed()).employer).toMatchObject({ name: 'Second', verified: true });
    },
  );

  it('its open jobs are hidden from everyone else while it is paused, and come back unchanged', async () => {
    const row = () => db.select().from(s.ustaadJobs).where(eq(s.ustaadJobs.id, jobId));
    const before = await row();
    expect(await listed(a.memberId)).toBe(true);
    await standing('paused');
    expect(await listed(a.memberId)).toBe(false);
    await expectCode(getUstaadJob(t(), a.memberId, code), 'NOT_FOUND');
    await expectCode(
      applyToUstaadJob(t(), a, code, { sharePhone: false, voiceIntroMediaId: null }),
      'NOT_FOUND',
    );
    const saved = await listUstaadSavedItems(t(), a, { kind: 'job', limit: 50 });
    expect(saved.items.map((i) => i.id)).not.toContain(jobId);
    // A staff reader sees what members see in the list; the poster keeps their own job, told that others do not see it.
    const staff = { kind: 'staff' as const, userId: f.staff, scope: { all: true as const }, moderate: null };
    expect(
      (await listUstaadJobs(t(), staff, { limit: 50, city: 'RPR' })).items.map((j) => j.code),
    ).not.toContain(code);
    await expectCode(getUstaadJob(t(), staff, code), 'NOT_FOUND');
    // A moderator opens it by code, like a held one.
    expect((await getUstaadJob(t(), { ...staff, moderate: { all: true } }, code)).code).toBe(code);
    expect(await listed(boss.memberId)).toBe(true);
    expect((await getUstaadJob(t(), boss.memberId, code)).hiddenFromOthers).toBe(true);
    // Nothing was written to the job, so it is simply back when the workshop is.
    expect(await row()).toEqual(before);
    await standing('approved');
    expect(await listed(a.memberId)).toBe(true);
    expect((await getUstaadJob(t(), boss.memberId, code)).hiddenFromOthers).toBe(false);
    expect((await getUstaadJob(t(), a.memberId, code)).hiddenFromOthers).toBe(false);
    expect((await listUstaadSavedItems(t(), a, { kind: 'job', limit: 50 })).items.map((i) => i.id)).toContain(
      jobId,
    );
  });

  it('a job paused by its poster cannot be opened again while the workshop is suspended', async () => {
    await moveUstaadJob(t(), boss, code, 'paused');
    await standing('suspended');
    await expectCode(moveUstaadJob(t(), boss, code, 'open'), 'USTAAD_EMPLOYER_REQUIRED');
    await standing('approved');
    expect((await moveUstaadJob(t(), boss, code, 'open')).status).toBe('open');
  });
});
