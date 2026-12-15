/**
 * A shop's busy time ends by itself with no write, so the worker asks which ones ended since its last look and clears
 * the public catalogue cache (spec 16 "Database egress", 2026-12-15).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '../src/testing';
import * as s from '../src/schema';
import { busyEndedBetween, type Tx } from '../src/repo';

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
  const at = (min: number) => new Date(Date.UTC(2026, 11, 15, 10, min));
  await shop('Ended in window', true, at(5));
  await shop('Ended earlier', true, at(-30));
  await shop('Ends later', true, at(45));
  await shop('Closed until further notice', true, null);
  await shop('Not busy', false, at(5));
});
afterAll(async () => {
  await client.close();
});

describe('busyEndedBetween', () => {
  const at = (min: number) => new Date(Date.UTC(2026, 11, 15, 10, min));
  const t = () => db as unknown as Tx;

  it('counts the busy shops whose time ran out in (from, to]', async () => {
    expect(await busyEndedBetween(t(), at(0), at(10))).toBe(1);
  });

  it('counts nothing for a window with no end in it, and each end only once', async () => {
    expect(await busyEndedBetween(t(), at(10), at(20))).toBe(0);
    expect(await busyEndedBetween(t(), at(5), at(10))).toBe(0);
  });

  it('never counts a shop that is closed with no end time', async () => {
    expect(await busyEndedBetween(t(), at(-120), at(120))).toBe(3);
  });
});
