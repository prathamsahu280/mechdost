/**
 * Sell on order over HTTP (founder 2026-12-09): `POST /v1/shop/offers/{id}/accept` with a `prices` body. The owner
 * (payouts:read) names the shop's price per unit: refused above the customer's price (409) and without a body (422),
 * refused for shop staff without payouts:read (403), accepted otherwise; the price is stored and nothing else changes.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { eq, sql } from '@mechdost/db/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadKeyring } from '@mechdost/db/crypto';
import { seedRaipurDemo, type DemoFixture } from '@mechdost/db/demo-seed';
import {
  ensureUser,
  grantRole,
  placeCodOrder,
  quoteCheckout,
  routeOrder,
  setAdminPrice,
} from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { bearer, buildApp, type ErrorJson } from './helpers';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../../packages/db/seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;
const keyring = loadKeyring({
  DATA_ENCRYPTION_KEYS: `k1:${randomBytes(32).toString('base64')}`,
  DATA_ENCRYPTION_KEY_ID: 'k1',
  DATA_INDEX_KEY: randomBytes(32).toString('base64'),
});
const SKU = 'SOO-API-1';
const PRICE = 85_000;

let ctx: Awaited<ReturnType<typeof buildApp>>;
let sharma = '';
let ops = '';
let customer = '';
let n = 0;

async function person(tag: string, role: string, shopId: string | null) {
  const phone = `+9198222222${tag}`;
  const token = ctx.verifier.add(`token-sooapi-00000${tag}`, {
    firebaseUid: `soo-${tag}`,
    phone,
    email: `soo-${tag}@example.com`,
    emailVerified: true,
  });
  const user = await ensureUser(ctx.db, {
    firebaseUid: `soo-${tag}`,
    phone,
    email: `soo-${tag}@example.com`,
    emailVerified: true,
  });
  await grantRole(ctx.db, { userId: user.id, role, shopId, grantedBy: null });
  return { id: user.id, headers: { ...bearer(token), 'content-type': 'application/json' } };
}

/** A sell-on-order order routed to Sharma Auto Parts; returns its offer id. */
async function routedOffer(): Promise<string> {
  const lines = [{ sku: SKU, qty: 1 }];
  const q = await quoteCheckout(ctx.db, { pincode: '492004', lines, locale: 'en' });
  n += 1;
  const placed = await placeCodOrder(ctx.db, {
    userId: customer,
    idempotencyKey: `soo-api-key-${String(n).padStart(8, '0')}`,
    address: {
      contactName: 'Ravi',
      contactPhone: '+919822222299',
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
  const code = placed.orders[0]!.code;
  const [o] = await ctx.db.select().from(s.orders).where(eq(s.orders.code, code));
  expect(o?.sellOnOrder).toBe(true);
  const routed = await routeOrder(ctx.db, {
    scope: { all: true },
    code,
    shopId: sharma,
    expectedVersion: o!.version,
    staffUserId: ops,
  });
  return routed.assignmentId;
}

beforeAll(async () => {
  ctx = await buildApp({ keyring });
  await seedRaipurDemo(ctx.db, fixture);
  sharma = (await ctx.db.select().from(s.shops)).find((r) => r.name === 'Sharma Auto Parts')!.id;
  ops = (await person('01', 'ops_manager', null)).id;
  customer = (
    await ensureUser(ctx.db, {
      firebaseUid: 'soo-cust',
      phone: '+919822222299',
      email: 'soo-cust@example.com',
      emailVerified: true,
    })
  ).id;
  await ctx.db.update(s.shops).set({ hours: { open: '00:00', close: '24:00', days: [0, 1, 2, 3, 4, 5, 6] } });
  // A pack no shop ever stocked, priced by the admin: orderable only as sell on order.
  await ctx.db.execute(sql`insert into products (slug, name, brand_id, category_id, hsn, gst_rate_bp, status)
    select 'soo-api-pack', 'SOO API pack', brand_id, category_id, hsn, gst_rate_bp, 'live'
    from products where slug = 'castrol-activ-4t-20w40-900ml'`);
  await ctx.db.execute(sql`insert into product_variants (product_id, sku, mrp_paise)
    select id, ${SKU}, 90000 from products where slug = 'soo-api-pack'`);
  await setAdminPrice(ctx.db, {
    sku: SKU,
    cityCode: 'RPR',
    pincode: null,
    pricePaise: PRICE,
    expectedVersion: null,
    staffUserId: ops,
  });
});

describe('accepting a sell-on-order offer over HTTP', () => {
  it('owner: price above the customer price → 409, no prices → 422, a good price → confirmed and stored', async () => {
    const owner = await person('02', 'seller_owner', sharma);
    const id = await routedOffer();
    const accept = (body?: unknown) =>
      ctx.app.request(`/v1/shop/offers/${id}/accept`, {
        method: 'POST',
        headers: owner.headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });

    const above = await accept({ prices: [{ sku: SKU, pricePaise: PRICE + 1 }] });
    expect(above.status).toBe(409);
    expect(((await above.json()) as ErrorJson).error.code).toBe('SHOP_PRICE_ABOVE_CUSTOMER');
    const none = await accept();
    expect(none.status).toBe(422);
    expect(((await none.json()) as ErrorJson).error.code).toBe('SHOP_PRICE_REQUIRED');
    const wrongSku = await accept({ prices: [{ sku: 'OTHER', pricePaise: 70_000 }] });
    expect(wrongSku.status).toBe(422);

    const ok = await accept({ prices: [{ sku: SKU, pricePaise: 70_001 }] });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { status: string }).status).toBe('confirmed');
    const items = await ctx.db.select().from(s.orderItems).where(eq(s.orderItems.sku, SKU));
    expect(items.some((i) => i.shopUnitPaise === 70_001)).toBe(true);
  });

  it('shop staff without payouts:read cannot set the price (403) and the offer stays open', async () => {
    const staff = await person('03', 'seller_staff', sharma);
    const id = await routedOffer();
    const res = await ctx.app.request(`/v1/shop/offers/${id}/accept`, {
      method: 'POST',
      headers: staff.headers,
      body: JSON.stringify({ prices: [{ sku: SKU, pricePaise: 70_000 }] }),
    });
    expect(res.status).toBe(403);
    expect(((await res.json()) as ErrorJson).error.code).toBe('SHOP_PRICE_FORBIDDEN');
    const [a] = await ctx.db.select().from(s.orderAssignments).where(eq(s.orderAssignments.id, id));
    expect(a?.status).toBe('offered');
  });
});
