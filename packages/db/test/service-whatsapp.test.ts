/**
 * Customer WhatsApp updates for service milestones (spec 06 "Notifications", spec 10): slot proposed, vehicle ready and
 * bill ready queue a WhatsApp message only when staff switched the event on (and, once Meta's statuses are synced, only
 * while Meta approved that language), only for a customer with a phone who has not turned WhatsApp updates off, and only
 * once per transition.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import type { CreateServiceRequestInput } from '@mechdost/shared/service-requests';
import { istDateString } from '@mechdost/shared/time';
import {
  advanceJob,
  billJob,
  createServiceRequest,
  decideEstimate,
  decideProposal,
  getMyServiceRequest,
  proposeSlot,
  queueServiceWhatsApp,
  receiveVehicle,
  saveNotificationTemplate,
  saveWhatsAppTemplateStatuses,
  sendEstimate,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';
import { addWorkshop, seedServiceFixture, type Fixture } from './service-fixture';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
let f: Fixture;
const t = () => db as unknown as Tx;
const W: Record<string, { id: string; slug: string }> = {};
const TODAY = istDateString(new Date());
let keyN = 0;

const ON = ['service.proposed', 'service.ready', 'service.billed'] as const;

async function request(over: Partial<CreateServiceRequestInput> = {}) {
  keyN += 1;
  return createServiceRequest(t(), {
    userId: f.customer,
    idempotencyKey: `svc-wa-key-${String(keyN).padStart(6, '0')}`,
    request: {
      workshopSlug: W.main!.slug,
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

const step = (code: string, version: number) => ({
  workshopIds: [W.main!.id],
  code,
  expectedVersion: version,
  staffUserId: f.staff,
});

const whatsapp = (key: string) =>
  db
    .select()
    .from(s.notificationOutbox)
    .where(and(eq(s.notificationOutbox.channel, 'whatsapp'), eq(s.notificationOutbox.templateKey, key)));

/** Proposal → confirmed → received → estimate → approved → in progress → ready → billed; returns the code. */
async function fullJob() {
  const r = await request();
  let v = (
    await proposeSlot(t(), {
      ...step(r.code, r.version),
      date: TODAY,
      slot: 'morning',
      lowPaise: 80_000,
      highPaise: 150_000,
      note: null,
    })
  ).version;
  v = (await decideProposal(t(), { userId: f.customer, code: r.code, accept: true, expectedVersion: v }))
    .version;
  v = (await receiveVehicle(t(), { ...step(r.code, v), odometerKm: 12_000 })).version;
  const sent = await sendEstimate(t(), {
    ...step(r.code, v),
    lines: [
      { description: 'Labour', serviceKey: 'general_service', qty: 1, unitPaise: 80_000, gstRateBp: 1800 },
    ],
  });
  const [line] = (await getMyServiceRequest(t(), f.customer, r.code, 'en')).estimate?.items ?? [];
  v = (
    await decideEstimate(t(), {
      userId: f.customer,
      code: r.code,
      decision: {
        revision: 1,
        version: sent.version,
        consent: true,
        decisions: [{ itemId: line!.id, decision: 'approved' }],
      },
    })
  ).version;
  v = (await advanceJob(t(), { ...step(r.code, v), to: 'in_progress' })).version;
  v = (await advanceJob(t(), { ...step(r.code, v), to: 'ready' })).version;
  await billJob(t(), step(r.code, v));
  return r.code;
}

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  f = await seedServiceFixture(db);
  W.main = await addWorkshop(db, f, { name: 'Main', gstin: '22AAAAA0000A1Z5' });
  for (const key of ON)
    for (const locale of ['en', 'hi'] as const)
      await saveNotificationTemplate(t(), {
        key,
        channel: 'whatsapp',
        locale,
        body: 'Update for {{1}}.',
        enabled: true,
        expectedVersion: null,
        staffUserId: f.staff,
      });
});

afterAll(async () => {
  await client.close();
});

describe('service WhatsApp milestones', () => {
  it('slot proposed, vehicle ready and bill ready each queue one message; the estimate (switched off) does not', async () => {
    const code = await fullJob();
    for (const key of ON) {
      const rows = await whatsapp(key);
      expect(rows, key).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        recipient: '+919811100001',
        locale: 'hi',
        payload: { requestCode: code },
      });
    }
    expect(await whatsapp('service.estimate_sent')).toHaveLength(0);
  });

  it('queues once per transition (a retry of the same version is a no-op)', async () => {
    const r = await request();
    const [req] = await db.select().from(s.serviceRequests).where(eq(s.serviceRequests.code, r.code));
    const before = (await whatsapp('service.proposed')).length;
    for (let i = 0; i < 2; i += 1)
      await queueServiceWhatsApp(t(), { requestId: req!.id, event: 'service.proposed', requestVersion: 99 });
    expect((await whatsapp('service.proposed')).length).toBe(before + 1);
  });

  it('a customer who turned WhatsApp updates off gets none', async () => {
    await db
      .insert(s.notificationPreferences)
      .values({ userId: f.customer, channel: 'whatsapp', category: 'transactional', enabled: false });
    const before = (await whatsapp('service.ready')).length;
    await fullJob();
    expect((await whatsapp('service.ready')).length).toBe(before);
    await db
      .delete(s.notificationPreferences)
      .where(
        and(
          eq(s.notificationPreferences.userId, f.customer),
          eq(s.notificationPreferences.channel, 'whatsapp'),
        ),
      );
  });

  it('after a Meta status sync, a language Meta has not approved is not queued', async () => {
    await saveWhatsAppTemplateStatuses(t(), {
      'service.proposed': { en: 'approved', hi: 'approved' },
      'service.ready': { en: 'approved', hi: 'pending' },
      'service.billed': { en: 'approved', hi: 'approved' },
    });
    const before = (await whatsapp('service.ready')).length;
    const beforeBill = (await whatsapp('service.billed')).length;
    await fullJob(); // the customer reads Hindi
    expect((await whatsapp('service.ready')).length).toBe(before);
    expect((await whatsapp('service.billed')).length).toBe(beforeBill + 1);
  });
});
