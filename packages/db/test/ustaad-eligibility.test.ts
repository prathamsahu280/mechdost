/**
 * Founder 2026-12-06 (reverses 2026-11-30): the Mechanic Network is only for approved mechanics. Eligible = a mechanic
 * application that staff approved; a workshop owner or staff grant never counts. Plain customers are not. Also the real
 * "Apply as a mechanic" path: a signed-in submit and the staff approval.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { loadKeyring } from '../src/crypto';
import {
  approveMechanicApplication,
  getApplication,
  grantRole,
  rejectApplication,
  setWorkshopStanding,
  mapMechanicApplications,
  myMechanicApplication,
  submitMechanicApplication,
  syncRbacCatalogue,
  ustaadEligibilityOf,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { addWorkshop, seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;
let n = 0;

async function user(verified = true): Promise<{ id: string; phone: string }> {
  n += 1;
  const phone = `+9198200${String(n).padStart(5, '0')}`;
  const [u] = await db
    .insert(s.users)
    .values({
      firebaseUid: `elig-${String(n)}`,
      phone,
      name: `Mistri ${String(n)}`,
      phoneVerifiedAt: verified ? new Date() : null,
    })
    .returning({ id: s.users.id });
  if (!u) throw new Error('no user');
  return { id: u.id, phone };
}

const KEYRING = loadKeyring({
  DATA_ENCRYPTION_KEYS: `k1:${randomBytes(32).toString('base64')}`,
  DATA_ENCRYPTION_KEY_ID: 'k1',
  DATA_INDEX_KEY: randomBytes(32).toString('base64'),
});

const APPLY = {
  name: 'Raju Sahu',
  pincode: '492001',
  specialities: ['two_wheeler', 'engine', 'electrical'],
  yearsClaimed: 6,
  serviceRadiusKm: 5 as const,
  note: 'Gudhiyari side.',
};

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  f = await seedServiceFixture(db);
});

afterAll(async () => {
  await client.close();
});

describe('ustaadEligibilityOf', () => {
  it('refuses a plain customer', async () => {
    const u = await user();
    expect(await ustaadEligibilityOf(t(), u.id)).toEqual({ eligible: false, via: null });
  });

  it('refuses a workshop owner and a workshop staff member (founder 2026-12-06, reverses 2026-11-30)', async () => {
    const w = await addWorkshop(db, f);
    const owner = await user();
    const staff = await user();
    await grantRole(t(), { userId: owner.id, role: 'workshop_owner', workshopId: w.id, grantedBy: f.staff });
    await grantRole(t(), { userId: staff.id, role: 'workshop_staff', workshopId: w.id, grantedBy: f.staff });
    expect(await ustaadEligibilityOf(t(), owner.id)).toEqual({ eligible: false, via: null });
    expect(await ustaadEligibilityOf(t(), staff.id)).toEqual({ eligible: false, via: null });
  });

  it('a workshop owner who is also an approved mechanic gets in through the mechanic approval (Q-USTAAD-WS-1)', async () => {
    const w = await addWorkshop(db, f);
    const both = await user();
    await grantRole(t(), { userId: both.id, role: 'workshop_owner', workshopId: w.id, grantedBy: f.staff });
    const r = await submitMechanicApplication(t(), { userId: both.id, ...APPLY });
    await approveMechanicApplication(t(), {
      scope: { all: true },
      code: r.code,
      expectedVersion: 1,
      staffUserId: f.staff,
    });
    expect(await ustaadEligibilityOf(t(), both.id)).toEqual({ eligible: true, via: 'mechanic_application' });
    // Suspending the workshop does not touch the mechanic approval (the two are separate now).
    const [row] = await db
      .select({ version: s.workshops.version })
      .from(s.workshops)
      .where(eq(s.workshops.id, w.id));
    await setWorkshopStanding(t(), {
      scope: { all: true },
      staffUserId: f.staff,
      workshopId: w.id,
      status: 'suspended',
      reason: 'quality_complaints',
      expectedVersion: row?.version ?? 1,
    });
    expect((await ustaadEligibilityOf(t(), both.id)).eligible).toBe(true);
  });

  it('a submitted application is not enough; an approved one is; a rejected one is not', async () => {
    const a = await user();
    const r = await submitMechanicApplication(t(), { userId: a.id, ...APPLY });
    expect(r.status).toBe('new');
    expect((await ustaadEligibilityOf(t(), a.id)).eligible).toBe(false);
    await approveMechanicApplication(t(), {
      scope: { all: true },
      code: r.code,
      expectedVersion: 1,
      staffUserId: f.staff,
      note: 'Checked on the phone',
    });
    expect(await ustaadEligibilityOf(t(), a.id)).toEqual({ eligible: true, via: 'mechanic_application' });

    const b = await user();
    const rb = await submitMechanicApplication(t(), { userId: b.id, ...APPLY });
    await rejectApplication(t(), {
      scope: { all: true },
      code: rb.code,
      expectedVersion: 1,
      staffUserId: f.staff,
      reasonCode: 'documents_invalid',
    });
    expect((await ustaadEligibilityOf(t(), b.id)).eligible).toBe(false);
  });

  it('an approved mechanic application filed by another account never counts for this one', async () => {
    const a = await user();
    const other = await user();
    const r = await submitMechanicApplication(t(), { userId: other.id, ...APPLY });
    await approveMechanicApplication(t(), {
      scope: { all: true },
      code: r.code,
      expectedVersion: 1,
      staffUserId: f.staff,
    });
    expect((await ustaadEligibilityOf(t(), a.id)).eligible).toBe(false);
  });
});

describe('submitMechanicApplication / approveMechanicApplication', () => {
  it('needs a verified phone, keeps one open application per account and writes the account phone', async () => {
    const unverified = await user(false);
    await expect(submitMechanicApplication(t(), { userId: unverified.id, ...APPLY })).rejects.toMatchObject({
      code: 'VERIFICATION_REQUIRED',
    });
    const u = await user();
    const r = await submitMechanicApplication(t(), { userId: u.id, ...APPLY });
    const [row] = await db.select().from(s.partnerApplications).where(eq(s.partnerApplications.code, r.code));
    expect(row).toMatchObject({ kind: 'mechanic', phone: u.phone, applicantUserId: u.id, status: 'new' });
    await expect(submitMechanicApplication(t(), { userId: u.id, ...APPLY })).rejects.toMatchObject({
      code: 'APPLICATION_OPEN',
    });
  });

  it('stores the selected skills, years and radius as typed fields and shows them to the account and to the link', async () => {
    const u = await user();
    const r = await submitMechanicApplication(t(), { userId: u.id, ...APPLY });
    const [row] = await db.select().from(s.partnerApplications).where(eq(s.partnerApplications.code, r.code));
    expect(row).toMatchObject({
      specialities: ['two_wheeler', 'engine', 'electrical'],
      yearsClaimed: 6,
      serviceRadiusKm: 5,
      details: 'Gudhiyari side.',
    });
    const mine = await myMechanicApplication(t(), u.id);
    expect(mine).toMatchObject({
      pincode: '492001',
      specialities: ['two_wheeler', 'engine', 'electrical'],
      yearsClaimed: 6,
      serviceRadiusKm: 5,
    });
    const detail = await getApplication(t(), { all: true }, r.code, KEYRING);
    expect(detail.mechanic).toEqual({
      vehicles: ['two_wheeler'],
      work: ['engine', 'electrical'],
      yearsExperience: 6,
      areas: ['492001', '5 km'],
    });
    expect(detail.details).toBe('Gudhiyari side.');
    await mapMechanicApplications(t(), { dryRun: false });
    const [link] = await db
      .select({ prefill: s.ustaadApplicationLinks.prefill })
      .from(s.ustaadApplicationLinks)
      .where(eq(s.ustaadApplicationLinks.applicationId, row?.id ?? ''));
    expect(link?.prefill).toMatchObject({
      specialities: ['two_wheeler', 'engine', 'electrical'],
      yearsClaimed: 6,
      serviceRadiusKm: 5,
    });
  });

  it('refuses codes outside the network list and out-of-range years or radius at the database', async () => {
    const u = await user();
    await expect(
      submitMechanicApplication(t(), { userId: u.id, ...APPLY, specialities: ['not_a_code'] }),
    ).rejects.toThrow();
    await expect(
      submitMechanicApplication(t(), { userId: u.id, ...APPLY, yearsClaimed: 61 }),
    ).rejects.toThrow();
    await expect(
      submitMechanicApplication(t(), { userId: u.id, ...APPLY, serviceRadiusKm: 7 }),
    ).rejects.toThrow();
  });

  it('keeps old free-text applications readable (typed fields null)', async () => {
    const u = await user();
    await db.insert(s.partnerApplications).values({
      code: `PA-RPR-2026-OLD${u.phone.slice(-4)}`,
      kind: 'mechanic',
      name: 'Old Mistri',
      phone: u.phone,
      pincode: '492001',
      details: 'Bike mechanic for 6 years in Gudhiyari, Raipur.',
      applicantUserId: u.id,
      applicantClaimedAt: new Date(),
      consentAt: new Date(),
    });
    const mine = await myMechanicApplication(t(), u.id);
    expect(mine).toMatchObject({ specialities: null, yearsClaimed: null, serviceRadiusKm: null });
  });

  it('approves only mechanic applications, checks the version and writes the audit row', async () => {
    const u = await user();
    const r = await submitMechanicApplication(t(), { userId: u.id, ...APPLY });
    await expect(
      approveMechanicApplication(t(), {
        scope: { all: true },
        code: r.code,
        expectedVersion: 9,
        staffUserId: f.staff,
      }),
    ).rejects.toMatchObject({ code: 'STALE_APPLICATION' });
    await approveMechanicApplication(t(), {
      scope: { all: true },
      code: r.code,
      expectedVersion: 1,
      staffUserId: f.staff,
    });
    const [app] = await db
      .select({ id: s.partnerApplications.id, status: s.partnerApplications.status })
      .from(s.partnerApplications)
      .where(eq(s.partnerApplications.code, r.code));
    expect(app?.status).toBe('approved');
    const audit = await db
      .select()
      .from(s.auditLog)
      .where(eq(s.auditLog.entityId, app?.id ?? ''));
    expect(audit.map((a) => a.action)).toContain('partner_application.approved');
    // An approved application cannot be approved again.
    await expect(
      approveMechanicApplication(t(), {
        scope: { all: true },
        code: r.code,
        expectedVersion: 2,
        staffUserId: f.staff,
      }),
    ).rejects.toThrow();
  });
});
