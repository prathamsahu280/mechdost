/**
 * Price-drop and back-in-stock alerts (founder 2026-12-21; spec 10 "Cart reminders and alerts"): asking records the narrow consent,
 * a drop is claimed only when the live price AND the daily record show it (integer paise, same pack and city), one message per
 * request, quiet hours, the shared weekly budget, consent withdrawal, expiry, own data only. All times are IST-safe: the sweep gets
 * an explicit `now` at 10:30 IST (daytime) or 21:30 IST (quiet).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import { istDateString } from '@mechdost/shared/time';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import {
  cancelAlert,
  createAlert,
  getAlertState,
  listMyAlerts,
  runPriceAlertSweep,
  setNoticePreferences,
  saveOperationalSetting,
  stopAllAlerts,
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
let cityId = '';
let basePrice = 0;
let n = 0;

/** 10:30 IST and 21:30 IST on the same IST day (the server may run in UTC: both are explicit instants). */
const DAY = new Date('2026-12-21T05:00:00Z');
const NIGHT = new Date('2026-12-21T16:00:00Z');

async function person(opts: { email?: boolean; language?: string } = {}): Promise<string> {
  n += 1;
  const [u] = await db
    .insert(s.users)
    .values({
      firebaseUid: `pa-${String(n)}`,
      phone: `+9198111000${String(n).padStart(2, '0')}`,
      phoneVerifiedAt: new Date(),
      language: opts.language ?? 'en',
      ...(opts.email ? { email: `pa-${String(n)}@example.com`, emailVerifiedAt: new Date() } : {}),
    })
    .returning();
  return u!.id;
}
const ask = (userId: string, kind: 'price_drop' | 'back_in_stock', now = DAY) =>
  createAlert(t(), { userId, sku: SKU, kind, source: 'product_page', cityCode: 'RPR', locale: 'en' }, now);
const setPrice = (paise: number) =>
  db.execute(sql`update shop_inventory set selling_paise = ${paise} where variant_id = ${variantId}::uuid`);
const record = async (day: string, paise: number) => {
  await db
    .insert(s.variantPriceDaily)
    .values({ day, variantId, cityId, mrpPaise: 100000, minPricePaise: paise, offers: 1 })
    .onConflictDoUpdate({
      target: [s.variantPriceDaily.day, s.variantPriceDaily.variantId, s.variantPriceDaily.cityId],
      set: { minPricePaise: paise },
    });
};
const sweep = (now = DAY) => runPriceAlertSweep(t(), { now, batch: 50 });
const noticesOf = (userId: string, kind: string) =>
  db
    .select()
    .from(s.notifications)
    .where(and(eq(s.notifications.userId, userId), eq(s.notifications.kind, kind)));
const clearSends = async () => {
  await db.delete(s.engagementSends);
  await db.delete(s.variantPriceDaily);
  await db.delete(s.priceAlertSubscriptions);
};

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  const [v] = await db.select().from(s.productVariants).where(eq(s.productVariants.sku, SKU));
  variantId = v!.id;
  cityId = (await db.select().from(s.cities).where(eq(s.cities.code, 'RPR')))[0]!.id;
  const state = await getAlertState(t(), { sku: SKU, cityCode: 'RPR', locale: 'en' });
  basePrice = state.currentPricePaise!;
  // A single listing keeps the arithmetic exact.
  await db.execute(
    sql`delete from shop_inventory where variant_id = ${variantId}::uuid and id <> (select id from shop_inventory where variant_id = ${variantId}::uuid order by id limit 1)`,
  );
  await setPrice(basePrice);
});
afterAll(async () => {
  await client.close();
});

describe('asking for an alert', () => {
  it('records the narrow consent with the wording version and source, and the price to beat', async () => {
    const u = await person();
    const a = await ask(u, 'price_drop');
    expect(a).toMatchObject({ kind: 'price_drop', status: 'active', sku: SKU, basePricePaise: basePrice });
    const rows = await db.select().from(s.consents).where(eq(s.consents.userId, u));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ purpose: 'price_alerts', granted: true, source: 'product_page' });
    expect(rows[0]!.noticeVersion).toMatch(/^price-alerts-/);
    // The same request again is the same alert and writes no second consent row.
    const again = await ask(u, 'price_drop');
    expect(again.id).toBe(a.id);
    expect(await db.select().from(s.consents).where(eq(s.consents.userId, u))).toHaveLength(1);
    expect((await getAlertState(t(), { sku: SKU, cityCode: 'RPR', locale: 'en', userId: u })).active).toBe(
      true,
    );
  });

  it('refuses a back-in-stock alert for a pack that can be ordered, and a person with no verified contact', async () => {
    const u = await person();
    await expect(ask(u, 'back_in_stock')).rejects.toMatchObject({ code: 'ALREADY_AVAILABLE' });
    const [bare] = await db.insert(s.users).values({ firebaseUid: 'pa-bare' }).returning();
    await expect(ask(bare!.id, 'price_drop')).rejects.toMatchObject({ code: 'CONTACT_NOT_VERIFIED' });
  });

  it('stops at the admin limit per person', async () => {
    const staff = (await db.insert(s.users).values({ firebaseUid: 'pa-admin' }).returning())[0]!.id;
    await saveOperationalSetting(t(), {
      key: 'notifications.price_alert_max_per_person',
      cityId: null,
      value: 1,
      expectedVersion: null,
      staffUserId: staff,
    });
    const u = await person();
    await ask(u, 'price_drop');
    await db.execute(
      sql`delete from price_alert_subscriptions where user_id = ${u}::uuid and kind = 'back_in_stock'`,
    );
    await setActive(false);
    await expect(ask(u, 'back_in_stock')).rejects.toMatchObject({ code: 'ALERT_LIMIT' });
    await setActive(true);
    await db.delete(s.settings).where(eq(s.settings.key, 'notifications.price_alert_max_per_person'));
  });
});

async function setActive(on: boolean) {
  await db.execute(sql`update shop_inventory set active = ${on} where variant_id = ${variantId}::uuid`);
}

describe('price drop sender', () => {
  it('sends nothing for a small drop, nothing without a daily record, then one message when both show 5%', async () => {
    await clearSends();
    const u = await person({ email: true });
    const a = await ask(u, 'price_drop');
    // 3% lower: below the admin 5%.
    await setPrice(Math.floor((basePrice * 97) / 100));
    expect((await sweep()).sent).toBe(0);
    // 10% lower live, but no daily record yet: a drop the history cannot show is never claimed.
    await setPrice(Math.floor((basePrice * 90) / 100));
    const noRecord = await sweep();
    expect(noRecord.sent).toBe(0);
    expect(noRecord.noHistory).toBeGreaterThan(0);
    // The daily record shows it too.
    await record(istDateString(DAY), Math.floor((basePrice * 90) / 100));
    const done = await sweep();
    expect(done.sent).toBe(1);
    expect(done.emails).toBe(1);
    const [row] = await db
      .select()
      .from(s.priceAlertSubscriptions)
      .where(eq(s.priceAlertSubscriptions.id, a.id));
    expect(row).toMatchObject({ status: 'fired', firedPricePaise: Math.floor((basePrice * 90) / 100) });
    expect(await noticesOf(u, 'alert.price_drop')).toHaveLength(1);
    const mail = await db
      .select()
      .from(s.notificationOutbox)
      .where(
        and(
          eq(s.notificationOutbox.recipientUserId, u),
          eq(s.notificationOutbox.templateKey, 'alert_price_drop'),
        ),
      );
    expect(mail).toHaveLength(1);
    const body = mail[0]!.payload as Record<string, string>;
    expect(body.was).toContain('₹');
    expect(body.now).toContain('₹');
    // One message per request: a second pass sends nothing.
    expect((await sweep()).sent).toBe(0);
    expect(await noticesOf(u, 'alert.price_drop')).toHaveLength(1);
    await setPrice(basePrice);
  });

  it('is not spent when no channel takes the message: the request stays open and goes at a later pass', async () => {
    await clearSends();
    const u = await person();
    const a = await ask(u, 'price_drop');
    await setPrice(Math.floor((basePrice * 90) / 100));
    await record(istDateString(DAY), Math.floor((basePrice * 90) / 100));
    // The bell is already taken for this request (same dedupe key), and there is no verified email or WhatsApp.
    await db.execute(sql`update users set phone_verified_at = null where id = ${u}::uuid`);
    await db.insert(s.notifications).values({
      userId: u,
      category: 'reminders',
      kind: 'alert.price_drop',
      priority: 'info',
      entityType: 'account',
      entityId: a.id,
      dedupeKey: `alert.price_drop:${a.id}:v1`,
      title: 'x',
      body: 'x',
      link: '/en/shop',
    });
    const held = await sweep();
    expect(held.sent).toBe(0);
    expect(held.noChannel).toBe(1);
    const [open] = await db
      .select()
      .from(s.priceAlertSubscriptions)
      .where(eq(s.priceAlertSubscriptions.id, a.id));
    expect(open).toMatchObject({ status: 'active', firedAt: null, firedPricePaise: null });
    expect(await db.select().from(s.engagementSends).where(eq(s.engagementSends.refId, a.id))).toHaveLength(
      0,
    );
    // A verified email appears: the same request goes out now.
    await db.execute(
      sql`update users set email = ${`late-${u}@example.com`}, email_verified_at = now() where id = ${u}::uuid`,
    );
    const done = await sweep();
    expect(done.sent).toBe(1);
    expect(done.emails).toBe(1);
    await setPrice(basePrice);
  });

  it('visits every open request over successive runs, least recently visited first', async () => {
    await clearSends();
    const ids: string[] = [];
    for (let i = 0; i < 3; i += 1) ids.push((await ask(await person({ email: true }), 'price_drop')).id);
    // Distinct, old visit times (the sweep refreshes the one it visits).
    await db.execute(
      sql`alter table price_alert_subscriptions disable trigger price_alert_subscriptions_touch_updated_at`,
    );
    for (const [i, id] of ids.entries())
      await db.execute(
        sql`update price_alert_subscriptions set updated_at = ${`2026-01-0${String(i + 1)}T00:00:00Z`}::timestamptz where id = ${id}::uuid`,
      );
    await db.execute(
      sql`alter table price_alert_subscriptions enable trigger price_alert_subscriptions_touch_updated_at`,
    );
    const visitedCount = async () =>
      (
        await db.execute(
          sql`select count(*)::int as n from price_alert_subscriptions where updated_at > '2026-06-01T00:00:00Z'::timestamptz`,
        )
      ).rows[0] as { n: number };
    for (let run = 1; run <= 3; run += 1) {
      const r = await runPriceAlertSweep(t(), { now: DAY, batch: 1, maxBatches: 1 });
      expect(r.checked).toBe(1);
      expect((await visitedCount()).n).toBe(run);
    }
  });

  it('pages through more requests than one batch that share one microsecond, and every run visits different ones', async () => {
    await clearSends();
    for (let i = 0; i < 5; i += 1) await ask(await person({ email: true }), 'price_drop');
    const same = async () => {
      await db.execute(
        sql`alter table price_alert_subscriptions disable trigger price_alert_subscriptions_touch_updated_at`,
      );
      await db.execute(
        sql`update price_alert_subscriptions set updated_at = '2026-01-01 00:00:00.123456+00'::timestamptz`,
      );
      await db.execute(
        sql`alter table price_alert_subscriptions enable trigger price_alert_subscriptions_touch_updated_at`,
      );
    };
    const visited = async () =>
      (
        (
          await db.execute(
            sql`select count(*)::int as n from price_alert_subscriptions where updated_at > '2026-06-01T00:00:00Z'::timestamptz`,
          )
        ).rows[0] as { n: number }
      ).n;
    await same();
    // One run, three pages of 2: five distinct requests, none twice.
    expect((await runPriceAlertSweep(t(), { now: DAY, batch: 2, maxBatches: 5 })).checked).toBe(5);
    expect(await visited()).toBe(5);
    await same();
    for (const total of [2, 4, 5]) {
      await runPriceAlertSweep(t(), { now: DAY, batch: 2, maxBatches: 1 });
      expect(await visited()).toBe(total);
    }
  });

  it('refreshes the visit time of the requests it looked at even when a later one fails', async () => {
    await clearSends();
    for (let i = 0; i < 2; i += 1) await ask(await person({ email: true }), 'price_drop');
    await db.execute(
      sql`update price_alert_subscriptions set updated_at = '2026-01-01T00:00:00Z'::timestamptz`,
    );
    let n = 0;
    await expect(
      runPriceAlertSweep(t(), {
        now: DAY,
        batch: 50,
        clock: () => {
          n += 1;
          if (n > 2) throw new Error('boom');
          return n;
        },
      }),
    ).rejects.toThrow('boom');
    const [row] = (
      await db.execute(
        sql`select count(*)::int as n from price_alert_subscriptions where updated_at > '2026-06-01T00:00:00Z'::timestamptz`,
      )
    ).rows as { n: number }[];
    expect(row?.n).toBeGreaterThan(0);
  });

  it('stops after its time budget and says so', async () => {
    await clearSends();
    for (let i = 0; i < 3; i += 1) await ask(await person({ email: true }), 'price_drop');
    let tick = 0;
    const r = await runPriceAlertSweep(t(), {
      now: DAY,
      batch: 50,
      budgetMs: 10,
      clock: () => {
        tick += 6;
        return tick;
      },
    });
    expect(r.stoppedEarly).toBe(true);
    expect(r.checked).toBeLessThan(3);
  });

  it('never claims a drop the same-day record contradicts (the live price dipped, the record did not)', async () => {
    await clearSends();
    const u = await person();
    await ask(u, 'price_drop');
    await record(istDateString(DAY), basePrice);
    await setPrice(Math.floor((basePrice * 80) / 100));
    expect((await sweep()).sent).toBe(0);
    expect(await noticesOf(u, 'alert.price_drop')).toHaveLength(0);
    await setPrice(basePrice);
  });

  it('waits through quiet hours and goes at the next daytime pass', async () => {
    await clearSends();
    const u = await person();
    await ask(u, 'price_drop');
    const low = Math.floor((basePrice * 80) / 100);
    await record(istDateString(DAY), low);
    await setPrice(low);
    const night = await sweep(NIGHT);
    expect(night.skipped).toBe('quiet');
    expect(await noticesOf(u, 'alert.price_drop')).toHaveLength(0);
    expect((await sweep(DAY)).sent).toBe(1);
    expect(await noticesOf(u, 'alert.price_drop')).toHaveLength(1);
    await setPrice(basePrice);
  });

  it('holds an alert back when the weekly budget is used up and sends it when there is room', async () => {
    await clearSends();
    const u = await person();
    await ask(u, 'price_drop');
    const low = Math.floor((basePrice * 80) / 100);
    await record(istDateString(DAY), low);
    await setPrice(low);
    for (let i = 0; i < 3; i += 1)
      await db.insert(s.engagementSends).values({
        dedupeKey: `test:${u}:${String(i)}`,
        userId: u,
        kind: 'cart_reminder',
        refId: u,
        step: 1,
        channels: ['in_app'],
        sentAt: new Date(DAY.getTime() - 86_400_000),
      });
    const held = await sweep();
    expect(held.capped).toBeGreaterThan(0);
    expect(await noticesOf(u, 'alert.price_drop')).toHaveLength(0);
    // A skipped step (no channel) never counts: only messages that reached someone do.
    await db.execute(
      sql`update engagement_sends set sent_at = ${new Date(DAY.getTime() - 8 * 86_400_000).toISOString()}::timestamptz where user_id = ${u}::uuid`,
    );
    expect((await sweep()).sent).toBeGreaterThanOrEqual(1);
    await setPrice(basePrice);
  });

  it('stops for a person who withdrew the consent, and cancels their open alerts', async () => {
    await clearSends();
    const u = await person();
    const a = await ask(u, 'price_drop');
    expect(await stopAllAlerts(t(), u)).toEqual({ cancelled: 1 });
    const consents = await db.select().from(s.consents).where(eq(s.consents.userId, u));
    expect(consents.map((c) => c.granted)).toEqual([true, false]);
    const low = Math.floor((basePrice * 80) / 100);
    await record(istDateString(DAY), low);
    await setPrice(low);
    await sweep();
    expect(await noticesOf(u, 'alert.price_drop')).toHaveLength(0);
    const [row] = await db
      .select()
      .from(s.priceAlertSubscriptions)
      .where(eq(s.priceAlertSubscriptions.id, a.id));
    expect(row!.status).toBe('cancelled');
    await setPrice(basePrice);
  });
});

describe('the alert purpose is the only consent that counts', () => {
  it('a request with no price_alerts consent on record sends nothing, even with the marketing consent', async () => {
    await clearSends();
    const u = await person({ email: true });
    await setNoticePreferences(t(), u, { promotions: true }, 'v1', 'account_notifications');
    // An open request with no consent row at all (consents are append-only, so it is inserted this way).
    const [a] = await db
      .insert(s.priceAlertSubscriptions)
      .values({
        userId: u,
        variantId,
        cityId,
        kind: 'price_drop',
        basePricePaise: basePrice,
        noticeVersion: 'x',
        expiresAt: new Date(DAY.getTime() + 86_400_000),
      })
      .returning();
    const low = Math.floor((basePrice * 80) / 100);
    await record(istDateString(DAY), low);
    await setPrice(low);
    await sweep();
    expect(await noticesOf(u, 'alert.price_drop')).toHaveLength(0);
    const [row] = await db
      .select()
      .from(s.priceAlertSubscriptions)
      .where(eq(s.priceAlertSubscriptions.id, a!.id));
    expect(row!.status).toBe('cancelled');
    await setPrice(basePrice);
  });

  it('the marketing agreement is not needed: only the alert purpose, given by asking', async () => {
    await clearSends();
    const u = await person({ email: true });
    await ask(u, 'price_drop');
    const low = Math.floor((basePrice * 80) / 100);
    await record(istDateString(DAY), low);
    await setPrice(low);
    await sweep();
    expect(await noticesOf(u, 'alert.price_drop')).toHaveLength(1);
    await setPrice(basePrice);
  });
});

describe('back in stock sender', () => {
  it('fires once when the pack can be ordered again, not before', async () => {
    await clearSends();
    await setActive(false);
    const u = await person({ language: 'hi' });
    const a = await ask(u, 'back_in_stock');
    expect(a.basePricePaise).toBeNull();
    expect((await sweep()).sent).toBe(0);
    await setActive(true);
    expect((await sweep()).sent).toBe(1);
    const [n1] = await noticesOf(u, 'alert.back_in_stock');
    expect(n1!.body).toMatch(/[ऀ-ॿ]/);
    expect(n1!.link).toContain('/hi/shop/');
    expect(n1!.link).toContain('utm_campaign=stock_alert');
    expect((await sweep()).sent).toBe(0);
  });
});

describe('housekeeping and own data', () => {
  it('ends a request after its expiry date, even at night', async () => {
    const u = await person();
    const a = await ask(u, 'price_drop');
    await db.execute(
      sql`update price_alert_subscriptions set expires_at = ${new Date(DAY.getTime() - 1000).toISOString()}::timestamptz where id = ${a.id}::uuid`,
    );
    const r = await sweep(NIGHT);
    expect(r.expired).toBe(1);
    const list = await listMyAlerts(t(), u, 'en', DAY);
    expect(list.alerts).toHaveLength(0);
  });

  it('cancels only your own open alert; another person gets a 404', async () => {
    const u = await person();
    const other = await person();
    const a = await ask(u, 'price_drop');
    await expect(cancelAlert(t(), other, a.id)).rejects.toMatchObject({ status: 404 });
    await cancelAlert(t(), u, a.id);
    await expect(cancelAlert(t(), u, a.id)).rejects.toMatchObject({ status: 404 });
    expect((await listMyAlerts(t(), other, 'en', DAY)).alerts).toHaveLength(0);
  });

  it('sets the expiry from the admin days (default 90)', async () => {
    const u = await person();
    const a = await ask(u, 'price_drop', DAY);
    expect(Date.parse(a.expiresAt) - DAY.getTime()).toBe(90 * 86_400_000);
  });
});
