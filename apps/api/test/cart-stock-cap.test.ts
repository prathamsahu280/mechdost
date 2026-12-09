/**
 * Live bug 2026-12-09 over HTTP: adding 13 of a pack when one shop holds 2 keeps 2 and answers QTY_CAPPED; GET returns
 * every line with a status (never an empty cart because a line cannot be fulfilled).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { sql } from '@mechdost/db/testing';
import { seedRaipurDemo, type DemoFixture } from '@mechdost/db/demo-seed';
import { ensureUser } from '@mechdost/db/repo';
import { CartDto } from '@mechdost/shared/cart-api';
import { bearer, buildApp } from './helpers';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../../packages/db/seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;

let ctx: Awaited<ReturnType<typeof buildApp>>;
let sku = '';
let headers: Record<string, string> = {};

const call = async (method: string, path: string, payload?: unknown) => {
  const res = await ctx.app.request(`/v1${path}`, {
    method,
    headers,
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
  });
  return { status: res.status, body: await res.json() };
};

beforeAll(async () => {
  ctx = await buildApp();
  await seedRaipurDemo(ctx.db, fixture);
  const identity = {
    firebaseUid: 'cap-1',
    phone: '+919877700101',
    email: 'cap-1@example.com',
    emailVerified: true,
  };
  const token = ctx.verifier.add('token-storefront-cap-0001', identity);
  await ensureUser(ctx.db, identity);
  headers = { ...bearer(token), 'content-type': 'application/json' };
  const rows = (await ctx.db.execute(sql`
    select v.sku from product_variants v join shop_inventory si on si.variant_id = v.id
    where v.status = 'active' and si.active order by v.sku limit 1`)) as unknown as {
    rows?: { sku: string }[];
  };
  sku = (rows.rows ?? (rows as unknown as { sku: string }[]))[0]!.sku;
  await ctx.db.execute(sql`
    update shop_inventory set on_hand = 2, reserved = 0, active = true, admin_blocked = false
    where variant_id = (select id from product_variants where sku = ${sku})`);
});

describe('cart cap over HTTP', () => {
  it('add 13 with 2 in stock: 200, qty 2, QTY_CAPPED available 2; GET shows the line as ok at 2', async () => {
    const res = await call('POST', `/me/cart/lines/${sku}/add`, { qty: 13 });
    expect(res.status).toBe(200);
    const cart = CartDto.parse(res.body);
    expect(cart.lines[0]).toMatchObject({ sku, qty: 2, status: 'ok', available: 2 });
    expect(cart.capped).toEqual([{ sku, code: 'QTY_CAPPED', available: 2 }]);
    const got = CartDto.parse((await call('GET', '/me/cart')).body);
    expect(got.lines).toHaveLength(1);
    expect(got.capped).toEqual([]);
  });

  it('a line already above stock comes back as qty_reduced, never hidden', async () => {
    await ctx.db.execute(sql`update cart_items set qty = 13`);
    const got = CartDto.parse((await call('GET', '/me/cart')).body);
    expect(got.lines[0]).toMatchObject({ sku, qty: 13, status: 'qty_reduced', available: 2 });
  });
});
