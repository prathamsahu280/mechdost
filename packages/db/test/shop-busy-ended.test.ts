/**
 * A shop's busy time ends by itself with no write, so the worker asks which ones ended since its last look and clears
 * the public catalogue cache (spec 16 "Database egress", 2026-12-15).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '../src/testing';
import * as s from '../src/schema';
import { busyEndedSince, type Tx } from '../src/repo';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let cityId = '';
let stateId = '';

async function shop(name: string, busy: boolean, busyUntil: Date | null) {
  await db.insert(s.shops).values({
    name,
    phone: '+919800000000',
    addressLine: 'Raipur',
    pincode: '492001',
    cityId,
    stateId,
    location: { lng: 81.64, lat: 21.227 },
    status: 'approved',
    busy,
    busyUntil,
  });
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  stateId = (
    await db.insert(s.states).values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' }).returning()
  )[0]!.id;
  cityId = (
    await db
      .insert(s.cities)
      .values({
        stateId,
        code: 'RPR',
        slug: 'raipur',
        name: 'Raipur',
        status: 'live',
        centroid: { lng: 81.64, lat: 21.227 },
      })
      .returning()
  )[0]!.id;
  await db
    .insert(s.pincodes)
    .values({ pincode: '492001', stateId, cityId, centroid: { lng: 81.64, lat: 21.227 } });
});
afterAll(async () => {
  await client.close();
});

describe('busyEndedSince', () => {
  const t = () => db as unknown as Tx;
  const ago = (min: number) => new Date(Date.now() - min * 60_000);

  it('counts busy shops whose time ran out since the last look, on the database clock, and hands back its now()', async () => {
    await db.update(s.shops).set({ busy: false, busyUntil: null });
    await shop('Ended 2 min ago', true, ago(2));
    await shop('Ended 30 min ago', true, ago(30));
    await shop('Ends in 45 min', true, new Date(Date.now() + 45 * 60_000));
    await shop('Closed until further notice', true, null);
    await shop('Not busy', false, ago(2));
    const r = await busyEndedSince(t(), ago(10));
    expect(r.count).toBe(1);
    expect(Math.abs(r.at.getTime() - Date.now())).toBeLessThan(5_000);
  });

  it('counts each end once: the next look starts at the previous answer', async () => {
    const first = await busyEndedSince(t(), ago(10));
    expect(first.count).toBe(1);
    expect((await busyEndedSince(t(), first.at)).count).toBe(0);
  });

  it('the first look (no previous answer) reaches back a few minutes, so a worker restart misses nothing', async () => {
    expect((await busyEndedSince(t(), null)).count).toBe(1);
    // Older than the first-look window: not counted.
    await db.update(s.shops).set({ busyUntil: ago(30) });
    expect((await busyEndedSince(t(), null)).count).toBe(0);
  });
});
