/**
 * Who is told when an order is cancelled or rejected (spec 05 "Notifications", spec 10, spec 24 § 10; live ₹1 rider
 * test 2026-11-30, order MD-RPR-2026-GH5KND-1): the shop that already accepted the order is told not to hand it over
 * (bell + email), a delivery agent holding or offered the job is told the job is off (bell + email), and the customer
 * gets the "could not fulfil" WhatsApp for a staff or system cancel the customer did not ask for. Everything is queued
 * in the transaction of the cancel, once.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import * as s from '../src/schema';
import {
  acceptDeliveryOffer,
  acceptShopOffer,
  advanceShopOrder,
  cancelMyOrder,
  cancelOrderAsStaff,
  declineShopOffer,
  offerDeliveryJob,
  rejectOrder,
  routeOrder,
} from '../src/repo';
import {
  jobOf,
  keyring,
  makeAgent,
  makeWorld,
  orderOf,
  packedOnlineOrder,
  placeOnlineOrder,
  type World,
} from './delivery-fixture';

let w: World;

beforeAll(async () => {
  w = await makeWorld();
  await w.db.insert(s.shopUsers).values({ shopId: w.shopId, userId: w.shopUser, role: 'owner' });
  await w.db
    .update(s.users)
    .set({ email: 'owner@shop.test', emailVerifiedAt: new Date() })
    .where(eq(s.users.id, w.shopUser));
  await w.db
    .update(s.users)
    .set({ phone: '+919812345678', email: 'ravi@customer.test', emailVerifiedAt: new Date() })
    .where(eq(s.users.id, w.customer));
  // Customers may cancel their own prepaid orders until the shop packs them (admin switch, Q25).
  await w.db.insert(s.settings).values({ key: 'orders.customer_self_cancel_online', value: true });
  // Staff switched the customer's "could not fulfil" WhatsApp on (Meta statuses are not synced in tests: no gate).
  await w.db
    .insert(s.notificationTemplates)
    .values({ key: 'order.rejected', channel: 'whatsapp', locale: 'en', body: 'x {{1}}', enabled: true });
});
afterAll(async () => {
  await w.close();
});
beforeEach(async () => {
  await w.db.execute(sql`delete from notification_outbox`);
  await w.db.execute(sql`delete from notifications`);
});

const noticesOf = (userId: string, kind: string) =>
  w.db
    .select()
    .from(s.notifications)
    .where(and(eq(s.notifications.userId, userId), eq(s.notifications.kind, kind)));
const outboxOf = (userId: string, templateKey: string) =>
  w.db
    .select()
    .from(s.notificationOutbox)
    .where(
      and(
        eq(s.notificationOutbox.recipientUserId, userId),
        eq(s.notificationOutbox.templateKey, templateKey),
      ),
    );

async function staffCancel(
  code: string,
  reasonCode: 'customer_unreachable' | 'changed_mind' = 'customer_unreachable',
) {
  const o = await orderOf(w, code);
  return cancelOrderAsStaff(w.t(), {
    cityIds: 'all',
    code,
    reasonCode,
    expectedVersion: o.version,
    staffUserId: w.staff,
  });
}

async function readyForPickup(code: string) {
  const o = await orderOf(w, code);
  await advanceShopOrder(w.t(), {
    shopIds: [w.shopId],
    code,
    expectedVersion: o.version,
    step: { to: 'ready_for_pickup' },
    staffUserId: w.shopUser,
    keyring,
  });
}

async function offerToAgent(orderId: string) {
  const job = await jobOf(w, orderId);
  const agent = await makeAgent(w);
  await w.db
    .update(s.users)
    .set({ email: `rider-${agent.userId.slice(-12)}@agent.test`, emailVerifiedAt: new Date() })
    .where(eq(s.users.id, agent.userId));
  const { offerId } = await offerDeliveryJob(w.t(), {
    scope: { all: true },
    staffUserId: w.staff,
    jobId: job.id,
    agentId: agent.agentId,
    expectedVersion: job.version,
  });
  return { ...agent, offerId };
}

async function expectShopTold(orderCodeGroup: string) {
  const bell = await noticesOf(w.shopUser, 'shop.order_cancelled');
  expect(bell).toHaveLength(1);
  expect(bell[0]!.body).toContain(orderCodeGroup);
  const mail = await outboxOf(w.shopUser, 'shop_order_cancelled');
  expect(mail).toHaveLength(1);
  expect(mail[0]).toMatchObject({ channel: 'email', recipient: 'owner@shop.test' });
  // A shop never receives the customer's contact details.
  expect(JSON.stringify(mail[0]!.payload)).not.toContain('+9198');
}

describe('a cancel after the shop accepted tells the shop (spec 05)', () => {
  it('staff cancel of a packed order: shop bell + email, customer bell + email + WhatsApp', async () => {
    const { code } = await packedOnlineOrder(w);
    await staffCancel(code);
    const o = await orderOf(w, code);
    expect(o.status).toBe('cancelled');
    const group = (await w.db.select().from(s.orderGroups).where(eq(s.orderGroups.id, o.groupId)))[0]!;
    await expectShopTold(code);
    expect(await noticesOf(w.customer, 'order.cancelled')).toHaveLength(1);
    expect(await outboxOf(w.customer, 'order_cancelled')).toHaveLength(1);
    const wa = await outboxOf(w.customer, 'order.rejected');
    expect(wa).toHaveLength(1);
    expect(wa[0]).toMatchObject({
      channel: 'whatsapp',
      recipient: '+919812345678',
      payload: { orderCode: group.code },
    });
  });

  it('staff cancel of an accepted (confirmed, not packed) order tells the shop', async () => {
    const code = await acceptedOnly();
    await staffCancel(code);
    await expectShopTold(code);
  });

  it('the customer cancelling an accepted order tells the shop; no WhatsApp to the customer who did it', async () => {
    const code = await acceptedOnly();
    const o = await orderOf(w, code);
    await cancelMyOrder(w.t(), {
      userId: w.customer,
      code,
      reasonCode: 'changed_mind',
      expectedVersion: o.version,
    });
    await expectShopTold(code);
    expect(await noticesOf(w.customer, 'order.cancelled')).toHaveLength(1);
    expect(await outboxOf(w.customer, 'order.rejected')).toHaveLength(0);
  });

  it('a staff cancel the customer asked for (changed mind) sends no "could not fulfil" WhatsApp', async () => {
    const { code } = await packedOnlineOrder(w);
    await staffCancel(code, 'changed_mind');
    await expectShopTold(code);
    expect(await outboxOf(w.customer, 'order.rejected')).toHaveLength(0);
  });

  it('ready for pickup with an open rider offer: shop told, the offered rider told the job is off', async () => {
    const { code, orderId } = await packedOnlineOrder(w);
    await readyForPickup(code);
    const agent = await offerToAgent(orderId);
    await staffCancel(code);
    await expectShopTold(code);
    expect(await noticesOf(agent.userId, 'delivery.job_withdrawn')).toHaveLength(1);
    const mail = await outboxOf(agent.userId, 'delivery_job_withdrawn');
    expect(mail).toHaveLength(1);
    expect(mail[0]!.payload).toEqual({ orderCode: code });
    expect((await jobOf(w, orderId)).status).toBe('cancelled');
  });

  it('ready for pickup with a rider who accepted: shop told, rider told once', async () => {
    const { code, orderId } = await packedOnlineOrder(w);
    await readyForPickup(code);
    const agent = await offerToAgent(orderId);
    await acceptDeliveryOffer(w.t(), { userId: agent.userId, offerId: agent.offerId });
    await staffCancel(code);
    await expectShopTold(code);
    expect(await noticesOf(agent.userId, 'delivery.job_withdrawn')).toHaveLength(1);
    expect(await outboxOf(agent.userId, 'delivery_job_withdrawn')).toHaveLength(1);
  });

  it('a cancel before any shop accepted tells no shop', async () => {
    const code = await routedOnly();
    const o = await orderOf(w, code);
    await cancelMyOrder(w.t(), {
      userId: w.customer,
      code,
      reasonCode: 'changed_mind',
      expectedVersion: o.version,
    });
    expect(await noticesOf(w.shopUser, 'shop.order_cancelled')).toHaveLength(0);
    expect(await outboxOf(w.shopUser, 'shop_order_cancelled')).toHaveLength(0);
  });

  it('a rejected order (shop declined, staff reject) tells the customer by WhatsApp, no shop cancel notice', async () => {
    const code = await routedOnly();
    const assignmentId = await offeredAssignment(code);
    await declineShopOffer(w.t(), {
      shopIds: [w.shopId],
      assignmentId,
      reasonCode: 'out_of_stock',
      staffUserId: w.shopUser,
    });
    const o = await orderOf(w, code);
    await rejectOrder(w.t(), {
      scope: { all: true },
      code,
      reasonCode: 'no_stock_nearby',
      message: 'No shop near you has this part today.',
      expectedVersion: o.version,
      staffUserId: w.staff,
    });
    expect(await outboxOf(w.customer, 'order.rejected')).toHaveLength(1);
    expect(await noticesOf(w.shopUser, 'shop.order_cancelled')).toHaveLength(0);
  });

  it('a rolled-back cancel tells nobody', async () => {
    const { code } = await packedOnlineOrder(w);
    const o = await orderOf(w, code);
    await expect(
      cancelOrderAsStaff(w.t(), {
        cityIds: 'all',
        code,
        reasonCode: 'customer_unreachable',
        expectedVersion: o.version - 1,
        staffUserId: w.staff,
      }),
    ).rejects.toMatchObject({ code: 'STALE_ORDER' });
    expect(await noticesOf(w.shopUser, 'shop.order_cancelled')).toHaveLength(0);
    expect(await outboxOf(w.customer, 'order.rejected')).toHaveLength(0);
  });
});

/** The shop's open offer of a sub-order. */
async function offeredAssignment(code: string): Promise<string> {
  const [a] = await w.db
    .select({ id: s.orderAssignments.id })
    .from(s.orderAssignments)
    .innerJoin(s.orders, eq(s.orders.id, s.orderAssignments.orderId))
    .where(and(eq(s.orders.code, code), eq(s.orderAssignments.status, 'offered')));
  return a!.id;
}

/** Routed to the shop and accepted, not packed. */
async function acceptedOnly(): Promise<string> {
  const code = await routedOnly();
  await acceptShopOffer(w.t(), {
    shopIds: [w.shopId],
    assignmentId: await offeredAssignment(code),
    staffUserId: w.shopUser,
  });
  expect((await orderOf(w, code)).status).toBe('confirmed');
  return code;
}

/** A prepaid order routed to the shop, still waiting for its answer. */
async function routedOnly(): Promise<string> {
  const { code } = await placeOnlineOrder(w);
  const o = await orderOf(w, code);
  await routeOrder(w.t(), {
    scope: { all: true },
    code,
    shopId: w.shopId,
    expectedVersion: o.version,
    staffUserId: w.staff,
  });
  return code;
}
