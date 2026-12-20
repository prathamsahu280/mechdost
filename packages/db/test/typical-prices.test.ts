/**
 * The SQL side of the quote check's usual range (research how-to 5.2): approved lines of decided estimates in one city
 * over the last 180 days, from workshops that are not suspended, through `fairPriceRange` (n >= 10 lines, >= 3
 * workshops, no workshop over 40 %, outliers dropped). Thin evidence returns nothing.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { typicalPrices, type Tx } from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { addWorkshop, seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;
let n = 0;
const W: string[] = [];

/** One decided estimate with one line of `service`, quoted by `ws`, decided `daysAgo` days ago. */
async function line(
  ws: string,
  service: string,
  unitPaise: number,
  opts: { daysAgo?: number; decision?: string; city?: string } = {},
) {
  n += 1;
  const [r] = await db
    .insert(s.serviceRequests)
    .values({
      code: `SR-RPR-2026-TP${String(n).padStart(4, '0')}`,
      userId: f.customer,
      cityId: opts.city ?? f.raipur,
      workshopId: ws,
      routingMode: 'chosen',
      vehicleType: '2W',
      vehicleText: 'Honda Activa 6G',
      vehicleKey: 'honda activa 6g',
      services: [],
      pincode: '492001',
      preferredDate: '2026-11-20',
      preferredSlot: 'morning',
      status: 'completed',
      odometerKm: 12_000,
      completedAt: new Date(),
      idempotencyKey: `tp-request-${String(n).padStart(8, '0')}`,
      serviceMode: 'workshop',
    })
    .returning();
  if (!r) throw new Error('request');
  const decidedAt = new Date(Date.now() - (opts.daysAgo ?? 5) * 86_400_000);
  const [e] = await db
    .insert(s.estimates)
    .values({ requestId: r.id, revision: 1, status: 'decided', decidedAt })
    .returning();
  if (!e) throw new Error('estimate');
  await db.insert(s.estimateItems).values({
    estimateId: e.id,
    lineNo: 1,
    description: 'Line',
    serviceKey: service,
    qty: 1,
    unitPaise,
    gstRateBp: 1800,
    decision: opts.decision ?? 'approved',
  });
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  f = await seedServiceFixture(db);
  for (let i = 0; i < 5; i++) W.push((await addWorkshop(db, f)).id);
  const prices = [70_000, 72_000, 75_000, 78_000, 80_000, 82_000, 85_000, 88_000, 90_000, 95_000];
  // `oil`: 10 healthy lines from 4 workshops, plus noise that must not count.
  for (const [i, p] of prices.entries()) await line(W[i % 4] ?? '', 'oil', p);
  await line(W[0] ?? '', 'oil', 9_000_000); // a mistyped extra zero: an outlier, dropped
  await line(W[1] ?? '', 'oil', 1_000, { decision: 'declined' }); // declined lines never count
  await line(W[2] ?? '', 'oil', 2_000, { daysAgo: 400 }); // older than 180 days
  await line(W[0] ?? '', 'oil', 3_000, { city: f.bhilai }); // another city
  // `brake`: 12 lines but only 2 workshops: never enough.
  for (let i = 0; i < 12; i++) await line(W[i % 2] ?? '', 'brake', 60_000 + i * 500);
  // `clutch`: 9 lines: under the minimum.
  for (let i = 0; i < 9; i++) await line(W[i % 4] ?? '', 'clutch', 50_000 + i * 500);
  // `wash`: 9 healthy lines + 1 from a suspended workshop = still 9 usable lines.
  for (let i = 0; i < 9; i++) await line(W[i % 4] ?? '', 'wash', 20_000 + i * 200);
  await db
    .update(s.workshops)
    .set({
      status: 'suspended',
      statusReason: 'suspended for the test',
      statusChangedBy: f.staff,
      statusChangedAt: new Date(),
    })
    .where(eq(s.workshops.id, W[4] ?? ''));
  await line(W[4] ?? '', 'wash', 20_100);
});
afterAll(async () => {
  await client.close();
});

describe('typicalPrices', () => {
  it('returns a p25 to p75 range only for a service with enough evidence, outliers and noise left out', async () => {
    const out = await typicalPrices(t(), { cityId: f.raipur, minSamples: 10 });
    const oil = out.get('oil_change');
    expect(oil).toBeDefined();
    expect(oil?.sample).toBe(10); // the typo, the declined, the old and the Bhilai lines are not in it
    expect(oil?.lowPaise).toBe(76_000);
    expect(oil?.highPaise).toBe(87_000);
  });

  it('shows nothing for one workshop-heavy service, a thin one, or when a suspended shop would make up the numbers', async () => {
    const out = await typicalPrices(t(), { cityId: f.raipur, minSamples: 10 });
    expect(out.has('brake')).toBe(false); // 12 lines, 2 workshops
    expect(out.has('clutch')).toBe(false); // 9 lines
    expect(out.has('wash_detailing')).toBe(false); // the 10th line came from a suspended workshop
  });

  it('the admin minimum can only raise the floor of 10', async () => {
    expect((await typicalPrices(t(), { cityId: f.raipur, minSamples: 1 })).has('clutch')).toBe(false);
    expect((await typicalPrices(t(), { cityId: f.raipur, minSamples: 11 })).has('oil_change')).toBe(false);
  });

  it('is city scoped', async () => {
    expect((await typicalPrices(t(), { cityId: f.bhilai, minSamples: 10 })).size).toBe(0);
  });
});
