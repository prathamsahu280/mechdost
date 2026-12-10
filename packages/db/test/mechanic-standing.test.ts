/**
 * Mechanic standing (audit batch B 2026-12-02; founder: "pause or suspend any shop, workshop or mechanic with a reason,
 * history kept"): the state machine, compare-and-set on version, the append-only history row, the audit entry, city
 * scope (404 outside the caller's cities), the database rule that only an approved mechanic can leave `approved`, and
 * the effect (a suspended mechanic loses Mechanic Network eligibility; resuming gives it back).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import {
  approveMechanicApplication,
  listAdminMechanics,
  setMechanicStanding,
  submitMechanicApplication,
  syncRbacCatalogue,
  ustaadEligibilityOf,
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

async function approvedMechanic(): Promise<{ userId: string; code: string; id: string }> {
  n += 1;
  const [u] = await db
    .insert(s.users)
    .values({
      firebaseUid: `mstand-${String(n)}`,
      phone: `+9198300${String(n).padStart(5, '0')}`,
      name: `Mistri ${String(n)}`,
      phoneVerifiedAt: new Date(),
    })
    .returning({ id: s.users.id });
  const r = await submitMechanicApplication(t(), {
    userId: u!.id,
    name: 'Raju Sahu',
    pincode: '492001',
    specialities: ['two_wheeler', 'engine'],
    yearsClaimed: 4,
    serviceRadiusKm: 5,
    note: 'Near Gudhiyari.',
  });
  await approveMechanicApplication(t(), {
    scope: { all: true },
    code: r.code,
    expectedVersion: 1,
    staffUserId: f.staff,
  });
  const [row] = await db
    .select({ id: s.partnerApplications.id })
    .from(s.partnerApplications)
    .where(eq(s.partnerApplications.code, r.code));
  return { userId: u!.id, code: r.code, id: row!.id };
}

const versionOf = async (code: string) =>
  (
    await db
      .select({ v: s.partnerApplications.version })
      .from(s.partnerApplications)
      .where(eq(s.partnerApplications.code, code))
  )[0]!.v;

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await syncRbacCatalogue(t());
  f = await seedServiceFixture(db);
});

afterAll(async () => {
  await client.close();
});

describe('mechanic standing', () => {
  it('suspends with a reason, keeps history and audit, takes away network access; resume gives it back', async () => {
    const m = await approvedMechanic();
    expect((await ustaadEligibilityOf(t(), m.userId)).eligible).toBe(true);
    const v = await versionOf(m.code);
    const out = await setMechanicStanding(t(), {
      scope: { all: true },
      code: m.code,
      to: 'suspended',
      reasonCode: 'quality_complaints',
      reason: 'Three customers complained this week',
      expectedVersion: v,
      staffUserId: f.staff,
    });
    expect(out.standing).toBe('suspended');
    expect((await ustaadEligibilityOf(t(), m.userId)).eligible).toBe(false);
    const events = await db
      .select()
      .from(s.partnerStatusEvents)
      .where(
        and(eq(s.partnerStatusEvents.partnerKind, 'mechanic'), eq(s.partnerStatusEvents.partnerId, m.id)),
      );
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      fromStatus: 'approved',
      toStatus: 'suspended',
      reasonCode: 'quality_complaints',
    });
    const audits = await db.select().from(s.auditLog).where(eq(s.auditLog.entityId, m.id));
    expect(audits.some((a) => a.action === 'partner.status_changed')).toBe(true);

    await setMechanicStanding(t(), {
      scope: { all: true },
      code: m.code,
      to: 'approved',
      reasonCode: 'issue_resolved',
      reason: 'Spoke to him, sorted out',
      expectedVersion: out.version,
      staffUserId: f.staff,
    });
    expect((await ustaadEligibilityOf(t(), m.userId)).eligible).toBe(true);
    const [listed] = (await listAdminMechanics(t(), { scope: { all: true } })).filter(
      (x) => x.code === m.code,
    );
    expect(listed?.standing).toBe('approved');
    expect(listed?.history.map((h) => h.to)).toEqual(['approved', 'suspended']);
  });

  it('refuses a stale version, a wrong transition, a short reason, the worker-only code', async () => {
    const m = await approvedMechanic();
    const v = await versionOf(m.code);
    const base = {
      scope: { all: true } as const,
      code: m.code,
      reasonCode: 'missed_offers' as const,
      reason: 'Missed several jobs',
      staffUserId: f.staff,
    };
    await expect(
      setMechanicStanding(t(), { ...base, to: 'paused', expectedVersion: v - 1 }),
    ).rejects.toMatchObject({
      code: 'STALE_VERSION',
    });
    await expect(
      setMechanicStanding(t(), { ...base, to: 'approved', expectedVersion: v }),
    ).rejects.toMatchObject({
      code: 'STATUS_TRANSITION',
    });
    await expect(
      setMechanicStanding(t(), { ...base, to: 'paused', reason: 'no', expectedVersion: v }),
    ).rejects.toMatchObject({ code: 'STATUS_REASON' });
    await expect(
      setMechanicStanding(t(), { ...base, to: 'paused', reasonCode: 'pause_ended', expectedVersion: v }),
    ).rejects.toMatchObject({ code: 'STATUS_REASON_CODE' });
  });

  it('is 404 outside the caller’s cities and for a code that is not an approved mechanic', async () => {
    const m = await approvedMechanic();
    const v = await versionOf(m.code);
    const input = {
      code: m.code,
      to: 'paused' as const,
      reasonCode: 'partner_request' as const,
      reason: 'Asked for a break',
      expectedVersion: v,
      staffUserId: f.staff,
    };
    await expect(
      setMechanicStanding(t(), { ...input, scope: { all: false, cityIds: [] } }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      setMechanicStanding(t(), { ...input, code: 'NOPE-1', scope: { all: true } }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await listAdminMechanics(t(), { scope: { all: false, cityIds: [] } })).toEqual([]);
  });

  it('the database refuses a standing on an application that is not an approved mechanic', async () => {
    const [u] = await db
      .insert(s.users)
      .values({
        firebaseUid: 'mstand-new',
        phone: '+919830099999',
        name: 'New Mistri',
        phoneVerifiedAt: new Date(),
      })
      .returning({ id: s.users.id });
    const r = await submitMechanicApplication(t(), {
      userId: u!.id,
      name: 'Waiting Mistri',
      pincode: '492001',
      specialities: ['two_wheeler'],
      yearsClaimed: 2,
      serviceRadiusKm: 5,
      note: 'Near Gudhiyari.',
    });
    await expect(
      db
        .update(s.partnerApplications)
        .set({ standing: 'paused' })
        .where(eq(s.partnerApplications.code, r.code)),
    ).rejects.toThrow();
  });
});

describe('a mechanic whose PIN has no delivery row', () => {
  it('still shows in the admin list, flagged as not on the delivery list', async () => {
    const m = await approvedMechanic();
    await db
      .update(s.partnerApplications)
      .set({ pincode: '495999' })
      .where(eq(s.partnerApplications.id, m.id));
    const rows = await listAdminMechanics(t(), { scope: { all: true } });
    const mine = rows.find((r) => r.code === m.code);
    expect(mine?.pincodeKnown).toBe(false);
    const scoped = await listAdminMechanics(t(), { scope: { all: false, cityIds: [f.raipur] } });
    expect(scoped.some((r) => r.code === m.code)).toBe(true);
  });
});
