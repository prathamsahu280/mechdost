/**
 * Q-NT-4 (spec 24 § 10, spec 10): the rider's urgent `delivery.offer` bell is marked done in the transaction that
 * closes the offer (runs out, taken back by staff, rider paused, order cancelled, rider accepted or declined), like
 * the shop's `shop.order_routed`; and the offer WhatsApp goes through the same gates as every other WhatsApp send:
 * the rider's language must be enabled (and Meta-approved once synced) and the rider's own WhatsApp switch on.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import * as s from '../src/schema';
import {
  acceptDeliveryOffer,
  advanceShopOrder,
  cancelOrderAsStaff,
  declineDeliveryOffer,
  expireDueDeliveryOffers,
  offerDeliveryJob,
  setAgentStatus,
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
