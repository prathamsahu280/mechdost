/**
 * Live bug 2026-12-09: a customer's cart held 13 of a pack when one shop had 2. The header badge counted 13 and the cart
 * page showed "empty" (the quote left the line out). Rules now: adding or setting a quantity stops at what one shop can
 * deliver (code QTY_CAPPED, with `available`), the cart read returns every line with a status (ok | qty_reduced |
 * unavailable), and checkout still refuses a quantity above stock.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import { CART_MAX_QTY } from '@mechdost/shared/cart-api';
import { addCartLine, getCart, placeCodOrder, quoteCheckout, setCartLine, type Tx } from '../src/repo';
import * as s from '../src/schema';
import { rowsOf } from '../src/repo/sql-rows';
import { createTestDb, type TestDb } from '../src/testing';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;

let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
let n = 0;
let sku = '';
let ghost = '';

const user = async () => {
  n += 1;
  const [u] = await db
    .insert(s.users)
    .values({ firebaseUid: `fb-cap-${String(n)}`, phone: `+9198555000${String(n).padStart(2, '0')}` })
    .returning();
  return u!.id;
};

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  const rows = rowsOf<{ sku: string }>(
    await db.execute(sql`
      select v.sku from product_variants v join shop_inventory si on si.variant_id = v.id
      where v.status = 'active' and si.active order by v.sku limit 1`),
  );
  sku = rows[0]!.sku;
  // Exactly two units anywhere for this pack.
  await db.execute(sql`
    update shop_inventory set on_hand = 2, reserved = 0, active = true, admin_blocked = false
    where variant_id = (select id from product_variants where sku = ${sku})`);
  // A sellable pack nobody stocks.
  const [src] = await db.select().from(s.products).limit(1);
  const [p] = await db
    .insert(s.products)
    .values({
      slug: 'cap-ghost',
      name: 'Cap ghost',
      brandId: src!.brandId,
      categoryId: src!.categoryId,
      hsn: src!.hsn,
      gstRateBp: src!.gstRateBp,
      status: 'live',
    })
    .returning();
  ghost = 'CAP-GHOST-1';
  await db.insert(s.productVariants).values({ productId: p!.id, sku: ghost, mrpPaise: 10_000 });
});
afterAll(async () => {
  await client.close();
});

describe('a sell-on-order pack is available in the cart (founder 2026-12-09)', () => {
  const SOO = 'CAP-SOO-1';
  const setSwitch = async (on: boolean | null) => {
    await db.delete(s.settings).where(eq(s.settings.key, 'catalogue.sell_on_order_enabled'));
    if (on !== null)
      await db.insert(s.settings).values({ key: 'catalogue.sell_on_order_enabled', value: on });
  };
  beforeAll(async () => {
    const [src] = await db.select().from(s.products).limit(1);
    const [p] = await db
      .insert(s.products)
      .values({
        slug: 'cap-soo',
        name: 'Cap sell on order',
        brandId: src!.brandId,
        categoryId: src!.categoryId,
        hsn: src!.hsn,
        gstRateBp: src!.gstRateBp,
        status: 'live',
      })
      .returning();
    const [v] = await db
      .insert(s.productVariants)
      .values({ productId: p!.id, sku: SOO, mrpPaise: 10_000 })
      .returning();
    const [staff] = await db.insert(s.users).values({ firebaseUid: 'fb-cap-soo-staff' }).returning();
    const [city] = await db.select().from(s.cities).where(eq(s.cities.code, 'RPR'));
    await db.insert(s.adminPrices).values({
      variantId: v!.id,
      cityId: city!.id,
      sellingPaise: 9_000,
      updatedBy: staff!.id,
    });
  });

  it('with the switch on it is ok and may be added up to the cart maximum (no QTY_CAPPED)', async () => {
    await setSwitch(true);
    const u = await user();
    const cart = await addCartLine(t(), u, SOO, 5);
    expect(cart.lines[0]).toMatchObject({ sku: SOO, qty: 5, status: 'ok', available: CART_MAX_QTY });
    expect(cart.capped).toEqual([]);
  });

  it('with the switch off it is unavailable again', async () => {
    await setSwitch(false);
    const u = await user();
    const cart = await addCartLine(t(), u, SOO, 1);
    expect(cart.lines[0]).toMatchObject({ sku: SOO, status: 'unavailable', available: 0 });
    await setSwitch(null);
  });

  it('a price above the MRP does not make it sellable on order', async () => {
    const setPrice = (paise: number) =>
      db.execute(
        sql`update admin_prices set selling_paise = ${paise} where variant_id = (select id from product_variants where sku = ${SOO})`,
      );
    await setPrice(10_001);
    const u = await user();
    const cart = await addCartLine(t(), u, SOO, 1);
    expect(cart.lines[0]).toMatchObject({ status: 'unavailable', available: 0 });
    await setPrice(9_000);
  });
});

describe('cart quantity stops at stock', () => {
  it('adding 13 when 2 exist keeps 2 and says QTY_CAPPED with available 2', async () => {
    const u = await user();
    const cart = await addCartLine(t(), u, sku, 13);
    expect(cart.lines.find((l) => l.sku === sku)?.qty).toBe(2);
    expect(cart.capped).toEqual([{ sku, code: 'QTY_CAPPED', available: 2 }]);
  });

  it('adding more to a line already at stock changes nothing and still says so', async () => {
    const u = await user();
    await addCartLine(t(), u, sku, 2);
    const cart = await addCartLine(t(), u, sku, 1);
    expect(cart.lines.find((l) => l.sku === sku)?.qty).toBe(2);
    expect(cart.capped[0]).toMatchObject({ sku, available: 2 });
  });

  it('setting a quantity above stock is capped the same way', async () => {
    const u = await user();
    const cart = await setCartLine(t(), u, sku, 7);
    expect(cart.lines[0]?.qty).toBe(2);
    expect(cart.capped).toHaveLength(1);
  });

  it('within stock there is no cap notice and the line is ok', async () => {
    const u = await user();
    const cart = await addCartLine(t(), u, sku, 2);
    expect(cart.capped).toEqual([]);
    expect(cart.lines[0]).toMatchObject({ status: 'ok', available: 2 });
  });

  it('GET returns a line already above stock (older data) as qty_reduced, never drops it', async () => {
    const u = await user();
    await addCartLine(t(), u, sku, 1);
    await db.execute(
      sql`update cart_items set qty = 13 where cart_id in (select id from carts where user_id = ${u})`,
    );
    const cart = await getCart(t(), u);
    expect(cart.lines).toHaveLength(1);
    expect(cart.lines[0]).toMatchObject({ sku, qty: 13, status: 'qty_reduced', available: 2 });
  });

  it('a pack nobody stocks stays in the cart as unavailable', async () => {
    const u = await user();
    const cart = await addCartLine(t(), u, ghost, 1);
    expect(cart.lines[0]).toMatchObject({ sku: ghost, qty: 1, status: 'unavailable', available: 0 });
    expect(cart.capped).toEqual([]);
  });

  it('checkout still refuses 13 when 2 exist (quote issue and order refused)', async () => {
    const u = await user();
    const lines = [{ sku, qty: 13 }];
    const q = await quoteCheckout(t(), { pincode: '492004', lines, locale: 'en' });
    expect(q.ok).toBe(false);
    expect(q.lines[0]).toMatchObject({ issue: 'insufficient_stock', available: 2 });
    await expect(
      placeCodOrder(t(), {
        userId: u,
        idempotencyKey: `cap-order-key-${u.slice(0, 18)}`,
        address: {
          contactName: 'Ravi',
          contactPhone: '+919876543210',
          line1: 'House 12, Pandri',
          line2: null,
          landmark: null,
          pincode: '492004',
        },
        lines,
        expectedTotalPaise: 1,
        note: null,
        locale: 'en',
      }),
    ).rejects.toMatchObject({ code: 'CHECKOUT_UNAVAILABLE' });
  });
});
