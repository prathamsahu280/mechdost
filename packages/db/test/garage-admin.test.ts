/**
 * Admin → My Garage (spec 08, 2026-11-29): catalogue edits (compare-and-set, audited, marked as edited so the seed's
 * `--update` leaves them), paper lead days, the owner-flag queue (keep or void; a void is an append-only row and the
 * entry stops counting; the owner and the workshop get notices) and the suspect-odometer queue.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import type { InspectionInput } from '@mechdost/shared/garage';
import { istDateString } from '@mechdost/shared/time';
import {
  addFlag,
  createServiceRequest,
  createVehicle,
  decideProposal,
  events,
  getGarage,
  grantRole,
  listFlags,
  listGarageParts,
  listPaperRules,
  listSuspectReadings,
  proposeSlot,
  receiveVehicle,
  recordInspection,
  resolveFlag,
  reviewSuspectReading,
  saveGaragePart,
  syncRbacCatalogue,
  savePaperRule,
  type Tx,
} from '../src/repo';
import { loadGaragePartsSeed, seedGarageParts } from '../src/garage-parts-seed';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { addWorkshop, seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
let main: { id: string; slug: string };
const t = () => db as unknown as Tx;
const TODAY = istDateString(new Date());
let keyN = 0;

const OPEN_DATE = (() => {
  for (let i = 1; i < 9; i += 1) {
    const d = istDateString(new Date(Date.now() + i * 86_400_000));
    if (new Date(`${d}T00:00:00Z`).getUTCDay() !== 0) return d;
  }
  throw new Error('no open date');
})();
const step = (code: string, version: number) => ({
  workshopIds: [main.id],
  code,
  expectedVersion: version,
  staffUserId: f.staff,
});

async function myVehicle(odometerKm = 14_000) {
  await db
    .update(s.vehicles)
    .set({ deletedAt: new Date(), isPrimary: false })
    .where(eq(s.vehicles.userId, f.customer));
  return createVehicle(t(), f.customer, {
    type: '2W' as const,
    fuel: 'petrol' as const,
    make: 'Hero',
    model: 'Splendor',
    variant: null,
    year: 2023,
    registration: 'CG04AB1234',
    odometerKm,
  });
}

async function bookedRequest(vehicleId: string) {
  keyN += 1;
  const r = await createServiceRequest(t(), {
    userId: f.customer,
    idempotencyKey: `garage-admin-${String(keyN).padStart(8, '0')}`,
    request: {
      workshopSlug: main.slug,
      vehicleType: '2W',
      vehicleId,
      vehicle: 'Hero Splendor',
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
  let v = (
    await proposeSlot(t(), {
      ...step(r.code, r.version),
      date: OPEN_DATE,
      slot: 'morning' as const,
      lowPaise: 80_000,
      highPaise: 150_000,
      note: null,
    })
  ).version;
  v = (await decideProposal(t(), { userId: f.customer, code: r.code, accept: true, expectedVersion: v }))
    .version;
  return { code: r.code, version: v };
}

const inspection = (over: Partial<InspectionInput> = {}): InspectionInput => ({
  odometerKm: 14_500,
  checks: [{ partCode: 'brake_pads', measurementValue: 3.0, bucket: null, note: null }],
  ...over,
});

/** A workshop-written brake check on a fresh vehicle; returns the vehicle and the check's id. */
async function inspectedVehicle() {
  const v = await myVehicle();
  const b = await bookedRequest(v.id);
  await receiveVehicle(t(), { ...step(b.code, b.version), odometerKm: 14_500 });
  await recordInspection(t(), {
    requestCode: b.code,
    workshopIds: [main.id],
    userId: f.staff,
    input: inspection(),
    today: TODAY,
  });
  const g = await getGarage(t(), f.customer, v.id, TODAY);
  const checkId = g.parts.find((p) => p.code === 'brake_pads')?.checkId;
  if (!checkId) throw new Error('no check');
  return { v, b, checkId };
}

const noticesOf = (userId: string, kind: string) =>
  db
    .select()
    .from(s.notifications)
    .where(and(eq(s.notifications.userId, userId), eq(s.notifications.kind, kind)));

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  f = await seedServiceFixture(db);
  main = await addWorkshop(db, f, { name: 'Main Garage', gstin: '22AAAAA0000A1Z5' });
  await seedGarageParts(t(), loadGaragePartsSeed());
  await syncRbacCatalogue(t());
});
afterAll(async () => {
  await client.close();
});

describe('parts catalogue', () => {
  it('lists a segment and saves an edit with compare-and-set, an audit row and the edited mark', async () => {
    const rows = await listGarageParts(t(), '2w_motorcycle');
    const brake = rows.find((r) => r.code === 'brake_pads');
    expect(brake).toBeDefined();
    expect(brake?.edited).toBe(false);
    if (!brake) return;
    const input = {
      nameEn: brake.nameEn,
      nameHi: brake.nameHi,
      kmInterval: 15_000,
      monthInterval: brake.monthInterval,
      severeFactorPct: 70,
      newX100: brake.newX100,
      limitX100: brake.limitX100,
      warnX100: brake.warnX100,
      safetyCritical: true,
      confidence: 'verified' as const,
      active: true,
      expectedVersion: brake.version,
    };
    const saved = await saveGaragePart(t(), { partId: brake.id, staffUserId: f.staff, input });
    expect(saved.version).toBe(brake.version + 1);
    const after = (await listGarageParts(t(), '2w_motorcycle')).find((r) => r.id === brake.id);
    expect(after).toMatchObject({
      kmInterval: 15_000,
      severeFactorPct: 70,
      confidence: 'verified',
      edited: true,
    });
    // The same version again is stale, and nothing changes.
    await expect(
      saveGaragePart(t(), { partId: brake.id, staffUserId: f.staff, input: { ...input, kmInterval: 1 } }),
    ).rejects.toMatchObject({ status: 409, code: 'STALE_VERSION' });
    expect(
      await db.$count(
        s.auditLog,
        and(eq(s.auditLog.action, 'garage.part_saved'), eq(s.auditLog.entityId, brake.id)),
      ),
    ).toBe(1);
    expect(await db.$count(events, eq(events.event, 'admin_garage_part_saved'))).toBe(1);
    // The seed's refresh leaves an edited row alone.
    await seedGarageParts(t(), loadGaragePartsSeed(), { update: true });
    const again = (await listGarageParts(t(), '2w_motorcycle')).find((r) => r.id === brake.id);
    expect(again?.kmInterval).toBe(15_000);
  });

  it('refuses limits on a condition part and an unknown id', async () => {
    const rows = await listGarageParts(t(), 'car');
    const bucket = rows.find((r) => r.unit === 'bucket');
    expect(bucket).toBeDefined();
    if (!bucket) return;
    await expect(
      saveGaragePart(t(), {
        partId: bucket.id,
        staffUserId: f.staff,
        input: {
          nameEn: bucket.nameEn,
          nameHi: bucket.nameHi,
          kmInterval: bucket.kmInterval,
          monthInterval: bucket.monthInterval,
          severeFactorPct: bucket.severeFactorPct,
          newX100: 500,
          limitX100: null,
          warnX100: null,
          safetyCritical: bucket.safetyCritical,
          confidence: bucket.confidence,
          active: true,
          expectedVersion: bucket.version,
        },
      }),
    ).rejects.toMatchObject({ status: 422, code: 'GARAGE_BUCKET_NO_LIMITS' });
    await expect(
      saveGaragePart(t(), {
        partId: '00000000-0000-7000-8000-000000000000',
        staffUserId: f.staff,
        input: {
          nameEn: 'Part',
          nameHi: 'पार्ट',
          kmInterval: null,
          monthInterval: null,
          severeFactorPct: 100,
          newX100: null,
          limitX100: null,
          warnX100: null,
          safetyCritical: false,
          confidence: 'md_default',
          active: true,
          expectedVersion: 1,
        },
      }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe('paper rules', () => {
  it('edits the lead days with compare-and-set and an audit row', async () => {
    const rules = await listPaperRules(t());
    expect(rules.map((r) => r.kind)).toContain('puc');
    const puc = rules.find((r) => r.kind === 'puc');
    if (!puc) throw new Error('no puc rule');
    const saved = await savePaperRule(t(), {
      kind: 'puc',
      staffUserId: f.staff,
      input: { leadDays: [20, 7, 2], commercialOnly: false, expectedVersion: puc.version },
    });
    expect(saved.version).toBe(puc.version + 1);
    expect((await listPaperRules(t())).find((r) => r.kind === 'puc')?.leadDays).toEqual([20, 7, 2]);
    await expect(
      savePaperRule(t(), {
        kind: 'puc',
        staffUserId: f.staff,
        input: { leadDays: [10], commercialOnly: false, expectedVersion: puc.version },
      }),
    ).rejects.toMatchObject({ status: 409, code: 'STALE_VERSION' });
    expect(await db.$count(s.auditLog, eq(s.auditLog.action, 'garage.paper_rule_saved'))).toBe(1);
  });
});

describe('flags review', () => {
  it('lists an open flag with a masked vehicle and the workshop, then a void removes the part check and tells both sides', async () => {
    // The workshop's own person, so the workshop hears about the void.
    await grantRole(t(), { userId: f.other, role: 'workshop_owner', workshopId: main.id, grantedBy: null });
    const { v, checkId } = await inspectedVehicle();
    await addFlag(t(), f.customer, v.id, {
      target: 'part_check',
      targetId: checkId,
      reason: 'wrong_reading',
      note: 'The pads were changed last month',
    });
    const open = await listFlags(t(), { status: 'open' });
    const row = open.items.find((i) => i.targetId === checkId);
    expect(row).toMatchObject({
      status: 'open',
      target: 'part_check',
      reason: 'wrong_reading',
      canVoid: true,
      vehicle: { name: 'Hero Splendor', registrationLast4: '1234' },
      workshop: { name: 'Main Garage' },
      entry: { partCode: 'brake_pads' },
    });
    if (!row) return;
    // The plate is never in the answer beyond its last four characters.
    expect(JSON.stringify(row)).not.toContain('CG04AB1234');
    await resolveFlag(t(), {
      flagId: row.id,
      staffUserId: f.staff,
      input: { action: 'void', reason: 'wrong_reading', expectedVersion: row.version },
    });
    const g = await getGarage(t(), f.customer, v.id, TODAY);
    expect(g.parts.find((p) => p.code === 'brake_pads')?.checkId ?? null).toBeNull();
    // Append-only: the check is still there; a review row says it was voided.
    expect(await db.$count(s.vehiclePartChecks, eq(s.vehiclePartChecks.id, checkId))).toBe(1);
    expect(
      await db.$count(s.vehiclePartCheckReviews, eq(s.vehiclePartCheckReviews.partCheckId, checkId)),
    ).toBe(1);
    const done = (await listFlags(t(), { status: 'resolved' })).items.find((i) => i.id === row.id);
    expect(done).toMatchObject({ status: 'reviewed', resolution: 'voided', canVoid: false });
    expect(await noticesOf(f.customer, 'garage.flag_voided')).toHaveLength(1);
    expect(await noticesOf(f.other, 'garage.entry_voided')).toHaveLength(1);
    // Decided once: a second decision is refused and nothing is written twice.
    await expect(
      resolveFlag(t(), {
        flagId: row.id,
        staffUserId: f.staff,
        input: { action: 'keep', reason: 'verified', expectedVersion: row.version },
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(await noticesOf(f.customer, 'garage.flag_voided')).toHaveLength(1);
    expect(await db.$count(events, eq(events.event, 'admin_garage_flag_resolved'))).toBeGreaterThanOrEqual(1);
  });

  it('keep closes the flag, the entry stands, and only the owner is told', async () => {
    const { v, checkId } = await inspectedVehicle();
    await addFlag(t(), f.customer, v.id, {
      target: 'part_check',
      targetId: checkId,
      reason: 'wrong_part',
      note: null,
    });
    const row = (await listFlags(t(), { status: 'open' })).items.find((i) => i.targetId === checkId);
    if (!row) throw new Error('no flag');
    const before = (await noticesOf(f.other, 'garage.entry_voided')).length;
    await resolveFlag(t(), {
      flagId: row.id,
      staffUserId: f.staff,
      input: { action: 'keep', reason: 'verified', expectedVersion: row.version },
    });
    const g = await getGarage(t(), f.customer, v.id, TODAY);
    expect(g.parts.find((p) => p.code === 'brake_pads')?.checkId).toBe(checkId);
    expect((await noticesOf(f.other, 'garage.entry_voided')).length).toBe(before);
    expect(await noticesOf(f.customer, 'garage.flag_kept')).toHaveLength(1);
  });

  it('a stale version is 409 and a foreign id is 404; a service request flag cannot be voided', async () => {
    const { v, b } = await inspectedVehicle();
    const sr = (
      await db
        .select({ id: s.serviceRequests.id })
        .from(s.serviceRequests)
        .where(eq(s.serviceRequests.code, b.code))
    )[0];
    if (!sr) throw new Error('no request');
    await addFlag(t(), f.customer, v.id, {
      target: 'service_request',
      targetId: sr.id,
      reason: 'not_my_visit',
      note: null,
    });
    const row = (await listFlags(t(), { status: 'open' })).items.find((i) => i.targetId === sr.id);
    if (!row) throw new Error('no flag');
    expect(row.canVoid).toBe(false);
    expect(row.entry.requestCode).toBe(b.code);
    await expect(
      resolveFlag(t(), {
        flagId: row.id,
        staffUserId: f.staff,
        input: { action: 'void', reason: 'other', expectedVersion: row.version },
      }),
    ).rejects.toMatchObject({ status: 422, code: 'GARAGE_CANNOT_VOID' });
    await expect(
      resolveFlag(t(), {
        flagId: row.id,
        staffUserId: f.staff,
        input: { action: 'keep', reason: 'other', expectedVersion: row.version + 5 },
      }),
    ).rejects.toMatchObject({ status: 409, code: 'STALE_VERSION' });
    await expect(
      resolveFlag(t(), {
        flagId: '00000000-0000-7000-8000-000000000000',
        staffUserId: f.staff,
        input: { action: 'keep', reason: 'other', expectedVersion: 1 },
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('voiding a flagged odometer reading voids it for good and the vehicle falls back', async () => {
    const v = await myVehicle(14_000);
    const b = await bookedRequest(v.id);
    await receiveVehicle(t(), { ...step(b.code, b.version), odometerKm: 18_900 });
    const reading = (
      await db.select().from(s.vehicleOdometerLog).where(eq(s.vehicleOdometerLog.vehicleId, v.id))
    ).find((r) => r.km === 18_900);
    if (!reading) throw new Error('no reading');
    await addFlag(t(), f.customer, v.id, {
      target: 'odometer',
      targetId: reading.id,
      reason: 'wrong_reading',
      note: null,
    });
    const row = (await listFlags(t(), { status: 'open' })).items.find((i) => i.targetId === reading.id);
    expect(row?.entry.km).toBe(18_900);
    if (!row) return;
    await resolveFlag(t(), {
      flagId: row.id,
      staffUserId: f.staff,
      input: { action: 'void', reason: 'wrong_reading', expectedVersion: row.version },
    });
    const [rv] = await db
      .select()
      .from(s.vehicleOdometerReviews)
      .where(eq(s.vehicleOdometerReviews.readingId, reading.id));
    expect(rv).toMatchObject({ decision: 'void' });
    const [veh] = await db.select().from(s.vehicles).where(eq(s.vehicles.id, v.id));
    expect(veh?.odometerKm).toBe(14_000);
  });
});

describe('suspect odometer readings', () => {
  it('lists a suspect reading with the previous trusted reading and the pace, and confirm makes it count', async () => {
    const v = await myVehicle(14_000);
    const b = await bookedRequest(v.id);
    await receiveVehicle(t(), { ...step(b.code, b.version), odometerKm: 900_000 });
    const open = await listSuspectReadings(t(), { status: 'open' });
    const row = open.items.find((i) => i.vehicle.id === v.id);
    expect(row).toMatchObject({
      km: 900_000,
      source: 'workshop',
      decision: null,
      workshop: { name: 'Main Garage' },
      requestCode: b.code,
    });
    if (!row) return;
    await reviewSuspectReading(t(), {
      readingId: row.id,
      staffUserId: f.staff,
      input: { decision: 'confirm', reason: 'verified' },
    });
    expect((await listSuspectReadings(t(), { status: 'open' })).items.some((i) => i.id === row.id)).toBe(
      false,
    );
    const done = (await listSuspectReadings(t(), { status: 'resolved' })).items.find((i) => i.id === row.id);
    expect(done?.decision).toBe('confirm');
    await expect(
      reviewSuspectReading(t(), {
        readingId: row.id,
        staffUserId: f.staff,
        input: { decision: 'void', reason: 'other' },
      }),
    ).rejects.toMatchObject({ status: 409, code: 'ODOMETER_REVIEWED' });
    expect(await db.$count(events, eq(events.event, 'admin_garage_odometer_reviewed'))).toBe(1);
  });

  it('a reading that is not suspect is not in this queue (404)', async () => {
    const v = await myVehicle(14_000);
    const b = await bookedRequest(v.id);
    await receiveVehicle(t(), { ...step(b.code, b.version), odometerKm: 14_300 });
    const reading = (
      await db.select().from(s.vehicleOdometerLog).where(eq(s.vehicleOdometerLog.vehicleId, v.id))
    ).find((r) => r.km === 14_300);
    if (!reading) throw new Error('no reading');
    await expect(
      reviewSuspectReading(t(), {
        readingId: reading.id,
        staffUserId: f.staff,
        input: { decision: 'void', reason: 'other' },
      }),
    ).rejects.toMatchObject({ status: 404 });
  });
});
