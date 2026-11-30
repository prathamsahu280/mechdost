/**
 * Q-NT-4 (spec 24 § 10, spec 10): the rider's urgent `delivery.offer` bell is marked done in the transaction that
 * closes the offer (runs out, taken back by staff, rider paused, order cancelled, rider accepted or declined), like
 * the shop's `shop.order_routed`; and the offer WhatsApp goes through the same gates as every other WhatsApp send:
 * the rider's language must be enabled (and Meta-approved once synced) and the rider's own WhatsApp switch on.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import * as s from '../src/schema';
import {
  acceptDeliveryOffer,
  advanceShopOrder,
  cancelOrderAsStaff,
  createAgentInvite,
  declineDeliveryOffer,
  expireDueDeliveryOffers,
  offerDeliveryJob,
  setAgentStatus,
  submitAgentApplication,
  submitMyAgentApplication,
  withdrawDeliveryJob,
} from '../src/repo';
import {
  jobOf,
  keyring,
  makeAgent,
  makeWorld,
  orderOf,
  packedOnlineOrder,
  type World,
} from './delivery-fixture';

let w: World;
beforeAll(async () => {
  w = await makeWorld();
});
afterAll(async () => {
  await w.close();
});
beforeEach(async () => {
  await w.db.execute(sql`delete from notification_outbox`);
});

const offerBell = async (userId: string) =>
  (
    await w.db
      .select()
      .from(s.notifications)
      .where(and(eq(s.notifications.userId, userId), eq(s.notifications.kind, 'delivery.offer')))
  )[0];
const offerWhatsApp = (userId: string) =>
  w.db
    .select()
    .from(s.notificationOutbox)
    .where(
      and(
        eq(s.notificationOutbox.recipientUserId, userId),
        eq(s.notificationOutbox.channel, 'whatsapp'),
        eq(s.notificationOutbox.templateKey, 'delivery.offer'),
      ),
    );

/** A packed order made ready for pickup and offered to a fresh rider. */
async function offered(prep?: (agent: { userId: string }) => Promise<void>) {
  const { code, orderId } = await packedOnlineOrder(w);
  const o = await orderOf(w, code);
  await advanceShopOrder(w.t(), {
    shopIds: [w.shopId],
    code,
    expectedVersion: o.version,
    step: { to: 'ready_for_pickup' },
    staffUserId: w.shopUser,
    keyring,
  });
  const agent = await makeAgent(w);
  if (prep) await prep(agent);
  const job = await jobOf(w, orderId);
  const { offerId } = await offerDeliveryJob(w.t(), {
    scope: { all: true },
    staffUserId: w.staff,
    jobId: job.id,
    agentId: agent.agentId,
    expectedVersion: job.version,
  });
  const bell = await offerBell(agent.userId);
  expect(bell?.resolvedAt).toBeNull();
  return { code, orderId, offerId, ...agent };
}

describe('the rider offer bell is done once the offer is closed (Q-NT-4 a)', () => {
  it('offer runs out (worker sweep)', async () => {
    const x = await offered();
    const other = await offered();
    await w.db.execute(
      sql`update delivery_job_offers set offered_at = now() - interval '3 minutes',
        expires_at = now() - interval '1 minute' where id = ${x.offerId}`,
    );
    expect((await expireDueDeliveryOffers(w.t())).expired).toBe(1);
    const bell = await offerBell(x.userId);
    expect(bell?.resolvedAt).not.toBeNull();
    expect(bell?.readAt).not.toBeNull();
    // Another rider's open offer is left alone.
    expect((await offerBell(other.userId))?.resolvedAt).toBeNull();
  });

  it('staff take the offer back', async () => {
    const x = await offered();
    const job = await jobOf(w, x.orderId);
    await withdrawDeliveryJob(w.t(), {
      scope: { all: true },
      staffUserId: w.staff,
      jobId: job.id,
      reasonCode: 'reassigning',
      expectedVersion: job.version,
    });
    expect((await offerBell(x.userId))?.resolvedAt).not.toBeNull();
  });

  it('the rider is paused while the offer is open', async () => {
    const x = await offered();
    const [a] = await w.db.select().from(s.deliveryAgents).where(eq(s.deliveryAgents.id, x.agentId));
    await setAgentStatus(w.t(), {
      scope: { all: true },
      staffUserId: w.staff,
      agentId: x.agentId,
      to: 'paused',
      reasonCode: 'agent_request',
      expectedVersion: a!.version,
    });
    expect((await offerBell(x.userId))?.resolvedAt).not.toBeNull();
  });

  it('the order is cancelled while the offer is open', async () => {
    const x = await offered();
    const o = await orderOf(w, x.code);
    await cancelOrderAsStaff(w.t(), {
      cityIds: 'all',
      code: x.code,
      reasonCode: 'customer_unreachable',
      expectedVersion: o.version,
      staffUserId: w.staff,
    });
    expect((await jobOf(w, x.orderId)).status).toBe('cancelled');
    expect((await offerBell(x.userId))?.resolvedAt).not.toBeNull();
  });

  it('the rider accepts or declines', async () => {
    const x = await offered();
    await acceptDeliveryOffer(w.t(), { userId: x.userId, offerId: x.offerId });
    expect((await offerBell(x.userId))?.resolvedAt).not.toBeNull();
    const y = await offered();
    await declineDeliveryOffer(w.t(), { userId: y.userId, offerId: y.offerId, reasonCode: 'too_far' });
    expect((await offerBell(y.userId))?.resolvedAt).not.toBeNull();
  });
});

describe('the rider offer WhatsApp passes the usual gates (Q-NT-4 b)', () => {
  it('an English rider with WhatsApp on gets it', async () => {
    const x = await offered();
    expect(await offerWhatsApp(x.userId)).toHaveLength(1);
  });

  it('a Hindi rider gets none while only the English template is switched on', async () => {
    const x = await offered(async (a) => {
      await w.db.update(s.users).set({ language: 'hi' }).where(eq(s.users.id, a.userId));
    });
    expect(await offerWhatsApp(x.userId)).toHaveLength(0);
    // The bell still goes out.
    expect(await offerBell(x.userId)).toBeDefined();
  });

  it('a rider who turned WhatsApp updates off gets none', async () => {
    const x = await offered(async (a) => {
      await w.db
        .insert(s.notificationPreferences)
        .values({ userId: a.userId, channel: 'whatsapp', category: 'transactional', enabled: false });
    });
    expect(await offerWhatsApp(x.userId)).toHaveLength(0);
  });
});

describe('rider application and invite WhatsApp pass the same gates', () => {
  const outboxFor = (dedupe: string) =>
    w.db.select().from(s.notificationOutbox).where(eq(s.notificationOutbox.dedupeKey, dedupe));
  async function account(phone: string, opts: { language?: 'en' | 'hi'; optedOut?: boolean } = {}) {
    const [u] = await w.db
      .insert(s.users)
      .values({
        firebaseUid: `fb-dl-g-${randomUUID()}`,
        phone,
        phoneVerifiedAt: new Date(),
        language: opts.language ?? 'en',
      })
      .returning();
    if (opts.optedOut)
      await w.db
        .insert(s.notificationPreferences)
        .values({ userId: u!.id, channel: 'whatsapp', category: 'transactional', enabled: false });
    return u!.id;
  }
  async function inviteFromApplication(phone: string) {
    await submitAgentApplication(w.t(), {
      name: 'Kiran Patel',
      phone,
      cityCode: 'RPR',
      vehicleType: 'scooter',
    });
    const [app] = await w.db
      .select({ code: s.partnerApplications.code })
      .from(s.partnerApplications)
      .where(eq(s.partnerApplications.phone, phone));
    const inv = await createAgentInvite(w.t(), {
      scope: { all: true },
      staffUserId: w.staff,
      keyring,
      from: { applicationCode: app!.code },
    });
    return outboxFor(`delivery_agent_invite:${inv.id}:whatsapp`);
  }

  it('signed-in application: none when the applicant turned WhatsApp off', async () => {
    await w.db
      .insert(s.notificationTemplates)
      .values({
        key: 'delivery.agent_application',
        channel: 'whatsapp',
        locale: 'en',
        body: 'x',
        enabled: true,
      })
      .onConflictDoNothing();
    const userId = await account('+919720000001', { optedOut: true });
    await submitMyAgentApplication(w.t(), {
      name: 'Raju Verma',
      cityCode: 'RPR',
      vehicleType: 'bike',
      userId,
    });
    const rows = await w.db
      .select()
      .from(s.notificationOutbox)
      .where(
        and(
          eq(s.notificationOutbox.channel, 'whatsapp'),
          eq(s.notificationOutbox.templateKey, 'delivery.agent_application'),
        ),
      );
    expect(rows).toHaveLength(0);
  });

  it('invite to a phone with no account: queued (approval gate only, no switch to read)', async () => {
    const rows = await inviteFromApplication('+919720000002');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.recipientUserId).toBeNull();
  });

  it('invite to an account that turned WhatsApp off, or reads Hindi with only English on: none', async () => {
    await account('+919720000003', { optedOut: true });
    expect(await inviteFromApplication('+919720000003')).toHaveLength(0);
    await account('+919720000004', { language: 'hi' });
    expect(await inviteFromApplication('+919720000004')).toHaveLength(0);
  });

  it('invite to an account with WhatsApp on: queued in their language, tied to the account', async () => {
    const userId = await account('+919720000005');
    const rows = await inviteFromApplication('+919720000005');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ recipientUserId: userId, locale: 'en' });
  });
});
