/**
 * Shop WhatsApp for order moves (gap audit 2026-12-13, spec 10): `order.routed` (an order is offered to the shop: accept or
 * decline within the timer) and `partner.order_cancelled` (the shop had accepted it and it was cancelled: do not hand it
 * over). Both queue only for an active shop person with a phone, only when staff switched the event on for the person's
 * language (Meta statuses are not synced in tests, so no approval gate), only when the person did not turn WhatsApp off,
 * exactly once per person, and carry the order code only.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import * as s from '../src/schema';
import { cancelOrderAsStaff, routeOrder } from '../src/repo';
import { orderOf, packedOnlineOrder, placeOnlineOrder, makeWorld, type World } from './delivery-fixture';

let w: World;
let helper: string;

beforeAll(async () => {
  w = await makeWorld();
  await w.db.insert(s.shopUsers).values({ shopId: w.shopId, userId: w.shopUser, role: 'owner' });
  await w.db
    .update(s.users)
    .set({ phone: '+919812340001', language: 'en' })
    .where(eq(s.users.id, w.shopUser));
  // A second person of the shop who reads Hindi (the Hindi template stays off), one who turned WhatsApp off.
  helper = (
    await w.db
      .insert(s.users)
      .values({ firebaseUid: 'fb-gap-hi', phone: '+919812340002', language: 'hi' })
      .returning()
  )[0]!.id;
  await w.db.insert(s.shopUsers).values({ shopId: w.shopId, userId: helper, role: 'staff' });
  const quiet = (
    await w.db
      .insert(s.users)
      .values({ firebaseUid: 'fb-gap-quiet', phone: '+919812340003', language: 'en' })
      .returning()
  )[0]!.id;
  await w.db.insert(s.shopUsers).values({ shopId: w.shopId, userId: quiet, role: 'staff' });
  await w.db
    .insert(s.notificationPreferences)
    .values({ userId: quiet, channel: 'whatsapp', category: 'transactional', enabled: false });
});
afterAll(async () => {
  await w.close();
});
beforeEach(async () => {
  await w.db.execute(sql`delete from notification_outbox`);
  await w.db.execute(
    sql`delete from notification_templates where channel = 'whatsapp' and key in ('order.routed','partner.order_cancelled')`,
  );
});

const switchOn = (key: string, locale: 'en' | 'hi' = 'en') =>
  w.db
    .insert(s.notificationTemplates)
    .values({ key, channel: 'whatsapp', locale, body: 'x {{1}}', enabled: true })
    .onConflictDoNothing();
const sent = (key: string) =>
  w.db
    .select()
    .from(s.notificationOutbox)
    .where(and(eq(s.notificationOutbox.channel, 'whatsapp'), eq(s.notificationOutbox.templateKey, key)));

async function route(code: string) {
  const o = await orderOf(w, code);
  return routeOrder(w.t(), {
    scope: { all: true },
    code,
    shopId: w.shopId,
    expectedVersion: o.version,
    staffUserId: w.staff,
  });
}

describe('order.routed WhatsApp to the shop (partner_new_order)', () => {
  it('is off until staff switch the event on', async () => {
    const { code } = await placeOnlineOrder(w);
    await route(code);
    expect(await sent('order.routed')).toHaveLength(0);
  });

  it('queues once for the person whose language is on, with the code and the timer only', async () => {
    await switchOn('order.routed');
    const { code } = await placeOnlineOrder(w);
    const routed = await route(code);
    const rows = await sent('order.routed');
    // Not the Hindi reader (template off), not the person who turned WhatsApp off.
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ recipientUserId: w.shopUser, recipient: '+919812340001', locale: 'en' });
    expect(rows[0]!.dedupeKey).toBe(`order.routed:${routed.assignmentId}:${w.shopUser}:whatsapp`);
    expect(Object.keys(rows[0]!.payload as object).sort()).toEqual(['acceptMinutes', 'orderCode']);
    expect(JSON.stringify(rows[0]!.payload)).not.toMatch(/Ravi|9876543210|Pandri/);
  });

  it('reaches the Hindi reader once the Hindi template is on', async () => {
    await switchOn('order.routed');
    await switchOn('order.routed', 'hi');
    const { code } = await placeOnlineOrder(w);
    await route(code);
    const rows = await sent('order.routed');
    expect(rows.map((r) => r.recipientUserId).sort()).toEqual([w.shopUser, helper].sort());
  });
});

describe('partner.order_cancelled WhatsApp to the shop (partner_order_cancelled)', () => {
  it('is off until staff switch the event on', async () => {
    const { code } = await packedOnlineOrder(w);
    const o = await orderOf(w, code);
    await cancelOrderAsStaff(w.t(), {
      cityIds: 'all',
      code,
      reasonCode: 'customer_unreachable',
      expectedVersion: o.version,
      staffUserId: w.staff,
    });
    expect(await sent('partner.order_cancelled')).toHaveLength(0);
  });

  it('queues once per person when an accepted order is cancelled, the order code only', async () => {
    await switchOn('partner.order_cancelled');
    const { code } = await packedOnlineOrder(w);
    const o = await orderOf(w, code);
    await cancelOrderAsStaff(w.t(), {
      cityIds: 'all',
      code,
      reasonCode: 'customer_unreachable',
      expectedVersion: o.version,
      staffUserId: w.staff,
    });
    const rows = await sent('partner.order_cancelled');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      recipientUserId: w.shopUser,
      locale: 'en',
      payload: { orderCode: code },
    });
  });

  it('a cancel before any shop accepted tells no shop', async () => {
    await switchOn('partner.order_cancelled');
    const { code } = await placeOnlineOrder(w);
    await route(code);
    const o = await orderOf(w, code);
    await cancelOrderAsStaff(w.t(), {
      cityIds: 'all',
      code,
      reasonCode: 'customer_unreachable',
      expectedVersion: o.version,
      staffUserId: w.staff,
    });
    expect(await sent('partner.order_cancelled')).toHaveLength(0);
  });
});
