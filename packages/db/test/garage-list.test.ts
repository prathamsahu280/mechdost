/**
 * Bug 2026-11-29: `GET /v1/me/garage` timed out at 10 s (504) because the list read every vehicle through the full
 * single-vehicle path one after another. The list now loads everything for all vehicles in a fixed number of queries
 * and must answer exactly what the per-vehicle read answers.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { istDateString } from '@mechdost/shared/time';
import {
  addOwnerOdometer,
  addOwnerPartCheck,
  addServiceLog,
  createPaper,
  createVehicle,
  getGarage,
  listGarage,
  type Tx,
} from '../src/repo';
import { loadGaragePartsSeed, seedGarageParts } from '../src/garage-parts-seed';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;
const TODAY = istDateString(new Date());
const addDays = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

const MAKES: [string, string, '2W' | '4W', 'petrol' | 'diesel'][] = [
  ['Hero', 'Splendor', '2W', 'petrol'],
  ['Honda', 'Activa', '2W', 'petrol'],
  ['Maruti', 'Swift', '4W', 'petrol'],
  ['Tata', 'Nexon', '4W', 'diesel'],
  ['Royal Enfield', 'Classic 350', '2W', 'petrol'],
  ['Hyundai', 'Creta', '4W', 'diesel'],
];

function countQueries() {
  let n = 0;
  const original = client.query.bind(client);
  client.query = ((...args: Parameters<typeof original>) => {
    n += 1;
    return original(...args);
  }) as typeof client.query;
  return {
    get n() {
      return n;
    },
    stop: () => {
      client.query = original;
    },
  };
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  f = await seedServiceFixture(db);
  await seedGarageParts(t(), loadGaragePartsSeed());
  await db.update(s.vehicles).set({ deletedAt: new Date() }).where(eq(s.vehicles.userId, f.customer));
  for (const [i, [make, model, type, fuel]] of MAKES.entries()) {
    const v = await createVehicle(t(), f.customer, {
      type,
      fuel,
      make,
      model,
      variant: null,
      year: 2020 + (i % 4),
      registration: null,
      odometerKm: 8_000 + i * 3_000,
    });
    await createPaper(
      t(),
      f.customer,
      v.id,
      {
        kind: i % 2 === 0 ? 'insurance_tp' : 'puc',
        validUntil: addDays(TODAY, i % 3 === 0 ? -5 : 10 + i),
        issuer: null,
        last4: null,
        insuredValuePaise: null,
        ncbPercent: null,
        premiumPaise: null,
        notNeeded: false,
      },
      TODAY,
    );
    await addOwnerPartCheck(
      t(),
      f.customer,
      v.id,
      {
        partCode: 'tyre',
        measurementValue: 3.3 - i * 0.3,
        bucket: null,
        odometerKm: null,
        checkedOn: null,
        note: null,
      },
      TODAY,
    );
    await addOwnerOdometer(t(), f.customer, v.id, { km: 9_000 + i * 3_000, readOn: null }, TODAY);
    await addServiceLog(
      t(),
      f.customer,
      v.id,
      {
        date: addDays(TODAY, -40 - i),
        km: 7_000 + i * 3_000,
        title: 'Oil change',
        items: [{ name: 'Oil', qty: 1 }],
        labourPaise: 10_000,
        partsPaise: 30_000,
        workshopName: 'Local garage',
      },
      TODAY,
    );
  }
});
afterAll(async () => {
  await client.close();
});

describe('listGarage', () => {
  it('answers what the per-vehicle read answers, for every vehicle, in the same order', async () => {
    const list = await listGarage(t(), f.customer, TODAY);
    expect(list).toHaveLength(MAKES.length);
    for (const row of list) {
      const g = await getGarage(t(), f.customer, row.vehicle.id, TODAY);
      const open = g.reminders.filter((r) => r.doneAt === null && r.snoozedUntil === null);
      expect(row.vehicle).toEqual(g.vehicle);
      expect(row.scoreTotal).toBe(g.score.total);
      expect(row.reminderCount).toBe(open.length);
      expect(row.nextReminder).toEqual(open.find((r) => r.status === 'overdue') ?? open[0] ?? null);
    }
  });

  it('uses a fixed number of queries however many vehicles there are', async () => {
    const counter = countQueries();
    await listGarage(t(), f.customer, TODAY);
    counter.stop();
    // One for the vehicles plus the batched reads (catalogue, overrides, checks, papers, rules, prefs, history x3,
    // readings, reminder state, last reading): well under the ~15 per vehicle the per-vehicle path costs.
    expect(counter.n).toBeLessThanOrEqual(16);
  });

  it('is empty for someone with no vehicles and never reads another person', async () => {
    expect(await listGarage(t(), f.staff, TODAY)).toEqual([]);
  });
});
