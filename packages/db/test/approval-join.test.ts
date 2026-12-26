/**
 * Founder 2026-12-26: approval makes the person a member (spec 23 § 4a-quater). Invented people and numbers only.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { APPLICATION_CONSENT_SOURCE } from '@mechdost/shared/ustaad/approval-join';
import {
  approveMechanicApplication,
  joinUstaad,
  leaveUstaad,
  myMechanicApplication,
  submitMechanicApplication,
  syncRbacCatalogue,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;
let n = 0;

async function user(verified = true): Promise<string> {
  n += 1;
  const [u] = await db
    .insert(s.users)
    .values({
      firebaseUid: `appr-${String(n)}`,
      phone: `+9198300${String(n).padStart(5, '0')}`,
      name: `Test Mistri ${String(n)}`,
      phoneVerifiedAt: verified ? new Date() : null,
    })
    .returning({ id: s.users.id });
  if (!u) throw new Error('no user');
  return u.id;
}

const FORM = {
  name: 'Test Mistri',
  pincode: '492001',
  specialities: ['two_wheeler', 'engine'],
  yearsClaimed: 4,
  serviceRadiusKm: 5,
  track: 'apprentice' as const,
  workPlace: 'home_roadside' as const,
  profileConsent: true as const,
};

async function apply(userId: string, over: Partial<Parameters<typeof submitMechanicApplication>[1]> = {}) {
  const { code } = await submitMechanicApplication(t(), { userId, ...FORM, ...over });
  const [a] = await db.select().from(s.partnerApplications).where(eq(s.partnerApplications.code, code));
  if (!a) throw new Error('no application');
  return a;
}

const approve = (a: { code: string; version: number }) =>
  approveMechanicApplication(t(), {
    scope: { all: true },
    code: a.code,
    expectedVersion: a.version,
    staffUserId: f.staff,
  });

const members = (userId: string) =>
  db.select().from(s.ustaadMembers).where(eq(s.ustaadMembers.userId, userId));
const consentsOf = (userId: string) => db.select().from(s.consents).where(eq(s.consents.userId, userId));
const statusOf = async (code: string) =>
  (await db.select().from(s.partnerApplications).where(eq(s.partnerApplications.code, code)))[0]?.status;
const welcomes = (userId: string) =>
  db
    .select()
    .from(s.notificationOutbox)
    .where(
      and(
        eq(s.notificationOutbox.recipientUserId, userId),
        eq(s.notificationOutbox.templateKey, 'account.mechanic_welcome'),
      ),
    );

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  f = await seedServiceFixture(db);
  await db.insert(s.ustaadReachCities).values({ cityId: f.raipur, enabled: true }).onConflictDoNothing();
});

afterAll(async () => {
  await client.close();
});

describe('approval makes the applicant a member', () => {
  it('creates one membership from the form and records only the consent the person gave', async () => {
    const u = await user();
    const a = await apply(u);
    const r = await approve(a);
    expect(r).toEqual({ membership: { created: true }, applicantUserId: u });
    const [m, extra] = await members(u);
    expect(extra).toBeUndefined();
    expect(m).toMatchObject({
      displayName: 'Test Mistri',
      track: 'apprentice',
      workPlace: 'home_roadside',
      verificationState: 'unverified',
      showGarage: false,
      status: 'active',
      yearsClaimed: 4,
    });
    expect((await consentsOf(u)).map((c) => [c.purpose, c.granted, c.source])).toEqual([
      ['ustaad_profile', true, APPLICATION_CONSENT_SOURCE],
    ]);
  });

  it('two staff at once: one approval wins, one membership', async () => {
    const u = await user();
    const a = await apply(u);
    const results = await Promise.allSettled([approve(a), approve(a)]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await members(u)).toHaveLength(1);
  });

  it('without the consent the approval stands and nobody is made a member', async () => {
    const u = await user();
    const a = await apply(u, { profileConsent: undefined });
    expect((await approve(a)).membership).toEqual({ created: false, reason: 'no_consent' });
    expect(await statusOf(a.code)).toBe('approved');
    expect(await members(u)).toHaveLength(0);
    expect((await myMechanicApplication(t(), u))?.join).toMatchObject({
      track: 'apprentice',
      workPlace: 'home_roadside',
      yearsClaimed: 4,
    });
  });

  it('a consent taken back before the decision counts as none', async () => {
    const u = await user();
    const a = await apply(u);
    await db.insert(s.consents).values({
      userId: u,
      purpose: 'ustaad_profile',
      granted: false,
      noticeVersion: '2026-11-26',
      source: 'account',
      createdAt: new Date(Date.now() + 1000),
    });
    expect((await approve(a)).membership).toEqual({ created: false, reason: 'no_consent' });
  });

  it('an application that never asked track and place leaves the join to the person, with defaults', async () => {
    const u = await user();
    const a = await apply(u, { track: undefined, workPlace: undefined });
    expect((await approve(a)).membership).toEqual({ created: false, reason: 'details_missing' });
    expect((await myMechanicApplication(t(), u))?.join).toMatchObject({ track: 'ustaad', workPlace: 'shop' });
  });

  it('the account lost its verified phone: approved, not joined', async () => {
    const u = await user();
    const a = await apply(u);
    await db.update(s.users).set({ phoneVerifiedAt: null }).where(eq(s.users.id, u));
    expect((await approve(a)).membership).toEqual({ created: false, reason: 'phone_not_verified' });
    expect(await statusOf(a.code)).toBe('approved');
  });

  it('a person who joined meanwhile stays the one member; a person who left is not put back', async () => {
    const u = await user();
    const a = await apply(u);
    const body = {
      track: 'ustaad' as const,
      specialities: ['engine' as const],
      displayName: 'Own Join',
      showGarage: false,
      pincode: '492001',
      areaLabel: 'Raipur',
      yearsClaimed: 1,
      workPlace: 'shop' as const,
      verifyMethods: [],
      consents: {
        ustaad_profile: true as const,
        ustaad_directory: false,
        ustaad_training: false,
        ustaad_offers: false,
      },
    };
    await joinUstaad(t(), { userId: u }, body, { via: 'ustaad' });
    expect((await approve(a)).membership).toEqual({ created: false, reason: 'already_member' });
    expect(await members(u)).toHaveLength(1);

    const gone = await user();
    const b = await apply(gone);
    await joinUstaad(t(), { userId: gone }, body, { via: 'ustaad' });
    await leaveUstaad(t(), { userId: gone });
    expect((await approve(b)).membership).toEqual({ created: false, reason: 'left_network' });
    expect((await members(gone))[0]?.status).toBe('left');
  });

  it('a banned account: approved, still banned, nothing changes', async () => {
    const u = await user();
    const a = await apply(u);
    await joinUstaad(
      t(),
      { userId: u },
      {
        track: 'ustaad',
        specialities: ['engine'],
        displayName: 'Banned Test',
        showGarage: false,
        pincode: '492001',
        areaLabel: 'Raipur',
        yearsClaimed: 1,
        workPlace: 'shop',
        verifyMethods: [],
        consents: {
          ustaad_profile: true,
          ustaad_directory: false,
          ustaad_training: false,
          ustaad_offers: false,
        },
      },
      { via: 'ustaad' },
    );
    await db.update(s.ustaadMembers).set({ status: 'banned' }).where(eq(s.ustaadMembers.userId, u));
    expect((await approve(a)).membership).toEqual({ created: false, reason: 'banned' });
    expect((await members(u))[0]?.status).toBe('banned');
  });

  it('a refusal inside the join (reserved name) never rolls the approval back', async () => {
    const u = await user();
    const a = await apply(u, { name: 'MechDost Support' });
    expect((await approve(a)).membership).toEqual({ created: false, reason: 'name_reserved' });
    expect(await statusOf(a.code)).toBe('approved');
    expect(await members(u)).toHaveLength(0);
    const log = await db
      .select()
      .from(s.auditLog)
      .where(and(eq(s.auditLog.entityId, a.id), eq(s.auditLog.action, 'partner_application.membership')));
    expect(log[0]?.after).toEqual({ created: false, reason: 'name_reserved' });
  });

  it('a closed city: approved, not joined, and the half-made member is gone', async () => {
    const u = await user();
    const a = await apply(u);
    const raipur = eq(s.ustaadReachCities.cityId, f.raipur);
    await db.update(s.ustaadReachCities).set({ enabled: false }).where(raipur);
    expect((await approve(a)).membership).toEqual({ created: false, reason: 'region_closed' });
    expect(await members(u)).toHaveLength(0);
    await db.update(s.ustaadReachCities).set({ enabled: true }).where(raipur);
  });

  it('never both messages: the welcome goes only when the approval message did not', async () => {
    const u = await user();
    await approve(await apply(u));
    const approvals = await db
      .select()
      .from(s.notificationOutbox)
      .where(
        and(
          eq(s.notificationOutbox.recipientUserId, u),
          eq(s.notificationOutbox.templateKey, 'partner.application_approved'),
        ),
      );
    expect(approvals.length + (await welcomes(u)).length).toBeLessThanOrEqual(1);
  });
});
