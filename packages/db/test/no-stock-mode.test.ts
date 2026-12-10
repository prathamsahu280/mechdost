/**
 * Stock tracking is an admin switch, off by default (founder 2026-12-09: "the stocks per shop is a no go for now so we
 * will only ask for the products they sell"). Off: an active listing is buyable whatever `on_hand` says, nothing is
 * reserved or decremented at checkout, routing or accept. On: today's behaviour. An order placed under one mode
 * finishes correctly under the other.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { CART_MAX_QTY } from '@mechdost/shared/cart-api';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import {
  acceptShopOffer,
  addCartLine,
  placeCodOrder,
  quoteCheckout,
  routeOrder,
  saveShopOffer,
  stockTracked,
  UNTRACKED_ON_HAND,
  type Tx,
} from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;
const OIL = 'CAS-ACT4T-0900';

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let customer = '';
let staff = '';
let shopUser = '';
let sharma = '';
let keyN = 0;

const setTracking = async (on: boolean | null) => {
  await db.delete(s.settings).where(eq(s.settings.key, 'inventory.track_stock'));
  if (on !== null) await db.insert(s.settings).values({ key: 'inventory.track_stock', value: on });
};
const setOilStock = (onHand: number) =>
  db.execute(sql`update shop_inventory set on_hand = ${onHand}, reserved = 0, active = true, admin_blocked = false
    where variant_id = (select id from product_variants where sku = ${OIL})`);
const stock = async () =>
  (
    await db
      .select({ onHand: s.shopInventory.onHand, reserved: s.shopInventory.reserved })
      .from(s.shopInventory)
      .innerJoin(s.productVariants, eq(s.productVariants.id, s.shopInventory.variantId))
      .where(sql`${s.productVariants.sku} = ${OIL} and ${s.shopInventory.shopId} = ${sharma}`)
  )[0]!;
const holds = async (code: string) =>
  (
    await db.execute(
      sql`select r.status from reservations r join orders o on o.id = r.order_id where o.code = ${code}`,
    )
  ).rows as { status: string }[];

async function place(qty = 2) {
  const lines = [{ sku: OIL, qty }];
  const q = await quoteCheckout(t(), { pincode: '492004', lines, locale: 'en' });
  keyN += 1;
  const placed = await placeCodOrder(t(), {
    userId: customer,
    idempotencyKey: `no-stock-key-${String(keyN).padStart(6, '0')}`,
    address: {
      contactName: 'Ravi Sahu',
      contactPhone: '+919876543210',
      line1: 'House 12, Pandri',
      line2: null,
      landmark: null,
      pincode: '492004',
    },
    lines,
    expectedTotalPaise: q.totalPaise,
    note: null,
    locale: 'en',
  });
  return placed.orders[0]!.code;
}
async function route(code: string) {
  const [o] = await db.select().from(s.orders).where(eq(s.orders.code, code));
  return routeOrder(t(), {
    scope: { all: true },
    code,
    shopId: sharma,
    expectedVersion: o!.version,
    staffUserId: staff,
  });
}
const accept = (assignmentId: string) =>
  acceptShopOffer(t(), { shopIds: [sharma], assignmentId, staffUserId: shopUser });

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  customer = (await db.insert(s.users).values({ firebaseUid: 'fb-nostock-customer' }).returning())[0]!.id;
  staff = (await db.insert(s.users).values({ firebaseUid: 'fb-nostock-staff' }).returning())[0]!.id;
  shopUser = (await db.insert(s.users).values({ firebaseUid: 'fb-nostock-shop' }).returning())[0]!.id;
  await db.execute(sql`insert into admin_prices (variant_id, city_id, selling_paise, updated_by)
    select v.id, c.id, v.mrp_paise, ${staff} from product_variants v cross join cities c where c.code = 'RPR'`);
  sharma = (await db.select().from(s.shops).where(eq(s.shops.name, 'Sharma Auto Parts')))[0]!.id;
  // These tests are about real shop listings, so a pack nobody lists must not fall back to sell-on-order.
  await db.insert(s.settings).values({ key: 'catalogue.sell_on_order_enabled', value: false });
});
afterAll(async () => {
  await client.close();
});

describe('the switch', () => {
  it('is off when no row exists (the product default) and follows the global row', async () => {
    await setTracking(null);
    expect(await stockTracked(t())).toBe(false);
    await setTracking(true);
    expect(await stockTracked(t())).toBe(true);
    await setTracking(false);
    expect(await stockTracked(t())).toBe(false);
  });
});

describe('tracking OFF: nothing runs out, nothing is held', () => {
  beforeAll(async () => {
    await setTracking(false);
    await setOilStock(0);
  });

  it('a listing with on_hand 0 is buyable, the cart allows the maximum and the quote is ok', async () => {
    const cart = await addCartLine(t(), customer, OIL, CART_MAX_QTY);
    expect(cart.lines.find((l) => l.sku === OIL)).toMatchObject({
      qty: CART_MAX_QTY,
      status: 'ok',
      available: CART_MAX_QTY,
    });
    expect(cart.capped).toEqual([]);
    const q = await quoteCheckout(t(), { pincode: '492004', lines: [{ sku: OIL, qty: 50 }], locale: 'en' });
    expect(q.ok).toBe(true);
  });

  it('checkout reserves nothing, routing offers the shop, accept decrements nothing', async () => {
    const code = await place(3);
    expect(await stock()).toEqual({ onHand: 0, reserved: 0 });
    expect(await holds(code)).toEqual([]);
    const { assignmentId } = await route(code);
    await accept(assignmentId);
    expect(await stock()).toEqual({ onHand: 0, reserved: 0 });
    expect(await holds(code)).toEqual([]);
    const [o] = await db.select().from(s.orders).where(eq(s.orders.code, code));
    expect(o!.status).toBe('confirmed');
  });

  it('a paused listing (active = false) is still not sold', async () => {
    await db.execute(sql`update shop_inventory set active = false
      where variant_id = (select id from product_variants where sku = ${OIL})`);
    const q = await quoteCheckout(t(), { pincode: '492004', lines: [{ sku: OIL, qty: 1 }], locale: 'en' });
    expect(q.ok).toBe(false);
    await setOilStock(0);
  });
});

describe('tracking ON: today behaviour', () => {
  it('a listing with on_hand 0 is not buyable and an oversized quote is refused', async () => {
    await setTracking(true);
    await setOilStock(0);
    const q = await quoteCheckout(t(), { pincode: '492004', lines: [{ sku: OIL, qty: 1 }], locale: 'en' });
    expect(q.ok).toBe(false);
  });

  it('checkout reserves and accept commits (decrement) exactly once', async () => {
    await setOilStock(10);
    const code = await place(2);
    expect(await stock()).toEqual({ onHand: 10, reserved: 2 });
    const { assignmentId } = await route(code);
    await accept(assignmentId);
    expect(await stock()).toEqual({ onHand: 8, reserved: 0 });
    expect((await holds(code)).map((h) => h.status)).toEqual(['committed']);
  });
});

describe('mixed state: an order finishes under the other mode', () => {
  it('placed with tracking ON, accepted with it OFF: the hold still commits (units leave the shelf)', async () => {
    await setTracking(true);
    await setOilStock(10);
    const code = await place(2);
    const { assignmentId } = await route(code);
    await setTracking(false);
    await accept(assignmentId);
    expect(await stock()).toEqual({ onHand: 8, reserved: 0 });
    expect((await holds(code)).map((h) => h.status)).toEqual(['committed']);
  });

  it('placed with tracking OFF, accepted with it ON: accept takes the stock then', async () => {
    await setTracking(false);
    await setOilStock(10);
    const code = await place(2);
    expect(await holds(code)).toEqual([]);
    const { assignmentId } = await route(code);
    await setTracking(true);
    await accept(assignmentId);
    expect(await stock()).toEqual({ onHand: 8, reserved: 0 });
  });
});

describe('listing without a count', () => {
  it('gets the never-runs-out figure while tracking is off, and a plain 0 while it is on', async () => {
    const remove = () =>
      db.execute(sql`delete from shop_inventory where shop_id = ${sharma}
        and variant_id = (select id from product_variants where sku = ${OIL})`);
    const list = () =>
      saveShopOffer(t(), {
        shopId: sharma,
        sku: OIL,
        expectedVersion: null,
        changes: { sellingPaise: 100 },
        actorUserId: staff,
        actorRole: 'staff',
        goLive: false,
      });
    await db.execute(sql`delete from reservations`);
    await setTracking(false);
    await remove();
    await list();
    expect((await stock()).onHand).toBe(UNTRACKED_ON_HAND);
    await setTracking(true);
    await remove();
    await list();
    expect((await stock()).onHand).toBe(0);
  });
});
