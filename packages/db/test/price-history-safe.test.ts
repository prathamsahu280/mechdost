/**
 * Recording price history must never fail a save (founder 2026-12-16, review F2/F3): a shop's price or stock save, an
 * admin price and a price approval succeed even when the recorder throws; a failed recording is retried once after the
 * commit; the previous `lock_timeout` is restored; the writers lock history rows in one sorted order and record once
 * per bulk change. PGlite has one connection, so real lock contention cannot be tested here: the ORDER of the writes
 * (and the number of statements) is asserted instead.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import { istDateString } from '@mechdost/shared/time';
import { addDays } from '@mechdost/shared/price-history';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import {
  bulkListShopOffers,
  decidePriceRequest,
  recordDailyPrices,
  recordPricesFor,
  saveShopOffer,
  setAdminPrice,
  submitPriceRequest,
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
const today = istDateString(new Date());
let staff = '';
let shopId = '';
const PACKS = ['PS-A', 'PS-B', 'PS-C', 'PS-D'];

const variantId = async (sku: string) =>
  (await db.select().from(s.productVariants).where(eq(s.productVariants.sku, sku)))[0]!.id;
const todayLow = async (sku: string) =>
  (
    await db
      .select()
      .from(s.variantPriceDaily)
      .where(and(eq(s.variantPriceDaily.variantId, await variantId(sku)), eq(s.variantPriceDaily.day, today)))
  )[0]?.minPricePaise;
const offer = async (sku: string) =>
  (
    await db
      .select()
      .from(s.shopInventory)
      .where(eq(s.shopInventory.variantId, await variantId(sku)))
  )[0]!;
const boom = (on: boolean) =>
  client.exec(
    on
      ? `create or replace function ps_boom() returns trigger language plpgsql as $$ begin raise exception 'boom'; end $$;
         drop trigger if exists ps_boom on variant_price_daily;
         create trigger ps_boom before insert or update on variant_price_daily for each row execute function ps_boom();`
      : `drop trigger if exists ps_boom on variant_price_daily;`,
  );

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  staff = (await db.insert(s.users).values({ firebaseUid: 'fb-ps-staff' }).returning())[0]!.id;
  shopId = (await db.select().from(s.shops).limit(1))[0]!.id;
  await db.execute(sql`insert into products (slug, name, brand_id, category_id, hsn, gst_rate_bp, status)
    select 'ps-pack', 'PS pack', brand_id, category_id, hsn, gst_rate_bp, 'live'
    from products where slug = 'castrol-activ-4t-20w40-900ml'`);
  for (const sku of PACKS)
    await db.execute(sql`insert into product_variants (product_id, sku, mrp_paise)
      select id, ${sku}, 100000 from products where slug = 'ps-pack'`);
  for (const sku of ['PS-A', 'PS-B', 'PS-C'])
    await db.execute(sql`insert into shop_inventory (shop_id, variant_id, selling_paise, on_hand, active)
      select ${shopId}::uuid, id, 80000, 5, true from product_variants where sku = ${sku}`);
  await recordDailyPrices(t(), today);
});
afterEach(async () => {
  await boom(false);
  vi.restoreAllMocks();
});
afterAll(async () => {
  await client.close();
});

describe('a recording failure never fails a save', () => {
  it('admin city price, shop offer create and update, price approval all succeed with the recorder throwing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await boom(true);
    await setAdminPrice(t(), {
      sku: 'PS-D',
      cityCode: 'RPR',
      pincode: null,
      pricePaise: 90000,
      expectedVersion: null,
      staffUserId: staff,
    });
    expect(
      (
        await db
          .select()
          .from(s.adminPrices)
          .where(eq(s.adminPrices.variantId, await variantId('PS-D')))
      )[0]?.sellingPaise,
    ).toBe(90000);

    const a = await offer('PS-A');
    await saveShopOffer(t(), {
      shopId,
      sku: 'PS-A',
      expectedVersion: a.version,
      changes: { sellingPaise: 70000 },
      actorUserId: staff,
      actorRole: 'staff',
    });
    expect((await offer('PS-A')).sellingPaise).toBe(70000);

    await db.execute(sql`delete from shop_inventory where variant_id = ${await variantId('PS-C')}::uuid`);
    await saveShopOffer(t(), {
      shopId,
      sku: 'PS-C',
      expectedVersion: null,
      changes: { sellingPaise: 75000, onHand: 4 },
      actorUserId: staff,
      actorRole: 'staff',
    });
    expect((await offer('PS-C')).sellingPaise).toBe(75000);

    const req = await submitPriceRequest(t(), {
      shopId,
      userId: staff,
      sku: 'PS-B',
      pricePaise: 71000,
      onHand: 5,
    });
    const [row] = await db.select().from(s.shopPriceRequests).where(eq(s.shopPriceRequests.id, req.id));
    await decidePriceRequest(t(), {
      id: req.id,
      expectedVersion: row!.version,
      staffUserId: staff,
      decision: 'approved',
    });
    expect((await offer('PS-B')).sellingPaise).toBe(71000);

    const lines = warn.mock.calls.map((c) => String(c[0]));
    expect(lines.filter((l) => l.includes('price_history_record_failed')).length).toBeGreaterThanOrEqual(4);
    expect(lines.some((l) => l.includes('"stage":"after_commit"'))).toBe(true);
  });

  it("inside a caller's transaction the retry cannot undo the save either (recorder fails twice)", async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await boom(true);
    await db.transaction(async (tx) => {
      await setAdminPrice(tx as unknown as Tx, {
        sku: 'PS-D',
        cityCode: 'RPR',
        pincode: null,
        pricePaise: 91000,
        expectedVersion: 1,
        staffUserId: staff,
      });
    });
    expect(
      (
        await db
          .select()
          .from(s.adminPrices)
          .where(eq(s.adminPrices.variantId, await variantId('PS-D')))
      )[0]?.sellingPaise,
    ).toBe(91000);
  });

  it('a failed recording is retried once after the commit with the price that was saved', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await client.exec(`
      drop sequence if exists ps_seq; create sequence ps_seq;
      create or replace function ps_boom() returns trigger language plpgsql as $$ begin
        if nextval('ps_seq') = 1 then raise exception 'first time only'; end if; return new; end $$;
      drop trigger if exists ps_boom on variant_price_daily;
      create trigger ps_boom before insert or update on variant_price_daily for each row execute function ps_boom();`);
    const a = await offer('PS-A');
    await saveShopOffer(t(), {
      shopId,
      sku: 'PS-A',
      expectedVersion: a.version,
      changes: { sellingPaise: 60000 },
      actorUserId: staff,
      actorRole: 'staff',
    });
    expect(await todayLow('PS-A')).toBe(60000);
  });

  it('the previous lock_timeout is restored after the recording', async () => {
    const psA = await variantId('PS-A'); // outside: PGlite has one connection, a read on `db` inside the transaction would wait for it
    const seen = await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('lock_timeout', '7s', true)`);
      const a = (await tx.select().from(s.shopInventory).where(eq(s.shopInventory.variantId, psA)))[0]!;
      await saveShopOffer(tx, {
        shopId,
        sku: 'PS-A',
        expectedVersion: a.version,
        changes: { sellingPaise: 59000 },
        actorUserId: staff,
        actorRole: 'staff',
      });
      const r = await tx.execute(sql`select current_setting('lock_timeout') as v`);
      return (r.rows as { v: string }[])[0]?.v;
    });
    expect(seen).toBe('7s');
  });
});

describe('writers lock history rows in one sorted order and record once per bulk change (F3)', () => {
  const stmts = async () =>
    ((await db.execute(sql`select count(distinct stmt)::int as n from ps_log`)).rows as { n: number }[])[0]!
      .n;
  const logged = async () =>
    (
      (await db.execute(sql`select variant::text as v, city::text as c from ps_log order by id`)).rows as {
        v: string;
        c: string;
      }[]
    ).map((r) => `${r.v}|${r.c}`);
  beforeAll(async () => {
    await client.exec(`
      create table ps_log (id serial primary key, stmt timestamptz not null default statement_timestamp(), variant uuid, city uuid);
      create or replace function ps_logit() returns trigger language plpgsql as $$ begin
        insert into ps_log (variant, city) values (new.variant_id, new.city_id); return new; end $$;
      create trigger ps_logit after insert or update on variant_price_daily for each row execute function ps_logit();`);
  });

  it('the hourly insert writes in variant, city order', async () => {
    await db.execute(sql`truncate ps_log`);
    await recordDailyPrices(t(), addDays(today, 30));
    const rows = await logged();
    expect(rows.length).toBeGreaterThan(3);
    expect(rows).toEqual([...rows].sort());
  });

  it('recordPricesFor sorts its packs whatever order it is given', async () => {
    await db.execute(sql`truncate ps_log`);
    const ids = [await variantId('PS-C'), await variantId('PS-A'), await variantId('PS-B')];
    await db.execute(sql`delete from variant_price_daily where day = ${addDays(today, 31)}::date`);
    await recordDailyPrices(t(), addDays(today, 31), ids);
    const rows = await logged();
    expect(rows).toEqual([...rows].sort());
    expect(rows.length).toBe(3);
  });

  it('two bulk lists in opposite row order each record once, in the same sorted order', async () => {
    const rowsOf = (skus: string[], price: number) =>
      skus.map((sku, i) => ({ sheet: 'x', row: i + 1, sku, pricePaise: price }));
    for (const order of [
      ['PS-A', 'PS-B', 'PS-C'],
      ['PS-C', 'PS-B', 'PS-A'],
    ]) {
      await db.execute(sql`truncate ps_log`);
      const price = order[0] === 'PS-A' ? 50000 : 40000;
      await bulkListShopOffers(t(), { shopId, rows: rowsOf(order, price), onHand: 5, staffUserId: staff });
      expect(await stmts()).toBe(1);
      const rows = await logged();
      expect(rows).toEqual([...rows].sort());
      expect(rows.length).toBe(3);
    }
  });

  it('a change that touches neither price, stock nor on/off records nothing', async () => {
    await db.execute(sql`truncate ps_log`);
    const a = await offer('PS-A');
    await saveShopOffer(t(), {
      shopId,
      sku: 'PS-A',
      expectedVersion: a.version,
      changes: { leadDays: 3 },
      actorUserId: staff,
      actorRole: 'staff',
    });
    expect(await stmts()).toBe(0);
    await recordPricesFor(t(), []);
    expect(await stmts()).toBe(0);
  });
});
