/**
 * Honest count of the home page over HTTP (growth item 10; spec 02 "Honest counts"): public, cached under the catalogue tag, null one
 * below the minimum (the small number never leaves the API), the city named in the page language, and the admin's off switch at once.
 */
import { beforeAll, describe, expect, it } from 'vitest';
// First: loading the app extends Zod with .openapi() before the shared schemas are created.
import { buildApp } from './helpers';
import { saveOperationalSetting } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { SocialProofDto } from '@mechdost/shared/social-proof';
import { readPolicyFor, webTagsFor, writeRuleFor, writeTagsFor } from '../src/cache/public-cache-rules';

let ctx: Awaited<ReturnType<typeof buildApp>>;
const F: Record<string, string> = {};
let n = 0;

const read = async (query = 'city=RPR&locale=en') => {
  const res = await ctx.app.request(`/v1/site/social-proof?${query}`);
  return { status: res.status, headers: res.headers, text: await res.text() };
};

async function delivered() {
  n += 1;
  const [u] = await ctx.db
    .insert(s.users)
    .values({ firebaseUid: `spa-${String(n)}`, phone: `+91974444${String(n).padStart(4, '0')}` })
    .returning();
  const code = `MD-RPR-2026-PF${String(n).padStart(4, '0')}`;
  const [g] = await ctx.db
    .insert(s.orderGroups)
    .values({
      code,
      userId: u!.id,
      cityId: F.city!,
      paymentMethod: 'cod',
      paymentStatus: 'cod_pending',
      subtotalPaise: 50_000,
      totalPaise: 50_000,
      idempotencyKey: `proof-api-${String(n).padStart(8, '0')}`,
    })
    .returning();
  await ctx.db.insert(s.orders).values({
    groupId: g!.id,
    subNo: 1,
    code: `${code}-1`,
    userId: u!.id,
    cityId: F.city!,
    status: 'delivered',
    shopId: F.shop!,
    shippingAddress: { line1: 'Sarona', pincode: '492001' },
    pincode: '492001',
    subtotalPaise: 50_000,
    totalPaise: 50_000,
    deliveredAt: new Date(),
  });
}

beforeAll(async () => {
  ctx = await buildApp();
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  const [city] = await ctx.db
    .insert(s.cities)
    .values({
      stateId: state!.id,
      code: 'RPR',
      slug: 'raipur',
      name: 'Raipur',
      nameHi: 'रायपुर',
      status: 'live',
    })
    .returning();
  F.city = city!.id;
  await ctx.db
    .insert(s.pincodes)
    .values({ pincode: '492001', stateId: state!.id, cityId: F.city, centroid: { lng: 81.63, lat: 21.25 } });
  const [shop] = await ctx.db
    .insert(s.shops)
    .values({
      name: 'Near Auto',
      phone: '+919800000000',
      addressLine: 'Raipur',
      pincode: '492001',
      cityId: F.city,
      stateId: state!.id,
      location: { lng: 81.641, lat: 21.227 },
      status: 'approved',
    })
    .returning();
  F.shop = shop!.id;
  const [staff] = await ctx.db.insert(s.users).values({ firebaseUid: 'spa-staff' }).returning();
  F.staff = staff!.id;
});

describe('GET /v1/site/social-proof', () => {
  it('says nothing at 19 orders and the count at 20, per language', async () => {
    for (let i = 0; i < 19; i += 1) await delivered();
    const below = await read();
    expect(below.status).toBe(200);
    expect(JSON.parse(below.text)).toMatchObject({ ordersThisMonth: null });
    await delivered();
    expect(SocialProofDto.parse(JSON.parse((await read()).text))).toMatchObject({
      ordersThisMonth: { count: 20, city: 'Raipur' },
    });
    expect(JSON.parse((await read('city=RPR&locale=hi')).text)).toMatchObject({
      ordersThisMonth: { count: 20, city: 'रायपुर' },
    });
    expect(JSON.parse((await read('city=BHI')).text)).toEqual({ ordersThisMonth: null });
    expect((await read('')).status).toBe(400);
  });

  it('is publicly cacheable, and a delivery, a cancelled order or a saved setting clears it', async () => {
    expect((await read()).headers.get('cache-control')).toContain('public');
    expect(readPolicyFor('/v1/site/social-proof')).toMatchObject({ tags: ['catalogue'] });
    for (const path of [
      '/v1/admin/settings/catalogue.proof_orders_enabled',
      '/v1/shop/orders/x/deliver',
      '/v1/orders',
    ])
      expect(writeTagsFor(path), path).toContain('catalogue');
  });

  it('the off switch hides it at the next read', async () => {
    await saveOperationalSetting(ctx.db, {
      key: 'catalogue.proof_orders_enabled',
      cityId: null,
      value: false,
      expectedVersion: null,
      staffUserId: F.staff!,
    });
    expect(JSON.parse((await read()).text)).toMatchObject({ ordersThisMonth: null });
  });
});

describe('the two numbers public texts quote (spec 08)', () => {
  const answer = async (query?: string): Promise<unknown> => JSON.parse((await read(query)).text);
  const save = (
    key: 'orders.acceptance_timeout_min' | 'quotes.min_units',
    value: number,
    cityId: string | null,
  ) => saveOperationalSetting(ctx.db, { key, cityId, value, expectedVersion: null, staffUserId: F.staff! });

  it('are the defaults, then the global value, then the city value; nothing else of the settings is there', async () => {
    expect(await answer()).toMatchObject({ acceptMinutes: 15, bulkMinUnits: 10 });
    await save('orders.acceptance_timeout_min', 25, null);
    await save('quotes.min_units', 40, null);
    expect(await answer()).toMatchObject({ acceptMinutes: 25, bulkMinUnits: 40 });
    await save('orders.acceptance_timeout_min', 45, F.city!);
    await save('quotes.min_units', 6, F.city!);
    expect(await answer()).toMatchObject({ acceptMinutes: 45, bulkMinUnits: 6 });
    expect(Object.keys((await answer()) as object).sort()).toEqual([
      'acceptMinutes',
      'bulkMinUnits',
      'ordersThisMonth',
    ]);
    // A city we do not know: no numbers, so the page keeps its own words.
    expect(await answer('city=BHI')).toEqual({ ordersThisMonth: null });
  });

  it('saving or clearing either setting refreshes the pages that quote them', () => {
    for (const path of [
      '/v1/admin/settings/orders.acceptance_timeout_min',
      '/v1/admin/settings/quotes.min_units/clear',
    ]) {
      const rule = writeRuleFor(path);
      expect(rule?.tags, path).toContain('catalogue');
      expect(webTagsFor(rule!), path).toContain('catalogue');
    }
  });
});
