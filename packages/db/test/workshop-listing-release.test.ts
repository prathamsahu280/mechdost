/**
 * A release writes to nobody (review 2026-12-25, blocker): on a database as production has it, without any settings row, the
 * worker's pass and an approval queue nothing on any channel for the owners of workshops without a place. Staff switch the
 * notices on afterwards (`docs/runbooks/workshop-listing.md`).
 */
import { afterAll, beforeAll, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  approveWorkshopApplication,
  grantRole,
  runWorkshopListingSweep,
  submitWorkshopApplication,
  syncRbacCatalogue,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { addWorkshop, seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;
const NOON = new Date('2026-12-25T06:30:00Z');

async function person(n: number) {
  const [u] = await db
    .insert(s.users)
    .values({
      firebaseUid: `release-${String(n)}`,
      phone: `+919860100${String(n).padStart(3, '0')}`,
      name: 'Malik',
      phoneVerifiedAt: new Date(),
      email: `release${String(n)}@example.com`,
      emailVerifiedAt: new Date(),
    })
    .returning();
  return u!.id;
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  f = await seedServiceFixture(db);
  await syncRbacCatalogue(t());
  await grantRole(t(), { userId: f.staff, role: 'super_admin', grantedBy: null });
});
afterAll(async () => {
  await client.close();
});

it('the two workshops that wait today, one pass of the worker: no email, bell, push or WhatsApp, and no step is spent', async () => {
  const set = await db.select({ key: s.settings.key }).from(s.settings);
  expect(set.map((x) => x.key).filter((k) => k.includes('workshop_listing'))).toEqual([]);
  const owners = [await person(1), await person(2)];
  for (const userId of owners) {
    const w = await addWorkshop(db, f, {
      addressLine: 'PIN 492001',
      published: false,
      locationVerified: false,
    });
    await grantRole(t(), { userId, role: 'workshop_owner', workshopId: w.id, grantedBy: f.staff });
    await db.insert(s.pushDevices).values({ userId, fcmToken: `token-${userId}` });
  }
  expect(await runWorkshopListingSweep(t(), { now: NOON })).toEqual({ waiting: 0, sent: 0, failed: 0 });
  expect(await db.select().from(s.notificationOutbox)).toEqual([]);
  expect(await db.select().from(s.notifications)).toEqual([]);
  expect(await db.select().from(s.auditLog).where(eq(s.auditLog.action, 'workshop.listing_notice'))).toEqual(
    [],
  );
});

it('an application without a place that staff approve after the release: only the messages of an approval as before', async () => {
  const userId = await person(3);
  const { code } = await submitWorkshopApplication(t(), {
    userId,
    name: 'Raju Sahu',
    business: 'Sahu Auto Works',
    pincode: '492001',
    applicantRole: 'owner',
    vehicles: ['2W'],
    details: 'Pachpedi Naka, 9am to 9 pm, two-wheeler service.',
    labourPromise: true,
    consent: true,
  });
  await approveWorkshopApplication(t(), {
    scope: { all: true },
    code,
    expectedVersion: 1,
    staffUserId: f.staff,
  });
  const said = async () => [
    ...(await db.select({ what: s.notificationOutbox.templateKey }).from(s.notificationOutbox)),
    ...(await db.select({ what: s.notifications.kind }).from(s.notifications)),
  ];
  expect((await said()).filter((x) => x.what?.includes('listing_incomplete'))).toEqual([]);
  expect(await runWorkshopListingSweep(t(), { now: NOON })).toMatchObject({ sent: 0 });
  expect((await said()).filter((x) => x.what?.includes('listing_incomplete'))).toEqual([]);
});
