/**
 * Service WhatsApp for the gap audit (2026-12-13, spec 10): `partner.new_service_request` (the workshop must propose a time)
 * and `service.closed` (staff cancelled or rejected the request: no work will happen). Both stay silent until staff switch
 * the event on, then queue exactly once per person and move, in the person's language, with the request code only.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import type { CreateServiceRequestInput } from '@mechdost/shared/service-requests';
import { SERVICE_REJECT_REASONS, SERVICE_STAFF_CANCEL_REASONS } from '@mechdost/shared/state';
import { istDateString } from '@mechdost/shared/time';
import {
  cancelServiceRequestByStaff,
  queueRefundProcessedWhatsApp,
  createServiceRequest,
  rejectServiceRequest,
  reassignServiceRequest,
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
let helper: string;
const t = () => db as unknown as Tx;
const TODAY = istDateString(new Date());
let keyN = 0;

async function request(over: Partial<CreateServiceRequestInput> = {}) {
  keyN += 1;
  return createServiceRequest(t(), {
    userId: f.customer,
    idempotencyKey: `svc-gap-key-${String(keyN).padStart(6, '0')}`,
    request: {
      workshopSlug: ws.slug,
      vehicleType: '2W',
      vehicleId: null,
      vehicle: 'Honda Activa 6G',
      serviceKeys: ['routine2w'],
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

const sent = (key: string) =>
  db
    .select()
    .from(s.notificationOutbox)
    .where(and(eq(s.notificationOutbox.channel, 'whatsapp'), eq(s.notificationOutbox.templateKey, key)));

const switchOn = async (key: string, locales: readonly ('en' | 'hi')[] = ['en', 'hi']) => {
  for (const locale of locales)
    await saveNotificationTemplate(t(), {
      key,
      channel: 'whatsapp',
      locale,
      body: 'x {{1}}',
      enabled: true,
      expectedVersion: null,
      staffUserId: f.staff,
    });
};

async function person(uid: string, phone: string, language: 'en' | 'hi', roleId: string) {
  const [u] = await db.insert(s.users).values({ firebaseUid: uid, phone, name: uid, language }).returning();
  await db.insert(s.userRoles).values({ userId: u!.id, roleId, workshopId: ws.id });
  return u!.id;
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  f = await seedServiceFixture(db);
  ws = await addWorkshop(db, f, { name: 'Gap Co' });
  const [role] = await db
    .insert(s.roles)
    .values({ key: 'workshop_owner', name: 'Workshop owner' })
    .returning();
  owner = await person('gap-owner', '+919822200101', 'en', role!.id);
  helper = await person('gap-helper', '+919822200102', 'hi', role!.id);
});
afterAll(async () => {
  await client.close();
});
beforeEach(async () => {
  await db.execute(sql`delete from notification_outbox`);
  await db.execute(sql`delete from notification_templates where channel = 'whatsapp'`);
  await db.execute(sql`delete from notification_preferences`);
});

describe('partner.new_service_request: the workshop must propose a time', () => {
  it('is silent until the event is switched on', async () => {
    await request();
    expect(await sent('partner.new_service_request')).toHaveLength(0);
  });

  it('a customer who picked the workshop: one message per person, in their language, code only', async () => {
    await switchOn('partner.new_service_request');
    const r = await request();
    const rows = await sent('partner.new_service_request');
    expect(rows.map((m) => [m.recipientUserId, m.locale]).sort()).toEqual(
      [
        [owner, 'en'],
        [helper, 'hi'],
      ].sort(),
    );
    expect(rows[0]!.payload).toEqual({ requestCode: r.code });
    expect(JSON.stringify(rows.map((m) => m.payload))).not.toMatch(/Ravi|Activa|9811100001/);
  });

  it('a request MechDost chooses for tells nobody until staff send it, then once', async () => {
    await switchOn('partner.new_service_request', ['en']);
    const r = await request({ workshopSlug: null, concern: 'Strange noise from the engine' });
    expect(await sent('partner.new_service_request')).toHaveLength(0);
    await reassignServiceRequest(t(), {
      scope: { all: true },
      code: r.code,
      workshopId: ws.id,
      expectedVersion: r.version,
      staffUserId: f.staff,
    });
    // Only the person whose language is on (the Hindi reader's template is off).
    const rows = await sent('partner.new_service_request');
    expect(rows.map((m) => m.recipientUserId)).toEqual([owner]);
    // The same send again (same workshop) is refused and queues nothing more.
    await expect(
      reassignServiceRequest(t(), {
        scope: { all: true },
        code: r.code,
        workshopId: ws.id,
        expectedVersion: r.version + 1,
        staffUserId: f.staff,
      }),
    ).rejects.toThrow();
    expect(await sent('partner.new_service_request')).toHaveLength(1);
  });
});

describe('service.closed: staff cancelled or rejected the request', () => {
  it('is silent until the event is switched on', async () => {
    const r = await request();
    await cancelServiceRequestByStaff(t(), {
      scope: { all: true },
      code: r.code,
      reasonCode: SERVICE_STAFF_CANCEL_REASONS[0],
      expectedVersion: r.version,
      staffUserId: f.staff,
    });
    expect(await sent('service.closed')).toHaveLength(0);
  });

  it('a staff cancel tells the customer once, in their language, with the request code only', async () => {
    await switchOn('service.closed');
    const r = await request();
    await cancelServiceRequestByStaff(t(), {
      scope: { all: true },
      code: r.code,
      reasonCode: SERVICE_STAFF_CANCEL_REASONS[0],
      expectedVersion: r.version,
      staffUserId: f.staff,
    });
    const rows = await sent('service.closed');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      recipientUserId: f.customer,
      recipient: '+919811100001',
      locale: 'hi',
      payload: { requestCode: r.code },
    });
  });

  it('a staff reject (nobody can take it) tells the customer once', async () => {
    await switchOn('service.closed');
    const r = await request({ workshopSlug: null, concern: 'Strange noise from the engine' });
    await rejectServiceRequest(t(), {
      scope: { all: true },
      code: r.code,
      reasonCode: SERVICE_REJECT_REASONS[0],
      message: 'No workshop near you can take this today.',
      expectedVersion: r.version,
      staffUserId: f.staff,
    });
    expect(await sent('service.closed')).toHaveLength(1);
  });

  it('a customer who turned WhatsApp updates off is not messaged', async () => {
    await switchOn('service.closed');
    await db
      .insert(s.notificationPreferences)
      .values({ userId: f.customer, channel: 'whatsapp', category: 'transactional', enabled: false });
    const r = await request();
    await cancelServiceRequestByStaff(t(), {
      scope: { all: true },
      code: r.code,
      reasonCode: SERVICE_STAFF_CANCEL_REASONS[0],
      expectedVersion: r.version,
      staffUserId: f.staff,
    });
    expect(await sent('service.closed')).toHaveLength(0);
  });
});

describe('service.refund_processed: a service-bill refund is processed', () => {
  it('queues once per refund with the request code only, and not before the event is switched on', async () => {
    const input = {
      refundId: '0193f2a4-7c1e-7b2a-9d3e-5f6a7b8c9d0e',
      userId: f.customer,
      orderCode: 'SR-RPR-2026-4H2MNP',
    };
    await expect(queueRefundProcessedWhatsApp(t(), input)).resolves.toBeUndefined();
    expect(await sent('service.refund_processed')).toHaveLength(0);
    await switchOn('service.refund_processed');
    await queueRefundProcessedWhatsApp(t(), input);
    await queueRefundProcessedWhatsApp(t(), input);
    const rows = await sent('service.refund_processed');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ locale: 'hi', payload: { requestCode: 'SR-RPR-2026-4H2MNP' } });
  });
});
