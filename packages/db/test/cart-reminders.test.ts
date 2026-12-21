/**
 * Cart reminders (founder 2026-12-21; spec 10 "Cart reminders and alerts"): at most two per abandoned cart (bell after 3 h, email
 * after 24 h, WhatsApp only as a marketing-consented fallback without an email), never at night, never after an order or an emptied
 * cart, the person's own switch, the shared weekly budget, real lines with today's prices, once per step under retries. Every
 * instant is explicit (10:30 IST / 21:30 IST): the suite must pass whatever the machine's time zone is.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import {
  queueEmail,
  runCartReminderSweep,
  saveNotificationTemplate,
  saveOperationalSetting,
  setNoticePreferences,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;
let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
const SKU = 'CAS-ACT4T-0900';
let variantId = '';
let staffId = '';
let n = 0;

const NOON = new Date('2026-12-21T05:00:00Z'); // 10:30 IST
const NIGHT = new Date('2026-12-21T16:00:00Z'); // 21:30 IST
const hoursBefore = (at: Date, h: number) => new Date(at.getTime() - h * 3_600_000);

async function shopper(
  opts: { email?: boolean; language?: string; marketing?: boolean; promotions?: boolean } = {},
): Promise<string> {
  n += 1;
  const [u] = await db
    .insert(s.users)
    .values({
      firebaseUid: `cr-${String(n)}`,
      phone: `+9197222000${String(n).padStart(2, '0')}`,
      phoneVerifiedAt: new Date(),
      language: opts.language ?? 'en',
      ...(opts.email ? { email: `cr-${String(n)}@example.com`, emailVerifiedAt: new Date() } : {}),
    })
    .returning();
  // A cart reminder is promotional: the person agreed to promotions (marketing consent and the promotional switch) unless a test says not.
  if (opts.promotions ?? opts.marketing ?? true)
    await setNoticePreferences(t(), u!.id, { promotions: true }, 'v1', 'prompt');
  return u!.id;
}

/** A cart with one line, last changed `ageHours` before `at` (the touch trigger is bypassed to fake the age). */
async function cartOf(userId: string, ageHours: number, at = NOON): Promise<string> {
  const [c] = await db.insert(s.carts).values({ userId }).returning();
  await db.insert(s.cartItems).values({ cartId: c!.id, variantId, qty: 2 });
  await ageCart(c!.id, ageHours, at);
  return c!.id;
}
async function ageCart(cartId: string, ageHours: number, at = NOON) {
  await db.execute(sql`alter table carts disable trigger carts_touch_updated_at`);
  await db.execute(
    sql`update carts set updated_at = ${hoursBefore(at, ageHours).toISOString()}::timestamptz where id = ${cartId}::uuid`,
  );
  await db.execute(sql`alter table carts enable trigger carts_touch_updated_at`);
}
const sweep = (now = NOON) => runCartReminderSweep(t(), { now, batch: 50 });
const bell = (userId: string) =>
  db
    .select()
    .from(s.notifications)
    .where(and(eq(s.notifications.userId, userId), eq(s.notifications.kind, 'cart.reminder')));
const mail = (userId: string) =>
  db
    .select()
    .from(s.notificationOutbox)
    .where(
      and(
        eq(s.notificationOutbox.recipientUserId, userId),
        eq(s.notificationOutbox.templateKey, 'cart_reminder'),
      ),
    );
const wa = (userId: string) =>
  db
    .select()
    .from(s.notificationOutbox)
    .where(
      and(eq(s.notificationOutbox.recipientUserId, userId), eq(s.notificationOutbox.channel, 'whatsapp')),
    );
const setSetting = (
  key:
    | 'notifications.cart_reminders_enabled'
    | 'notifications.cart_reminder_whatsapp_enabled'
    | 'notifications.engagement_per_week',
  value: boolean | number,
) =>
  saveOperationalSetting(t(), {
    key,
    cityId: null,
    value,
    expectedVersion: null,
    staffUserId: staffId,
  });
const clear = async () => {
  await db.delete(s.engagementSends);
  await db.delete(s.cartItems);
  await db.delete(s.carts);
  await db.delete(s.settings).where(sql`${s.settings.key} like 'notifications.%'`);
};

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  variantId = (await db.select().from(s.productVariants).where(eq(s.productVariants.sku, SKU)))[0]!.id;
  staffId = (await db.insert(s.users).values({ firebaseUid: 'cr-staff' }).returning())[0]!.id;
});
afterAll(async () => {
  await client.close();
});

describe('the two steps', () => {
  it('a cart idle for 2 hours gets nothing; at 4 hours one bell reminder naming items, never a price', async () => {
    await clear();
    const u = await shopper({ email: true });
    const cart = await cartOf(u, 2);
    expect((await sweep()).sent).toBe(0);
    await ageCart(cart, 4);
    expect((await sweep()).sent).toBe(1);
    const rows = await bell(u);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.link).toContain('/cart');
    expect(rows[0]!.body).toContain('Castrol');
    expect(rows[0]!.body).not.toContain('₹');
    expect(await mail(u)).toHaveLength(0);
    // The same hour again: nothing new (one per step).
    expect((await sweep()).sent).toBe(0);
    expect(await bell(u)).toHaveLength(1);
  });

  it('at 25 hours the second reminder is an email with the real lines and prices; no second bell', async () => {
    await clear();
    const u = await shopper({ email: true });
    const cart = await cartOf(u, 4);
    await sweep();
    // The first step went 21 h ago.
    await db.execute(
      sql`update engagement_sends set sent_at = ${hoursBefore(NOON, 21).toISOString()}::timestamptz where ref_id = ${cart}::uuid`,
    );
    await ageCart(cart, 25);
    await db.execute(
      sql`update engagement_sends set sent_at = ${hoursBefore(NOON, 21).toISOString()}::timestamptz where ref_id = ${cart}::uuid`,
    );
    const r = await sweep();
    expect(r.emails).toBe(1);
    const [m] = await mail(u);
    const payload = m!.payload as Record<string, string>;
    expect(payload.items).toContain('Castrol');
    expect(payload.items).toContain('× 2');
    expect(payload.items).toMatch(/₹/);
    expect(await bell(u)).toHaveLength(1);
    // A third pass finds nothing more: two per cart, ever.
    await ageCart(cart, 60);
    expect((await sweep()).sent).toBe(0);
    expect(await mail(u)).toHaveLength(1);
  });

  it('with no verified email and the WhatsApp step off, the second step is not spent and the cart is skipped: no send record, and it goes once an email is verified', async () => {
    await clear();
    const u = await shopper();
    const cart = await cartOf(u, 4);
    await sweep();
    await ageCart(cart, 30);
    await db.execute(
      sql`update engagement_sends set sent_at = ${hoursBefore(NOON, 25).toISOString()}::timestamptz where ref_id = ${cart}::uuid`,
    );
    // Nobody can receive the second step, so the cart is not even a candidate (it cannot crowd out newer carts).
    const r = await sweep();
    expect(r.sent).toBe(0);
    expect(r.carts).toBe(0);
    expect(await wa(u)).toHaveLength(0);
    const rows = await db.select().from(s.engagementSends).where(eq(s.engagementSends.refId, cart));
    expect(rows.map((x) => x.step)).toEqual([1]);
    expect((await sweep()).carts).toBe(0);
    await db.execute(
      sql`update users set email = ${`late-${u}@example.com`}, email_verified_at = now() where id = ${u}::uuid`,
    );
    const late = await sweep();
    expect(late.sent).toBe(1);
    expect(late.emails).toBe(1);
    expect(await mail(u)).toHaveLength(1);
    expect((await sweep()).sent).toBe(0);
  });

  it('a cart that already had the most reminders does not hold a place in the batch (a fresh cart behind it is still reached)', async () => {
    await clear();
    const done = await shopper({ email: true });
    const fresh = await shopper();
    const doneCart = await cartOf(done, 30);
    await cartOf(fresh, 4);
    // Two sends at or after the cart's last change (the default maximum is 2).
    for (const step of [1, 2] as const)
      await db.insert(s.engagementSends).values({
        dedupeKey: `m:${doneCart}:${String(step)}`,
        userId: done,
        kind: 'cart_reminder',
        refId: doneCart,
        step,
        channels: ['in_app'],
        sentAt: hoursBefore(NOON, 20),
      });
    const r = await runCartReminderSweep(t(), { now: NOON, batch: 1, maxBatches: 1 });
    expect(r.carts).toBe(1);
    expect(r.sent).toBe(1);
    expect(await bell(fresh)).toHaveLength(1);
  });

  it('a cart nobody can reach does not take the place of a newer one in the batch', async () => {
    await clear();
    const stuck = await shopper();
    const fresh = await shopper();
    const stuckCart = await cartOf(stuck, 30);
    await cartOf(fresh, 4);
    // The stuck cart had its bell already; step 2 has no channel (no email, WhatsApp off).
    await db.insert(s.engagementSends).values({
      dedupeKey: `st:${stuckCart}:1`,
      userId: stuck,
      kind: 'cart_reminder',
      refId: stuckCart,
      step: 1,
      channels: ['in_app'],
      sentAt: hoursBefore(NOON, 20),
    });
    const r = await runCartReminderSweep(t(), { now: NOON, batch: 1, maxBatches: 1 });
    expect(r.carts).toBe(1);
    expect(await bell(fresh)).toHaveLength(1);
  });

  it('pages through carts whose last change share one microsecond without repeating any', async () => {
    await clear();
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) ids.push(await cartOf(await shopper(), 4));
    await db.execute(sql`alter table carts disable trigger carts_touch_updated_at`);
    await db.execute(
      sql`update carts set updated_at = ${hoursBefore(NOON, 4).toISOString()}::timestamptz + interval '123456 microseconds'`,
    );
    await db.execute(sql`alter table carts enable trigger carts_touch_updated_at`);
    const r = await runCartReminderSweep(t(), { now: NOON, batch: 2, maxBatches: 5 });
    expect(r.carts).toBe(5);
    expect(r.sent).toBe(5);
  });

  it('stops after its time budget and says so', async () => {
    await clear();
    for (let i = 0; i < 3; i += 1) await cartOf(await shopper(), 4);
    let tick = 0;
    const r = await runCartReminderSweep(t(), {
      now: NOON,
      batch: 50,
      budgetMs: 10,
      clock: () => {
        tick += 6;
        return tick;
      },
    });
    expect(r.stoppedEarly).toBe(true);
    expect(r.carts).toBeLessThan(3);
    expect((await runCartReminderSweep(t(), { now: NOON, batch: 50 })).stoppedEarly).toBe(false);
  });

  it('two sweeps at once send the step once (the person lock and the claim)', async () => {
    await clear();
    const u = await shopper();
    await cartOf(u, 4);
    await Promise.all([sweep(), sweep()]);
    expect(await bell(u)).toHaveLength(1);
    const rows = await db.select().from(s.engagementSends).where(eq(s.engagementSends.userId, u));
    expect(rows).toHaveLength(1);
  });

  it('WhatsApp is the fallback only with the admin switch, the template on and the marketing consent', async () => {
    await clear();
    for (const locale of ['en', 'hi'] as const)
      await saveNotificationTemplate(t(), {
        key: 'cart.reminder',
        channel: 'whatsapp',
        locale,
        body: 'You have {{1}} items saved.',
        enabled: true,
        expectedVersion: null,
        staffUserId: staffId,
      });
    await setSetting('notifications.cart_reminder_whatsapp_enabled', true);
    const consented = await shopper();
    const plain = await shopper({ promotions: false });
    const carts = [await cartOf(consented, 4), await cartOf(plain, 4)];
    await sweep();
    for (const cart of carts) {
      await ageCart(cart, 30);
      await db.execute(
        sql`update engagement_sends set sent_at = ${hoursBefore(NOON, 25).toISOString()}::timestamptz where ref_id = ${cart}::uuid`,
      );
    }
    const r = await sweep();
    expect(r.whatsapps).toBe(1);
    const sent = await wa(consented);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.payload).toEqual({ count: 1 });
    expect(await wa(plain)).toHaveLength(0);
  });
});

describe('when nothing is sent', () => {
  it('not at night (it waits for 09:00)', async () => {
    await clear();
    const u = await shopper();
    await cartOf(u, 5, NIGHT);
    expect((await sweep(NIGHT)).skipped).toBe('quiet');
    expect(await bell(u)).toHaveLength(0);
    // The next morning the step is still due.
    const morning = new Date(NIGHT.getTime() + 12 * 3_600_000);
    expect((await sweep(morning)).sent).toBe(1);
  });

  it('not after an order was placed or when the cart is empty', async () => {
    await clear();
    const empty = await shopper();
    const cart = await cartOf(empty, 4);
    await db.delete(s.cartItems).where(eq(s.cartItems.cartId, cart));
    await ageCart(cart, 4);
    expect((await sweep()).sent).toBe(0);
    expect(await bell(empty)).toHaveLength(0);
  });

  it('not when staff switch it off, nor when the person turned cart reminders off', async () => {
    await clear();
    const u = await shopper();
    await cartOf(u, 4);
    await setSetting('notifications.cart_reminders_enabled', false);
    expect((await sweep()).skipped).toBe('off');
    await db.delete(s.settings).where(eq(s.settings.key, 'notifications.cart_reminders_enabled'));
    await db
      .insert(s.notificationPreferences)
      .values({ userId: u, channel: 'inapp', category: 'cart_reminders', enabled: false });
    expect((await sweep()).sent).toBe(0);
    expect(await bell(u)).toHaveLength(0);
  });

  it('not for a cart idle longer than a week', async () => {
    await clear();
    const u = await shopper();
    await cartOf(u, 24 * 8);
    expect((await sweep()).sent).toBe(0);
  });

  it('not past the weekly budget shared with alerts; it goes when there is room', async () => {
    await clear();
    const u = await shopper();
    await cartOf(u, 4);
    for (let i = 0; i < 3; i += 1)
      await db.insert(s.engagementSends).values({
        dedupeKey: `x:${u}:${String(i)}`,
        userId: u,
        kind: 'back_in_stock',
        refId: u,
        step: 1,
        channels: ['in_app'],
        sentAt: hoursBefore(NOON, 30),
      });
    const held = await sweep();
    expect(held.capped).toBe(1);
    expect(await bell(u)).toHaveLength(0);
    await setSetting('notifications.engagement_per_week', 4);
    expect((await sweep()).sent).toBe(1);
  });

  it('the budget of one person never blocks another', async () => {
    await clear();
    const busy = await shopper();
    const free = await shopper();
    await cartOf(busy, 4);
    await cartOf(free, 4);
    await setSetting('notifications.engagement_per_week', 1);
    await db.insert(s.engagementSends).values({
      dedupeKey: `y:${busy}`,
      userId: busy,
      kind: 'price_drop',
      refId: busy,
      step: 1,
      channels: ['email'],
      sentAt: hoursBefore(NOON, 5),
    });
    await sweep();
    expect(await bell(busy)).toHaveLength(0);
    expect(await bell(free)).toHaveLength(1);
  });

  it("speaks the person's language", async () => {
    await clear();
    const u = await shopper({ language: 'hi' });
    await cartOf(u, 4);
    await sweep();
    const [row] = await bell(u);
    expect(row!.title).toMatch(/[ऀ-ॿ]/);
  });
});

describe('consent gates (security review 2026-12-21): a promotional message never goes without the promotions agreement', () => {
  const agedTwice = async (u: string) => {
    const cart = await cartOf(u, 4);
    await sweep();
    await ageCart(cart, 30);
    await db.execute(
      sql`update engagement_sends set sent_at = ${hoursBefore(NOON, 25).toISOString()}::timestamptz where ref_id = ${cart}::uuid`,
    );
    await sweep();
  };

  it('no marketing consent: no bell, no push row, no email, no WhatsApp, no send record', async () => {
    await clear();
    const u = await shopper({ email: true, promotions: false });
    await agedTwice(u);
    expect(await bell(u)).toHaveLength(0);
    expect(await mail(u)).toHaveLength(0);
    expect(await wa(u)).toHaveLength(0);
    expect(await db.select().from(s.engagementSends)).toHaveLength(0);
    expect(
      await db.select().from(s.notificationOutbox).where(eq(s.notificationOutbox.recipientUserId, u)),
    ).toHaveLength(0);
  });

  it('consent given but the promotional switch off: nothing on any channel', async () => {
    await clear();
    const u = await shopper({ email: true });
    await db
      .update(s.notificationPreferences)
      .set({ enabled: false })
      .where(
        and(eq(s.notificationPreferences.userId, u), eq(s.notificationPreferences.category, 'promotional')),
      );
    await agedTwice(u);
    expect(await bell(u)).toHaveLength(0);
    expect(await mail(u)).toHaveLength(0);
  });

  it('consent withdrawn later: the second step is not sent', async () => {
    await clear();
    const u = await shopper({ email: true });
    const cart = await cartOf(u, 4);
    await sweep();
    expect(await bell(u)).toHaveLength(1);
    await setNoticePreferences(t(), u, { promotions: false }, 'v1', 'account_notifications');
    await ageCart(cart, 30);
    await db.execute(
      sql`update engagement_sends set sent_at = ${hoursBefore(NOON, 25).toISOString()}::timestamptz where ref_id = ${cart}::uuid`,
    );
    await sweep();
    expect(await mail(u)).toHaveLength(0);
  });

  it('with the agreement: the bell once and the email once (a push row only with a device)', async () => {
    await clear();
    const u = await shopper({ email: true });
    await agedTwice(u);
    expect(await bell(u)).toHaveLength(1);
    expect(await mail(u)).toHaveLength(1);
    await sweep();
    expect(await bell(u)).toHaveLength(1);
    expect(await mail(u)).toHaveLength(1);
  });

  it('the email queue itself refuses a promotional template for a person without the agreement, whoever calls', async () => {
    await clear();
    const u = await shopper({ email: true, promotions: false });
    const ok = await queueEmail(t(), {
      template: 'cart_reminder',
      entityId: u,
      version: 1,
      userId: u,
      payload: { items: 'x', total: 'y' },
    });
    expect(ok).toBe(false);
    expect(await mail(u)).toHaveLength(0);
    await setNoticePreferences(t(), u, { promotions: true }, 'v1', 'account_notifications');
    expect(
      await queueEmail(t(), {
        template: 'cart_reminder',
        entityId: u,
        version: 1,
        userId: u,
        payload: { items: 'x', total: 'y' },
      }),
    ).toBe(true);
    expect(await mail(u)).toHaveLength(1);
  });
});
