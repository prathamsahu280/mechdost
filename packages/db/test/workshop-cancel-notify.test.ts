/**
 * Who is told when a service request a workshop holds is cancelled (founder ruling 2026-12-01, Q-CS-1: "Yes workshops
 * should get the cancel notice"): every person of the workshop gets a bell and an email, and a WhatsApp message when the
 * event is switched on and Meta approved the language. Customer cancel and staff cancel both tell it, once; a request
 * no workshop holds yet tells nobody.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import type { CreateServiceRequestInput } from '@mechdost/shared/service-requests';
import { SERVICE_STAFF_CANCEL_REASONS } from '@mechdost/shared/state';
import { istDateString } from '@mechdost/shared/time';
import {
  cancelMyServiceRequest,
  cancelServiceRequestByStaff,
  createServiceRequest,
  proposeSlot,
  saveNotificationTemplate,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { addWorkshop, seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
let ws: { id: string; slug: string };
let owner: string;
let ownerRole: string;
const t = () => db as unknown as Tx;
const TODAY = istDateString(new Date());
let keyN = 0;

async function request(over: Partial<CreateServiceRequestInput> = {}) {
  keyN += 1;
  return createServiceRequest(t(), {
    userId: f.customer,
    idempotencyKey: `wk-cancel-key-${String(keyN).padStart(6, '0')}`,
    request: {
      workshopSlug: ws.slug,
      vehicleType: '2W',
      vehicleId: null,
      vehicle: 'Honda Activa 6G',
      serviceKeys: ['general_service'],
      concern: null,
      pincode: '492001',
      lat: null,
      lng: null,
      preferredDate: TODAY,
      preferredSlot: 'morning',
      pickup: false,
      ...over,
    },
  });
}

const bells = (userId: string) =>
  db
    .select()
    .from(s.notifications)
    .where(and(eq(s.notifications.userId, userId), eq(s.notifications.kind, 'workshop.booking_cancelled')));
const outbox = (channel: 'email' | 'whatsapp', key: string) =>
  db
    .select()
    .from(s.notificationOutbox)
    .where(and(eq(s.notificationOutbox.channel, channel), eq(s.notificationOutbox.templateKey, key)));

async function person(uid: string, email: string, phone: string, language: 'en' | 'hi') {
  const [u] = await db
    .insert(s.users)
    .values({ firebaseUid: uid, phone, email, emailVerifiedAt: new Date(), name: uid, language })
    .returning();
  await db.insert(s.userRoles).values({ userId: u!.id, roleId: ownerRole, workshopId: ws.id });
  return u!.id;
}

async function customerCancel(code: string, version: number) {
  return cancelMyServiceRequest(t(), {
    userId: f.customer,
    code,
    reasonCode: 'changed_mind',
    expectedVersion: version,
  });
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  f = await seedServiceFixture(db);
  ws = await addWorkshop(db, f, { name: 'Cancel Co' });
  const [role] = await db
    .insert(s.roles)
    .values({ key: 'workshop_owner', name: 'Workshop owner' })
    .returning();
  ownerRole = role!.id;
  owner = await person('wk-owner', 'owner@workshop.test', '+919822200001', 'en');
  await person('wk-helper', 'helper@workshop.test', '+919822200002', 'hi');
});
afterAll(async () => {
  await client.close();
});
beforeEach(async () => {
  await db.execute(sql`delete from notification_outbox`);
  await db.execute(sql`delete from notifications`);
});

describe('the workshop is told when its booking is cancelled', () => {
  it('a customer cancel tells every person of the workshop: bell and email, once', async () => {
    const r = await request();
    await customerCancel(r.code, r.version);
    const bell = await bells(owner);
    expect(bell).toHaveLength(1);
    expect(bell[0]!.body).toContain(r.code);
    const mails = await outbox('email', 'workshop_booking_cancelled');
    expect(mails.map((m) => m.recipient).sort()).toEqual(['helper@workshop.test', 'owner@workshop.test']);
    // Never the customer's name or phone.
    expect(JSON.stringify(mails.map((m) => m.payload))).not.toMatch(/Ravi|\+9198111/);
  });

  it('a staff cancel of a proposed booking tells the workshop too', async () => {
    const r = await request();
    const proposed = await proposeSlot(t(), {
      workshopIds: [ws.id],
      code: r.code,
      expectedVersion: r.version,
      staffUserId: f.staff,
      date: TODAY,
      slot: 'morning',
      lowPaise: 80_000,
      highPaise: 150_000,
      note: null,
    });
    await cancelServiceRequestByStaff(t(), {
      scope: { all: true },
      code: r.code,
      reasonCode: SERVICE_STAFF_CANCEL_REASONS[0],
      expectedVersion: proposed.version,
      staffUserId: f.staff,
    });
    expect(await bells(owner)).toHaveLength(1);
    expect(await outbox('email', 'workshop_booking_cancelled')).toHaveLength(2);
  });

  it('a repeat cancel changes nothing and sends nothing more', async () => {
    const r = await request();
    await customerCancel(r.code, r.version);
    await expect(customerCancel(r.code, r.version)).rejects.toThrow();
    expect(await bells(owner)).toHaveLength(1);
    expect(await outbox('email', 'workshop_booking_cancelled')).toHaveLength(2);
  });

  it('a request no workshop holds yet tells nobody', async () => {
    const r = await request({ workshopSlug: null, concern: 'Strange noise from the engine' });
    await customerCancel(r.code, r.version);
    expect(await bells(owner)).toHaveLength(0);
    expect(await outbox('email', 'workshop_booking_cancelled')).toHaveLength(0);
  });

  it('WhatsApp: silent until the event is switched on; then one message per person in their language', async () => {
    const r1 = await request();
    await customerCancel(r1.code, r1.version);
    expect(await outbox('whatsapp', 'service.workshop_cancelled')).toHaveLength(0);
    for (const locale of ['en', 'hi'] as const)
      await saveNotificationTemplate(t(), {
        key: 'service.workshop_cancelled',
        channel: 'whatsapp',
        locale,
        body: 'Booking {{1}} cancelled.',
        enabled: true,
        expectedVersion: null,
        staffUserId: f.staff,
      });
    const r2 = await request();
    await customerCancel(r2.code, r2.version);
    const wa = await outbox('whatsapp', 'service.workshop_cancelled');
    expect(wa.map((m) => [m.recipient, m.locale]).sort()).toEqual([
      ['+919822200001', 'en'],
      ['+919822200002', 'hi'],
    ]);
    expect(wa[0]!.payload).toEqual({ requestCode: r2.code });
  });
});
