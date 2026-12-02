/**
 * "Who delivers your orders" (spec 24): only the shop OWNER may ask to change it or withdraw a waiting request
 * (audit batch B, 2026-12-02). Shop staff hold `orders:fulfil` too, so the API checks the owner grant itself:
 * staff of the same shop get 403 OWNER_ONLY, anyone outside the shop 404; reading the card stays open to staff.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureUser, grantRole } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { bearer, buildApp, type ErrorJson } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
let n = 0;
let shopA = '';
let shopB = '';

async function login(grants: { role: string; shopId: string }[]) {
  n += 1;
  const phone = `+9197${String(20_000_000 + n).slice(-8)}`;
  const uid = `dm-o-${String(n)}-${randomUUID().slice(0, 6)}`;
  const token = ctx.verifier.add(`token-delivery-owner-${uid}`, {
    firebaseUid: uid,
    phone,
    email: `${uid}@example.com`,
    emailVerified: true,
  });
  const user = await ensureUser(ctx.db, {
    firebaseUid: uid,
    phone,
    email: `${uid}@example.com`,
    emailVerified: true,
  });
  for (const g of grants)
    await grantRole(ctx.db, {
      userId: user.id,
      role: g.role,
      shopId: g.shopId,
      cityId: null,
      grantedBy: null,
    });
  return bearer(token);
}

const req = (method: string, path: string, headers: Record<string, string>, body?: unknown) =>
  ctx.app.request(`/v1${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const ASK = { requestedMode: 'self', reasonCode: 'own_riders' } as const;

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
  const shop = async (name: string, phone: string) => {
    const [row] = await db
      .insert(s.shops)
      .values({
        name,
        phone,
        addressLine: 'Sarona',
        pincode: '492001',
        cityId: city!.id,
        stateId: state!.id,
        location: { lng: 81.641, lat: 21.227 },
        status: 'approved',
        deliveryMode: 'agents',
      })
      .returning();
    return row!.id;
  };
  shopA = await shop('Owner Test A', '+919800000101');
  shopB = await shop('Owner Test B', '+919800000102');
});

describe('shop delivery-mode change requests are owner only', () => {
  it('staff of the shop can read the card but get 403 OWNER_ONLY on asking', async () => {
    const staff = await login([{ role: 'seller_staff', shopId: shopA }]);
    expect((await req('GET', `/shop/delivery-mode/${shopA}`, staff)).status).toBe(200);
    const res = await req('POST', `/shop/delivery-mode/${shopA}/requests`, staff, ASK);
    expect(res.status).toBe(403);
    expect(((await res.json()) as ErrorJson).error.code).toBe('OWNER_ONLY');
  });

  it('the owner of another shop who is staff here is still refused here', async () => {
    const mixed = await login([
      { role: 'seller_owner', shopId: shopB },
      { role: 'seller_staff', shopId: shopA },
    ]);
    const res = await req('POST', `/shop/delivery-mode/${shopA}/requests`, mixed, ASK);
    expect(res.status).toBe(403);
    expect(((await res.json()) as ErrorJson).error.code).toBe('OWNER_ONLY');
  });

  it('someone outside the shop gets 404', async () => {
    const other = await login([{ role: 'seller_owner', shopId: shopB }]);
    expect((await req('POST', `/shop/delivery-mode/${shopA}/requests`, other, ASK)).status).toBe(404);
  });

  it('the owner asks; staff cannot withdraw it; the owner can', async () => {
    const owner = await login([{ role: 'seller_owner', shopId: shopA }]);
    const staff = await login([{ role: 'seller_staff', shopId: shopA }]);
    const asked = await req('POST', `/shop/delivery-mode/${shopA}/requests`, owner, ASK);
    expect(asked.status).toBe(200);
    const { id } = (await asked.json()) as { id: string };
    const byStaff = await req('POST', `/shop/delivery-mode/${shopA}/requests/${id}/withdraw`, staff);
    expect(byStaff.status).toBe(403);
    expect(((await byStaff.json()) as ErrorJson).error.code).toBe('OWNER_ONLY');
    expect((await req('POST', `/shop/delivery-mode/${shopA}/requests/${id}/withdraw`, owner)).status).toBe(
      200,
    );
  });
});
