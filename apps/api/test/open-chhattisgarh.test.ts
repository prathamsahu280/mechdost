/**
 * Open Chhattisgarh over HTTP (decision 2026-12-09, spec 15): a courier PIN gets a public quote with the courier window,
 * COD refused for it, the PIN promise route answers local / courier / outside Chhattisgarh, and the admin queue carries the
 * "outside delivery area" tag. The admin switch restores the old refusal.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { upsertCgPincodes, type CgPincodeFile } from '@mechdost/db/cg-pincodes-seed';
import { seedRaipurDemo, type DemoFixture } from '@mechdost/db/demo-seed';
import { settings } from '@mechdost/db/schema';
import { eq } from '@mechdost/db/testing';
import { buildApp } from './helpers';

const read = (name: string) =>
  readFileSync(fileURLToPath(new URL(`../../../packages/db/seed/${name}`, import.meta.url)), 'utf8');
const fixture = JSON.parse(read('raipur-demo.json')) as DemoFixture;
const cgFile = JSON.parse(read('cg-pincodes.json')) as CgPincodeFile;
const OIL = 'CAS-ACT4T-0900';

let ctx: Awaited<ReturnType<typeof buildApp>>;

const quote = (pincode: string) =>
  ctx.app.request('/v1/checkout/quote', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ pincode, lines: [{ sku: OIL, qty: 1 }] }),
  });
const place = async (pincode: string, locale = 'en') =>
  ctx.app.request(`/v1/geo/pincode/${pincode}?locale=${locale}`);

beforeAll(async () => {
  ctx = await buildApp();
  await seedRaipurDemo(ctx.db, fixture);
  await upsertCgPincodes(ctx.db, cgFile);
});

describe('courier PIN over HTTP', () => {
  it('quotes with the courier window and no cash on delivery', async () => {
    const res = await quote('495001');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      ok: true,
      cityCode: 'RPR',
      delivery: { mode: 'courier', daysMin: 3, daysMax: 6 },
      cod: { allowed: false, reason: 'pincode' },
    });
    expect(((await (await quote('492004')).json()) as { delivery: { mode: string } }).delivery.mode).toBe(
      'local',
    );
  });

  it('refuses a PIN outside Chhattisgarh with the same code as before', async () => {
    const res = await quote('110001');
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: { code: 'PINCODE_NOT_SERVICEABLE' } });
  });

  it('tells a form what each PIN is promised, in the page language', async () => {
    expect(await (await place('492004')).json()).toMatchObject({
      serviceable: true,
      delivery: { promise: 'local' },
    });
    const remote = await place('495001', 'hi');
    expect(await remote.json()).toMatchObject({
      city: 'बिलासपुर',
      state: 'Chhattisgarh', // the demo fixture's state has no Hindi name; the live one has
      serviceable: true,
      delivery: { promise: 'courier', daysMin: 3, daysMax: 6, shippingPaise: 4000 },
    });
    const outside = await place('110001');
    expect(outside.status).toBe(200);
    expect(await outside.json()).toMatchObject({
      serviceable: false,
      state: '',
      delivery: { promise: 'unavailable', reason: 'outside_state' },
    });
    expect((await place('498999')).status).toBe(404);
  });

  it('the admin switch off restores the old refusal', async () => {
    await ctx.db.insert(settings).values({ key: 'orders.remote_pincodes_enabled', value: false });
    expect((await quote('495001')).status).toBe(422);
    expect(await (await place('495001')).json()).toMatchObject({
      serviceable: false,
      delivery: { promise: 'unavailable', reason: 'switched_off' },
    });
    await ctx.db.delete(settings).where(eq(settings.key, 'orders.remote_pincodes_enabled'));
    expect((await quote('495001')).status).toBe(200);
  });
});
