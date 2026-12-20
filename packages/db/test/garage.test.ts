/**
 * My Garage v3 (design 2026-11-29, spec 01 / 06 / 14): the parts catalogue seed (add-only), papers CRUD with
 * compare-and-set, owner and workshop part checks (a workshop writes only on a request it holds, never on a foreign
 * one), the monotonic odometer log and its sync from "vehicle received", flags, the merged service history, reminder
 * preferences and state. Every foreign id is a 404 and nothing changes.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import type { InspectionInput, PartCheckInput } from '@mechdost/shared/garage';
import { istDateString } from '@mechdost/shared/time';
import {
  actOnReminder,
  addFlag,
  addOwnerOdometer,
  addOwnerPartCheck,
  addServiceLog,
  advanceJob,
  billJob,
  createPaper,
  createServiceRequest,
  createVehicle,
  updateVehicle,
  decideEstimate,
  decideProposal,
  deletePaper,
  getGarage,
  getMyServiceRequest,
  getReminderPrefs,
  listGarage,
  proposeSlot,
  putReminderPrefs,
  receiveVehicle,
  recordInspection,
  sendEstimate,
  updatePaper,
  voidOdometerReading,
  type Tx,
} from '../src/repo';
import { expandGarageParts, loadGaragePartsSeed, seedGarageParts } from '../src/garage-parts-seed';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { addWorkshop, seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;
const TODAY = istDateString(new Date());
const W: Record<string, { id: string; slug: string }> = {};
let keyN = 0;

const addDays = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

const vehicleInput = (over: Record<string, unknown> = {}) => ({
  type: '2W' as const,
  fuel: 'petrol' as const,
  make: 'Hero',
  model: 'Splendor',
  variant: null,
  year: 2023,
  registration: null,
  odometerKm: 14_000,
  ...over,
});
/** A fresh vehicle; older ones of the same user are retired first (an account holds at most 10). */
async function myVehicle(user = f.customer, over: Record<string, unknown> = {}) {
  await db
    .update(s.vehicles)
    .set({ deletedAt: new Date(), isPrimary: false })
    .where(eq(s.vehicles.userId, user));
  return createVehicle(t(), user, vehicleInput(over));
}

const paperInput = (over: Record<string, unknown> = {}) => ({
  kind: 'insurance_tp' as const,
  validUntil: addDays(TODAY, 20),
  issuer: 'ICICI Lombard',
  last4: '4821',
  insuredValuePaise: null,
  ncbPercent: 20,
  premiumPaise: 245_000,
  notNeeded: false,
  ...over,
});

const ownerCheck = (over: Partial<PartCheckInput> = {}): PartCheckInput => ({
  partCode: 'tyre',
  measurementValue: 3.3,
  bucket: null,
  odometerKm: null,
  checkedOn: null,
  note: null,
  ...over,
});

const OPEN_DATE = (() => {
  for (let i = 1; i < 9; i += 1) {
    const d = istDateString(new Date(Date.now() + i * 86_400_000));
    if (new Date(`${d}T00:00:00Z`).getUTCDay() !== 0) return d;
  }
  throw new Error('no open date');
})();

const step = (code: string, version: number, key = 'main') => ({
  workshopIds: [W[key]!.id],
  code,
  expectedVersion: version,
  staffUserId: f.staff,
});

async function bookedRequest(vehicleId: string | null) {
  keyN += 1;
  const r = await createServiceRequest(t(), {
    userId: f.customer,
    idempotencyKey: `garage-key-${String(keyN).padStart(8, '0')}`,
    request: {
      workshopSlug: W.main!.slug,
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

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  f = await seedServiceFixture(db);
  W.main = await addWorkshop(db, f, { name: 'Main Garage', gstin: '22AAAAA0000A1Z5' });
  W.other = await addWorkshop(db, f, { name: 'Other Garage' });
  await seedGarageParts(t(), loadGaragePartsSeed());
});
afterAll(async () => {
  await client.close();
});

describe('parts catalogue seed', () => {
  it('expands the research table to one row per segment and code', () => {
    const rows = expandGarageParts(loadGaragePartsSeed());
    const keys = new Set(rows.map((r) => `${r.segment}/${r.code}`));
    expect(keys.size).toBe(rows.length);
    const tyre = rows.find((r) => r.segment === 'car' && r.code === 'tyre');
    expect(tyre).toMatchObject({ newX100: 800, limitX100: 160, warnX100: 230, safetyCritical: true });
    expect(rows.filter((r) => r.confidence === 'md_default').length).toBeGreaterThan(0);
  });

  it('is add-only: a second run adds nothing and an admin edit is kept', async () => {
    const again = await seedGarageParts(t(), loadGaragePartsSeed());
    expect(again.added).toBe(0);
    await db
      .update(s.garageParts)
      .set({ kmInterval: 5000, updatedBy: f.staff })
      .where(and(eq(s.garageParts.segment, '2w_motorcycle'), eq(s.garageParts.code, 'engine_oil')));
    await seedGarageParts(t(), loadGaragePartsSeed(), { update: true });
    const [oil] = await db
      .select()
      .from(s.garageParts)
      .where(and(eq(s.garageParts.segment, '2w_motorcycle'), eq(s.garageParts.code, 'engine_oil')));
    expect(oil?.kmInterval).toBe(5000);
    await db
      .update(s.garageParts)
      .set({ kmInterval: 4000, updatedBy: null })
      .where(and(eq(s.garageParts.segment, '2w_motorcycle'), eq(s.garageParts.code, 'engine_oil')));
  });
});

describe('papers', () => {
  it('creates, shows Watch inside the lead window and Due once expired, and refuses a duplicate kind', async () => {
    const v = await myVehicle();
    const p = await createPaper(t(), f.customer, v.id, paperInput(), TODAY);
    let g = await getGarage(t(), f.customer, v.id, TODAY);
    const ins = g.papers.find((x) => x.kind === 'insurance_tp');
    expect(ins).toMatchObject({ status: 'watch', daysLeft: 20, last4: '4821', hasCopy: false, id: p.id });
    expect(g.papers.find((x) => x.kind === 'puc')).toMatchObject({ status: 'add', id: null });
    expect(g.papers.some((x) => x.kind === 'fitness')).toBe(false);
    await expect(createPaper(t(), f.customer, v.id, paperInput(), TODAY)).rejects.toMatchObject({
      code: 'PAPER_EXISTS',
    });
    const u = await updatePaper(
      t(),
      f.customer,
      v.id,
      p.id,
      { version: p.version, validUntil: addDays(TODAY, -3) },
      TODAY,
    );
    g = await getGarage(t(), f.customer, v.id, TODAY);
    expect(g.papers.find((x) => x.kind === 'insurance_tp')?.status).toBe('due');
    await expect(
      updatePaper(t(), f.customer, v.id, p.id, { version: p.version, issuer: 'X' }, TODAY),
    ).rejects.toMatchObject({ code: 'STALE_VERSION' });
    await deletePaper(t(), f.customer, v.id, p.id, u.version);
    g = await getGarage(t(), f.customer, v.id, TODAY);
    expect(g.papers.find((x) => x.kind === 'insurance_tp')?.status).toBe('add');
  });

  it("another customer's vehicle and paper are 404 for read, create, update and delete", async () => {
    const v = await myVehicle();
    const p = await createPaper(t(), f.customer, v.id, paperInput(), TODAY);
    await expect(getGarage(t(), f.other, v.id, TODAY)).rejects.toMatchObject({ status: 404 });
    await expect(createPaper(t(), f.other, v.id, paperInput({ kind: 'puc' }), TODAY)).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      updatePaper(t(), f.other, v.id, p.id, { version: 1, issuer: 'Hacker' }, TODAY),
    ).rejects.toMatchObject({ status: 404 });
    await expect(deletePaper(t(), f.other, v.id, p.id, 1)).rejects.toMatchObject({ status: 404 });
    const [row] = await db.select().from(s.vehiclePapers).where(eq(s.vehiclePapers.id, p.id));
    expect(row).toMatchObject({ issuer: 'ICICI Lombard', deletedAt: null });
  });

  it('giving a date to a paper marked not needed makes it needed again, not a CHECK_VIOLATION (Q-AUDIT-1 item 4)', async () => {
    const v = await myVehicle();
    const p = await createPaper(
      t(),
      f.customer,
      v.id,
      paperInput({ kind: 'fitness', validUntil: null, notNeeded: true }),
      TODAY,
    );
    await updatePaper(
      t(),
      f.customer,
      v.id,
      p.id,
      { version: p.version, validUntil: addDays(TODAY, 90) },
      TODAY,
    );
    const g = await getGarage(t(), f.customer, v.id, TODAY);
    expect(g.papers.find((x) => x.kind === 'fitness')).toMatchObject({ status: 'good', notNeeded: false });
  });

  it('a paper marked not needed has no date and scores as not needed', async () => {
    const v = await myVehicle();
    await expect(
      createPaper(t(), f.customer, v.id, paperInput({ kind: 'licence', notNeeded: true }), TODAY),
    ).rejects.toMatchObject({ code: 'PAPER_NOT_NEEDED_DATE' });
    await createPaper(
      t(),
      f.customer,
      v.id,
      paperInput({ kind: 'licence', validUntil: null, notNeeded: true }),
      TODAY,
    );
    const g = await getGarage(t(), f.customer, v.id, TODAY);
    expect(g.papers.find((x) => x.kind === 'licence')?.status).toBe('not_needed');
  });
});

describe('owner part checks', () => {
  it('stores the measurement, derives life left and shows it with the source; unchecked parts stay Not checked', async () => {
    const v = await myVehicle();
    await addOwnerPartCheck(t(), f.customer, v.id, ownerCheck(), TODAY);
    const g = await getGarage(t(), f.customer, v.id, TODAY);
    const tyre = g.parts.find((p) => p.code === 'tyre');
    // tread 3.3 mm between 1.6 limit and 5.0 new = 50 %.
    expect(tyre).toMatchObject({
      lifeLeftPct: 50,
      status: 'watch',
      source: 'owner',
      workshopName: null,
      measurement: { value: 3.3, unit: 'mm' },
    });
    expect(g.parts.find((p) => p.code === 'brake_pads')).toMatchObject({
      status: 'not_checked',
      lifeLeftPct: null,
      lastCheckedAt: null,
    });
    expect(g.score.total).toBeNull();
    expect(g.score.parts.reason).toBe('not_enough_checked');
  });

  it('a bucket part takes a condition; an unknown part, a number for a bucket part and a future date are refused', async () => {
    const v = await myVehicle();
    await addOwnerPartCheck(
      t(),
      f.customer,
      v.id,
      ownerCheck({ partCode: 'engine_oil', measurementValue: null, bucket: 'fair' }),
      TODAY,
    );
    const g = await getGarage(t(), f.customer, v.id, TODAY);
    expect(g.parts.find((p) => p.code === 'engine_oil')).toMatchObject({ lifeLeftPct: 55, bucket: 'fair' });
    await expect(
      addOwnerPartCheck(t(), f.customer, v.id, ownerCheck({ partCode: 'cvt_belt' }), TODAY),
    ).rejects.toMatchObject({ code: 'UNKNOWN_PART' });
    await expect(
      addOwnerPartCheck(
        t(),
        f.customer,
        v.id,
        ownerCheck({ partCode: 'engine_oil', measurementValue: 2 }),
        TODAY,
      ),
    ).rejects.toMatchObject({ code: 'PART_NEEDS_BUCKET' });
    await expect(
      addOwnerPartCheck(t(), f.customer, v.id, ownerCheck({ checkedOn: addDays(TODAY, 2) }), TODAY),
    ).rejects.toMatchObject({ code: 'DATE_IN_FUTURE' });
  });

  it("another customer cannot add a check to someone's vehicle", async () => {
    const v = await myVehicle();
    await expect(addOwnerPartCheck(t(), f.other, v.id, ownerCheck(), TODAY)).rejects.toMatchObject({
      status: 404,
    });
    expect(await db.$count(s.vehiclePartChecks, eq(s.vehiclePartChecks.vehicleId, v.id))).toBe(0);
  });

  it('part checks are append-only', async () => {
    const v = await myVehicle();
    const c = await addOwnerPartCheck(t(), f.customer, v.id, ownerCheck(), TODAY);
    await expect(
      db.update(s.vehiclePartChecks).set({ lifeLeftPct: 99 }).where(eq(s.vehiclePartChecks.id, c.id)),
    ).rejects.toThrow();
  });
});

describe('odometer log', () => {
  it('is monotonic: a lower reading is refused and the vehicle only moves up', async () => {
    const v = await myVehicle(f.customer, { odometerKm: 10_000 });
    await addOwnerOdometer(t(), f.customer, v.id, { km: 10_500, readOn: null }, TODAY);
    await expect(
      addOwnerOdometer(t(), f.customer, v.id, { km: 10_400, readOn: null }, TODAY),
    ).rejects.toMatchObject({
      code: 'ODOMETER_BELOW_LAST',
    });
    const [row] = await db.select().from(s.vehicles).where(eq(s.vehicles.id, v.id));
    expect(row?.odometerKm).toBe(10_500);
  });

  it('two racing readings never leave the log going down', async () => {
    const v = await myVehicle(f.customer, { odometerKm: 1_000 });
    await Promise.allSettled([
      addOwnerOdometer(t(), f.customer, v.id, { km: 2_000, readOn: null }, TODAY),
      addOwnerOdometer(t(), f.customer, v.id, { km: 1_500, readOn: null }, TODAY),
    ]);
    const rows = await db
      .select()
      .from(s.vehicleOdometerLog)
      .where(eq(s.vehicleOdometerLog.vehicleId, v.id))
      .orderBy(s.vehicleOdometerLog.createdAt);
    const kms = rows.map((r) => r.km);
    expect(kms).toEqual([...kms].sort((a, b) => a - b));
    const [row] = await db.select().from(s.vehicles).where(eq(s.vehicles.id, v.id));
    expect(row?.odometerKm).toBe(Math.max(...kms));
  });
});

describe('workshop inspection', () => {
  it('writes workshop-source checks and an odometer reading on a request the workshop holds, shown to the owner', async () => {
    const v = await myVehicle();
    const b = await bookedRequest(v.id);
    await receiveVehicle(t(), { ...step(b.code, b.version), odometerKm: 14_500 });
    // "Vehicle received" syncs the reading to the vehicle's log.
    const [afterRecv] = await db.select().from(s.vehicles).where(eq(s.vehicles.id, v.id));
    expect(afterRecv?.odometerKm).toBe(14_500);
    expect(
      await db.$count(
        s.vehicleOdometerLog,
        and(eq(s.vehicleOdometerLog.vehicleId, v.id), eq(s.vehicleOdometerLog.source, 'workshop')),
      ),
    ).toBe(1);
    const res = await recordInspection(t(), {
      requestCode: b.code,
      workshopIds: [W.main!.id],
      userId: f.staff,
      input: inspection(),
      today: TODAY,
    });
    expect(res).toMatchObject({ checks: 1, odometerRecorded: false });
    const g = await getGarage(t(), f.customer, v.id, TODAY);
    expect(g.parts.find((p) => p.code === 'brake_pads')).toMatchObject({
      source: 'workshop',
      workshopName: 'Main Garage',
      workshopNameHi: expect.stringMatching(/^वर्कशॉप /) as unknown,
      measurement: { value: 3, unit: 'mm' },
    });
    expect(g.vehicle.odometerKm).toBe(14_500);
  });

  it('another workshop, an unknown code and a request without a saved vehicle are all 404', async () => {
    const v = await myVehicle();
    const b = await bookedRequest(v.id);
    await receiveVehicle(t(), { ...step(b.code, b.version), odometerKm: 14_500 });
    const attempt = (code: string, workshopIds: string[]) =>
      recordInspection(t(), {
        requestCode: code,
        workshopIds,
        userId: f.staff,
        input: inspection(),
        today: TODAY,
      });
    await expect(attempt(b.code, [W.other!.id])).rejects.toMatchObject({ status: 404 });
    await expect(attempt('SR-RPR-2026-AAAAAA', [W.main!.id])).rejects.toMatchObject({ status: 404 });
    const noVehicle = await bookedRequest(null);
    await receiveVehicle(t(), { ...step(noVehicle.code, noVehicle.version), odometerKm: 100 });
    await expect(attempt(noVehicle.code, [W.main!.id])).rejects.toMatchObject({ status: 404 });
    expect(await db.$count(s.vehiclePartChecks, eq(s.vehiclePartChecks.vehicleId, v.id))).toBe(0);
  });

  it('is refused before the vehicle is at the workshop, and an odometer below the last reading is refused', async () => {
    const v = await myVehicle();
    const b = await bookedRequest(v.id);
    await expect(
      recordInspection(t(), {
        requestCode: b.code,
        workshopIds: [W.main!.id],
        userId: f.staff,
        input: inspection(),
        today: TODAY,
      }),
    ).rejects.toMatchObject({ code: 'INSPECTION_STATE' });
    await receiveVehicle(t(), { ...step(b.code, b.version), odometerKm: 14_500 });
    await expect(
      recordInspection(t(), {
        requestCode: b.code,
        workshopIds: [W.main!.id],
        userId: f.staff,
        input: inspection({ odometerKm: 9_000 }),
        today: TODAY,
      }),
    ).rejects.toMatchObject({ status: 409, code: 'ODOMETER_ALREADY_SET' });
    expect(await db.$count(s.vehiclePartChecks, eq(s.vehiclePartChecks.vehicleId, v.id))).toBe(0);
  });

  it('the owner can flag a workshop row once; a foreign user and an owner-written row are 404', async () => {
    const v = await myVehicle();
    const own = await addOwnerPartCheck(t(), f.customer, v.id, ownerCheck(), TODAY);
    const b = await bookedRequest(v.id);
    await receiveVehicle(t(), { ...step(b.code, b.version), odometerKm: 14_500 });
    await recordInspection(t(), {
      requestCode: b.code,
      workshopIds: [W.main!.id],
      userId: f.staff,
      input: inspection(),
      today: TODAY,
    });
    const g = await getGarage(t(), f.customer, v.id, TODAY);
    const checkId = g.parts.find((p) => p.code === 'brake_pads')?.checkId;
    expect(checkId).toBeTruthy();
    const flag = {
      target: 'part_check' as const,
      targetId: checkId!,
      reason: 'wrong_reading' as const,
      note: null,
    };
    const first = await addFlag(t(), f.customer, v.id, flag);
    expect(first.created).toBe(true);
    expect((await addFlag(t(), f.customer, v.id, flag)).created).toBe(false);
    await expect(addFlag(t(), f.other, v.id, flag)).rejects.toMatchObject({ status: 404 });
    await expect(addFlag(t(), f.customer, v.id, { ...flag, targetId: own.id })).rejects.toMatchObject({
      status: 404,
    });
    expect(await db.$count(s.vehicleRecordFlags, eq(s.vehicleRecordFlags.vehicleId, v.id))).toBe(1);
  });
});

describe('odometer safeguards (one wrong workshop reading must not lock the owner out)', () => {
  const inspectAt = (code: string, odometerKm: number) =>
    recordInspection(t(), {
      requestCode: code,
      workshopIds: [W.main!.id],
      userId: f.staff,
      input: { odometerKm, checks: [] },
      today: TODAY,
    });
  const readingsOf = (vehicleId: string) =>
    db.select().from(s.vehicleOdometerLog).where(eq(s.vehicleOdometerLog.vehicleId, vehicleId));
  const vehicleKm = async (vehicleId: string) =>
    (await db.select().from(s.vehicles).where(eq(s.vehicles.id, vehicleId)))[0]?.odometerKm;

  it('a reading the owner flagged stops counting and the vehicle falls back', async () => {
    const v = await myVehicle(f.customer, { odometerKm: 14_000 });
    const b = await bookedRequest(v.id);
    await receiveVehicle(t(), { ...step(b.code, b.version), odometerKm: 18_900 });
    expect(await vehicleKm(v.id)).toBe(18_900);
    const bad = (await readingsOf(v.id)).find((r) => r.km === 18_900)!;
    await addFlag(t(), f.customer, v.id, {
      target: 'odometer',
      targetId: bad.id,
      reason: 'wrong_reading',
      note: null,
    });
    expect(await vehicleKm(v.id)).toBe(14_000);
    await expect(
      addOwnerOdometer(t(), f.customer, v.id, { km: 14_500, readOn: null }, TODAY),
    ).resolves.toEqual({
      km: 14_500,
    });
  });

  it('a suspect reading on an earlier job does not lock the next arrival (the floor uses trusted readings only)', async () => {
    const v = await myVehicle(f.customer, { odometerKm: 14_000 });
    const first = await bookedRequest(v.id);
    await receiveVehicle(t(), { ...step(first.code, first.version), odometerKm: 999_999 });
    const second = await bookedRequest(v.id);
    await receiveVehicle(t(), { ...step(second.code, second.version), odometerKm: 14_500 });
    expect(await vehicleKm(v.id)).toBe(14_500);
  });

  it('a workshop reading far above the trend is stored as suspect, not used, until staff confirm it', async () => {
    const v = await myVehicle(f.customer, { odometerKm: 14_000 });
    const b = await bookedRequest(v.id);
    await receiveVehicle(t(), { ...step(b.code, b.version), odometerKm: 999_999 });
    const row = (await readingsOf(v.id)).find((r) => r.km === 999_999)!;
    expect(row.suspect).toBe(true);
    expect(await vehicleKm(v.id)).toBe(14_000);
    await addOwnerOdometer(t(), f.customer, v.id, { km: 14_300, readOn: null }, TODAY);
    await voidOdometerReading(t(), {
      staffUserId: f.staff,
      readingId: row.id,
      decision: 'confirm',
      reason: 'verified',
    });
    expect(await vehicleKm(v.id)).toBe(999_999);
    await expect(
      voidOdometerReading(t(), {
        staffUserId: f.staff,
        readingId: row.id,
        decision: 'void',
        reason: 'wrong_reading',
      }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('staff can void a reading; the vehicle falls back and the reading is gone from the sums', async () => {
    const v = await myVehicle(f.customer, { odometerKm: 14_000 });
    const b = await bookedRequest(v.id);
    await receiveVehicle(t(), { ...step(b.code, b.version), odometerKm: 17_000 });
    const row = (await readingsOf(v.id)).find((r) => r.km === 17_000)!;
    await voidOdometerReading(t(), {
      staffUserId: f.staff,
      readingId: row.id,
      decision: 'void',
      reason: 'wrong_vehicle',
    });
    expect(await vehicleKm(v.id)).toBe(14_000);
    await expect(
      voidOdometerReading(t(), {
        staffUserId: f.staff,
        readingId: '00000000-0000-4000-8000-000000000000',
        decision: 'void',
        reason: 'other',
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('one workshop reading per request: stepped readings in one request are refused, a repeat of the same km is fine', async () => {
    const v = await myVehicle(f.customer, { odometerKm: 14_000 });
    const b = await bookedRequest(v.id);
    await receiveVehicle(t(), { ...step(b.code, b.version), odometerKm: 14_100 });
    await expect(inspectAt(b.code, 18_000)).rejects.toMatchObject({
      status: 409,
      code: 'ODOMETER_ALREADY_SET',
    });
    await expect(inspectAt(b.code, 22_000)).rejects.toMatchObject({
      status: 409,
      code: 'ODOMETER_ALREADY_SET',
    });
    expect(await inspectAt(b.code, 14_100)).toMatchObject({ odometerRecorded: false });
    expect((await readingsOf(v.id)).filter((r) => r.source === 'workshop')).toHaveLength(1);
    expect(await vehicleKm(v.id)).toBe(14_100);
  });

  it("a request's own readings never feed its jump check (the trend comes from earlier trusted readings)", async () => {
    const v = await myVehicle(f.customer, { odometerKm: 14_000 });
    await addOwnerOdometer(t(), f.customer, v.id, { km: 14_000, readOn: null }, TODAY);
    const b = await bookedRequest(v.id);
    // 14,000 -> 19,500 is above the 5,000 km allowance whatever the request itself recorded before.
    await receiveVehicle(t(), { ...step(b.code, b.version), odometerKm: 19_500 });
    const row = (await readingsOf(v.id)).find((r) => r.km === 19_500)!;
    expect(row.suspect).toBe(true);
    expect(await vehicleKm(v.id)).toBe(14_000);
  });

  it('inspections are refused once the job is billed (409 JOB_CLOSED)', async () => {
    const v = await myVehicle();
    const b = await bookedRequest(v.id);
    await receiveVehicle(t(), { ...step(b.code, b.version), odometerKm: 14_100 });
    await db.update(s.serviceRequests).set({ status: 'billed' }).where(eq(s.serviceRequests.code, b.code));
    await expect(inspectAt(b.code, 14_200)).rejects.toMatchObject({ status: 409, code: 'JOB_CLOSED' });
    expect(await db.$count(s.vehiclePartChecks, eq(s.vehiclePartChecks.vehicleId, v.id))).toBe(0);
  });
});

describe('service history', () => {
  it('merges a billed MechDost job (verified) with owner-logged visits, newest first', async () => {
    const v = await myVehicle();
    const b = await bookedRequest(v.id);
    let ver = (await receiveVehicle(t(), { ...step(b.code, b.version), odometerKm: 14_500 })).version;
    const sent = await sendEstimate(t(), {
      ...step(b.code, ver),
      lines: [
        { description: 'Engine oil 1 L', serviceKey: null, qty: 1, unitPaise: 45_000, gstRateBp: 1800 },
      ],
    });
    const view = await getMyServiceRequest(t(), f.customer, b.code, 'en');
    ver = (
      await decideEstimate(t(), {
        userId: f.customer,
        code: b.code,
        decision: {
          revision: 1,
          version: sent.version,
          consent: true,
          decisions: (view.estimate?.items ?? []).map((i) => ({
            itemId: i.id,
            decision: 'approved' as const,
          })),
        },
      })
    ).version;
    ver = (await advanceJob(t(), { ...step(b.code, ver), to: 'in_progress' })).version;
    ver = (await advanceJob(t(), { ...step(b.code, ver), to: 'ready' })).version;
    const bill = await billJob(t(), step(b.code, ver));
    await addServiceLog(
      t(),
      f.customer,
      v.id,
      {
        date: addDays(TODAY, -90),
        km: 12_000,
        title: 'Chain lube and tighten',
        items: [{ name: 'Chain lube', qty: 1 }],
        labourPaise: 15_000,
        partsPaise: 5_000,
        workshopName: 'Local garage',
      },
      TODAY,
    );
    const g = await getGarage(t(), f.customer, v.id, TODAY);
    expect(g.history.map((h) => h.source)).toEqual(['workshop', 'owner']);
    expect(g.history[0]).toMatchObject({
      requestCode: b.code,
      km: 14_500,
      totalPaise: bill.totalPaise,
      workshop: 'Main Garage',
      // The workshop's Hindi name rides along for /hi (hard rule 10); owner entries keep their own words only.
      workshopHi: expect.stringMatching(/^वर्कशॉप /) as unknown,
      items: [{ name: 'Engine oil 1 L', qty: 1 }],
    });
    expect(g.history[1]).toMatchObject({
      title: 'Chain lube and tighten',
      totalPaise: 20_000,
      requestCode: null,
      workshopHi: null,
    });
    expect(g.cost12mPaise).toBe(bill.totalPaise + 20_000);
    const list = await listGarage(t(), f.customer, TODAY);
    expect(list.find((x) => x.vehicle.id === v.id)).toBeTruthy();
  });
});

describe('scooter or motorcycle (simulation B7, 2026-11-29)', () => {
  it('a scooter gets the scooter parts (CVT belt), never a drive chain or clutch cable', async () => {
    const v = await myVehicle(f.customer, { make: 'Honda', model: 'Activa 6G', bodyStyle: 'scooter' });
    expect(v.bodyStyle).toBe('scooter');
    const g = await getGarage(t(), f.customer, v.id, TODAY);
    expect(g.vehicle.segment).toBe('2w_scooter');
    const codes = g.parts.map((p) => p.code);
    expect(codes).toContain('cvt_belt');
    expect(codes).not.toContain('drive_chain');
    expect(codes).not.toContain('clutch_cable');
  });

  it('body style is only kept for a two-wheeler and follows an edit', async () => {
    const car = await myVehicle(f.customer, {
      type: '4W',
      make: 'Maruti',
      model: 'Dzire',
      bodyStyle: 'scooter',
    });
    expect(car.bodyStyle).toBeNull();
    const bike = await myVehicle(f.customer);
    expect(bike.bodyStyle).toBeNull();
    const edited = await updateVehicle(t(), f.customer, bike.id, bike.version, { bodyStyle: 'scooter' });
    expect(edited.bodyStyle).toBe('scooter');
    const toCar = await updateVehicle(t(), f.customer, bike.id, edited.version, { type: '4W' });
    expect(toCar.bodyStyle).toBeNull();
  });
});

describe('owner-logged service (simulation B1, 2026-11-29)', () => {
  it('a fresh owner entry gives the next service due even while it is not yet a reminder', async () => {
    const v = await myVehicle(f.customer, { odometerKm: 12_450 });
    await addServiceLog(
      t(),
      f.customer,
      v.id,
      {
        date: TODAY,
        km: 12_450,
        title: 'General service',
        items: [],
        labourPaise: 50_000,
        partsPaise: null,
        workshopName: null,
      },
      TODAY,
    );
    const g = await getGarage(t(), f.customer, v.id, TODAY);
    expect(g.reminders.find((r) => r.key === 'service:next')).toBeUndefined();
    expect(g.nextService).toMatchObject({ status: 'upcoming' });
    expect(g.nextService?.dueKm).toBeGreaterThan(12_450);
    expect(g.nextService?.dueDate).not.toBeNull();
  });

  it('parts done at a logged service reset those parts as owner checks on the service day (I1)', async () => {
    const v = await myVehicle(f.customer, { odometerKm: 12_450 });
    const day = addDays(TODAY, -3);
    await addServiceLog(
      t(),
      f.customer,
      v.id,
      {
        date: day,
        km: 12_400,
        title: 'Oil change',
        items: [{ name: 'Engine oil', qty: 1 }],
        partsDone: ['engine_oil', 'spark_plug'],
        labourPaise: null,
        partsPaise: null,
        workshopName: null,
      },
      TODAY,
    );
    const g = await getGarage(t(), f.customer, v.id, TODAY);
    for (const code of ['engine_oil', 'spark_plug']) {
      const p = g.parts.find((x) => x.code === code);
      expect(p, code).toMatchObject({ source: 'owner', bucket: 'good' });
      // Condition good = 85 % on the service day, then it ages with km and months (3 days here).
      expect(p?.lifeLeftPct).toBeGreaterThan(75);
      expect(p?.lifeLeftPct).toBeLessThanOrEqual(85);
    }
    expect(g.parts.find((x) => x.code === 'air_filter')?.lifeLeftPct).toBeNull();
    const checks = await db.select().from(s.vehiclePartChecks).where(eq(s.vehiclePartChecks.vehicleId, v.id));
    expect(checks).toHaveLength(2);
    expect(checks.every((c) => c.checkedOn === day && c.odometerKm === 12_400 && c.source === 'owner')).toBe(
      true,
    );
  });

  it('a part not tracked for the vehicle refuses the whole entry (nothing half-saved)', async () => {
    const v = await myVehicle();
    await expect(
      addServiceLog(
        t(),
        f.customer,
        v.id,
        {
          date: TODAY,
          km: null,
          title: 'Wipers',
          items: [],
          partsDone: ['wipers'],
          labourPaise: null,
          partsPaise: null,
          workshopName: null,
        },
        TODAY,
      ),
    ).rejects.toMatchObject({ code: 'UNKNOWN_PART' });
    const logs = await db.select().from(s.vehicleServiceLogs).where(eq(s.vehicleServiceLogs.vehicleId, v.id));
    expect(logs).toHaveLength(0);
  });

  it('no service on record: no next service', async () => {
    const v = await myVehicle();
    const g = await getGarage(t(), f.customer, v.id, TODAY);
    expect(g.nextService).toBeNull();
  });
});

describe('reminders and preferences', () => {
  it('lists a paper reminder with why, and a snooze hides it until the date', async () => {
    const v = await myVehicle();
    await createPaper(
      t(),
      f.customer,
      v.id,
      paperInput({ kind: 'puc', validUntil: addDays(TODAY, 4) }),
      TODAY,
    );
    let g = await getGarage(t(), f.customer, v.id, TODAY);
    const r = g.reminders.find((x) => x.key === 'paper:puc');
    expect(r).toMatchObject({ kind: 'paper', status: 'due', lead: 5, doneAt: null, snoozedUntil: null });
    expect(r?.why).toMatchObject({ daysLeft: 4 });
    await actOnReminder(t(), f.customer, v.id, 'paper:puc', { type: 'snooze', days: 3 }, TODAY);
    g = await getGarage(t(), f.customer, v.id, TODAY);
    expect(g.reminders.find((x) => x.key === 'paper:puc')?.snoozedUntil).toBe(addDays(TODAY, 3));
    await actOnReminder(t(), f.customer, v.id, 'paper:puc', { type: 'done' }, TODAY);
    g = await getGarage(t(), f.customer, v.id, TODAY);
    expect(g.reminders.find((x) => x.key === 'paper:puc')?.doneAt).not.toBeNull();
    await expect(
      actOnReminder(t(), f.customer, v.id, 'paper:rc', { type: 'done' }, TODAY),
    ).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      actOnReminder(t(), f.other, v.id, 'paper:puc', { type: 'done' }, TODAY),
    ).rejects.toMatchObject({
      status: 404,
    });
  });

  it('preferences default to no channel (simulation B6); WhatsApp is only on when chosen; a lead override changes the window', async () => {
    const u = f.other;
    expect(await getReminderPrefs(t(), u)).toMatchObject({
      channels: [],
      version: 0,
    });
    const saved = await putReminderPrefs(t(), u, {
      channels: ['email', 'whatsapp'],
      leadDaysOverride: [60, 10],
    });
    expect(saved).toMatchObject({ channels: ['email', 'whatsapp'], leadDaysOverride: [60, 10] });
    const v = await myVehicle(u);
    await createPaper(t(), u, v.id, paperInput({ kind: 'puc', validUntil: addDays(TODAY, 50) }), TODAY);
    const g = await getGarage(t(), u, v.id, TODAY);
    expect(g.papers.find((p) => p.kind === 'puc')?.status).toBe('watch');
    await expect(
      db
        .update(s.garageReminderPrefs)
        .set({ channels: ['fax'] })
        .where(eq(s.garageReminderPrefs.userId, u)),
    ).rejects.toThrow();
  });
});
