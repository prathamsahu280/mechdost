/**
 * Price history API (founder 2026-12-15): public, cacheable, validated; day and price only (no shop, no shop count, no
 * shop cost, no ids); 404 for an unknown or not-live product, size or city; no days without records.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import * as s from '@mechdost/db/schema';
import { addDays } from '@mechdost/shared/price-history';
import { istDateString } from '@mechdost/shared/time';
import { eq } from '@mechdost/db/testing';
import { buildApp } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
let ids = { variant: '', city: '' };
const today = istDateString(new Date());

beforeAll(async () => {
  ctx = await buildApp();
  const db = ctx.db;
  const [state] = await db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  const [city] = await db
    .insert(s.cities)
    .values({ stateId: state!.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' })
    .returning();
  await db.insert(s.pincodes).values({
    pincode: '492001',
    stateId: state!.id,
    cityId: city!.id,
    centroid: { lng: 81.64, lat: 21.227 },
  });
  const [cat] = await db
    .insert(s.categories)
    .values({ slug: 'batteries', name: 'Batteries', nameHi: 'बैटरी' })
    .returning();
  const [brand] = await db.insert(s.brands).values({ slug: 'exide', name: 'Exide' }).returning();
  const [p] = await db
    .insert(s.products)
    .values({
      slug: 'exide-xltz4a',
      name: 'Exide Xplore XLTZ4A battery',
      nameHi: 'Exide Xplore XLTZ4A बैटरी',
      brandId: brand!.id,
      categoryId: cat!.id,
      hsn: '8507',
      gstRateBp: 1800,
      status: 'live',
    })
    .returning();
  const [v] = await db
    .insert(s.productVariants)
    .values({ productId: p!.id, sku: 'EXI-XLTZ4A', mrpPaise: 150000 })
    .returning();
  const [shop] = await db
    .insert(s.shops)
    .values({
      name: 'Sarona Auto Parts',
      phone: '+919800000001',
      addressLine: 'Sarona',
      pincode: '492001',
      cityId: city!.id,
      stateId: state!.id,
      location: { lng: 81.641, lat: 21.227 },
      status: 'approved',
    })
    .returning();
  await db.insert(s.shopPincodes).values({ shopId: shop!.id, pincode: '492001', shippingPaise: 0 });
  await db
    .insert(s.shopInventory)
    .values({ shopId: shop!.id, variantId: v!.id, sellingPaise: 100000, onHand: 3 });
  ids = { variant: v!.id, city: city!.id };
});

const URL_OK = '/v1/catalogue/products/exide-xltz4a/price-history?sku=EXI-XLTZ4A';

describe('price history API', () => {
  it('answers no days while nothing is recorded', async () => {
    const res = await ctx.app.request(URL_OK);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ today, todayLowPaise: null, days: [] });
  });

  it('returns day and price only, today last with the live price, cacheable', async () => {
    await ctx.db.insert(s.variantPriceDaily).values(
      [3, 2, 1].map((ago) => ({
        day: addDays(today, -ago),
        variantId: ids.variant,
        cityId: ids.city,
        mrpPaise: 150000,
        minPricePaise: 110000 - ago * 1000,
        offers: 2,
      })),
    );
    const res = await ctx.app.request(URL_OK);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('public');
    const body = (await res.json()) as {
      today: string;
      todayLowPaise: number | null;
      days: Record<string, unknown>[];
    };
    expect(body.todayLowPaise).toBeNull();
    expect(body.days).toEqual([
      { day: addDays(today, -3), pricePaise: 107000 },
      { day: addDays(today, -2), pricePaise: 108000 },
      { day: addDays(today, -1), pricePaise: 109000 },
      { day: today, pricePaise: 100000 },
    ]);
    const text = JSON.stringify(body);
    expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
    expect(text).not.toMatch(/offers|shop|mrp|Sarona/i);
  });

  it('validates the query and answers 404 for what is not live', async () => {
    for (const bad of ['', '?sku=', '?sku=EXI-XLTZ4A&city=raipur']) {
      const res = await ctx.app.request(`/v1/catalogue/products/exide-xltz4a/price-history${bad}`);
      expect(res.status, bad).toBe(400);
    }
    const base = '/v1/catalogue/products';
    expect((await ctx.app.request(`${base}/unknown-thing/price-history?sku=EXI-XLTZ4A`)).status).toBe(404);
    expect((await ctx.app.request(`${base}/exide-xltz4a/price-history?sku=NOPE`)).status).toBe(404);
    expect((await ctx.app.request(`${URL_OK}&city=XYZ`)).status).toBe(404);
    await ctx.db.update(s.products).set({ status: 'draft' }).where(eq(s.products.slug, 'exide-xltz4a'));
    expect((await ctx.app.request(URL_OK)).status).toBe(404);
    await ctx.db.update(s.products).set({ status: 'live' }).where(eq(s.products.slug, 'exide-xltz4a'));
  });

  it('is rate limited per IP like the other public catalogue reads', async () => {
    let limited = 0;
    for (let i = 0; i < 260; i++) {
      const res = await ctx.app.request(URL_OK, { headers: { 'x-forwarded-for': '203.0.113.77' } });
      if (res.status === 429) limited += 1;
    }
    expect(limited).toBeGreaterThan(0);
  });
});
