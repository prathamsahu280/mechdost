/**
 * Price history read (founder 2026-12-15): one pack, one city, at most 90 recorded days plus today's live price; only
 * day and price; 404 for a pack that is not live; the admin switch off or no records answer no days.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { istDateString } from '@mechdost/shared/time';
import { addDays } from '@mechdost/shared/price-history';
import { seedRaipurDemo, type DemoFixture } from '../src/demo-seed';
import { getPackPriceHistory, saveOperationalSetting, type Tx } from '../src/repo';
import * as s from '../src/schema';
import { createTestDb, type TestDb } from '../src/testing';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;
let db: TestDb;
let client: Awaited<ReturnType<typeof createTestDb>>['client'];
const t = () => db as unknown as Tx;
const SLUG = 'castrol-activ-4t-20w40-900ml';
const SKU = 'CAS-ACT4T-0900';
const today = istDateString(new Date());
let variantId = '';
let cityId = '';

async function record(ago: number, price: number) {
  await db.insert(s.variantPriceDaily).values({
    day: addDays(today, -ago),
    variantId,
    cityId,
    mrpPaise: 100000,
    minPricePaise: price,
    offers: 1,
  });
}
const read = (over: Partial<{ slug: string; sku: string; cityCode: string }> = {}) =>
  getPackPriceHistory(t(), { slug: SLUG, sku: SKU, cityCode: 'RPR', ...over });

beforeAll(async () => {
  ({ db, client } = await createTestDb());
  await seedRaipurDemo(t(), fixture);
  const [v] = await db.select().from(s.productVariants).where(eq(s.productVariants.sku, SKU));
  variantId = v!.id;
  cityId = (await db.select().from(s.cities).where(eq(s.cities.code, 'RPR')))[0]!.id;
});
afterAll(async () => {
  await client.close();
});

describe('getPackPriceHistory', () => {
  it('no records: no days (no link on the page)', async () => {
    expect(await read()).toEqual({ today, todayLowPaise: null, days: [] });
  });

  it('returns the recorded days oldest first, then today with the live price; day and price only', async () => {
    for (let ago = 120; ago >= 1; ago--) await record(ago, ago > 10 ? 60000 : 55000);
    const h = await read();
    expect(h.today).toBe(today);
    expect(h.days).toHaveLength(91);
    expect(h.days[0]).toEqual({ day: addDays(today, -90), pricePaise: 60000 });
    const last = h.days.at(-1)!;
    expect(last.day).toBe(today);
    expect(last.pricePaise).toBeGreaterThan(0);
    for (const d of h.days) expect(Object.keys(d).sort()).toEqual(['day', 'pricePaise']);
  });

  it("returns today's own recorded low (null when none), separate from the live price", async () => {
    expect((await read()).todayLowPaise).toBeNull();
    await record(0, 30000);
    const h = await read();
    expect(h.todayLowPaise).toBe(30000);
    expect(h.days.at(-1)?.day).toBe(today); // the chart's last point stays the live price
    expect(h.days.at(-1)?.pricePaise).not.toBe(30000);
    expect(h.days.filter((d) => d.day === today)).toHaveLength(1);
  });

  it('today is the current live price, not the morning record', async () => {
    const before = (await read()).days.at(-1)!.pricePaise;
    await db.execute(
      sql`update shop_inventory set selling_paise = selling_paise + 700 where variant_id = ${variantId}`,
    );
    const after = (await read()).days.at(-1)!.pricePaise;
    expect(after).toBe(before + 700);
  });

  it('is 404 for an unknown product, a size of another product, and an unknown city', async () => {
    await expect(read({ slug: 'no-such-product' })).rejects.toMatchObject({ status: 404 });
    await expect(read({ sku: 'NOPE' })).rejects.toMatchObject({ status: 404 });
    await expect(read({ cityCode: 'ZZZ' })).rejects.toMatchObject({ status: 404 });
  });

  it('is 404 for a product that is not live', async () => {
    await db.execute(sql`update products set status = 'draft' where slug = ${SLUG}`);
    await expect(read()).rejects.toMatchObject({ status: 404 });
    await db.execute(sql`update products set status = 'live' where slug = ${SLUG}`);
  });

  it('another city has no records', async () => {
    const state = (await db.select().from(s.states))[0]!;
    await db
      .insert(s.cities)
      .values({ stateId: state.id, code: 'BPL', slug: 'bhopal', name: 'Bhopal', status: 'live' });
    expect((await read({ cityCode: 'BPL' })).days).toEqual([]);
  });

  it('saving the switch in the admin takes effect at once (the 30 s cache is dropped), with no manual reset', async () => {
    const staff = (await db.insert(s.users).values({ firebaseUid: 'fb-ph-switch' }).returning())[0]!.id;
    expect((await read()).days.length).toBeGreaterThan(0); // warms the cache with "on"
    const saved = await saveOperationalSetting(t(), {
      key: 'catalogue.price_history_enabled',
      cityId: null,
      value: false,
      expectedVersion: null,
      staffUserId: staff,
    });
    expect((await read()).days).toEqual([]);
    await saveOperationalSetting(t(), {
      key: 'catalogue.price_history_enabled',
      cityId: null,
      value: true,
      expectedVersion: saved.version,
      staffUserId: staff,
    });
    expect((await read()).days.length).toBeGreaterThan(0);
  });
});
