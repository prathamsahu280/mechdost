/**
 * MechDost Coins over HTTP (spec 20): a customer sees only their own balance and history; checkout spends coins
 * inside the order (409 COINS_CHANGED when the number is no longer allowed); staff read with `coins:read` and adjust
 * with `coins:adjust` (reason code, version, Idempotency-Key); coin rules are site-wide settings needing `coins:rules`.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { seedRaipurDemo, type DemoFixture } from '@mechdost/db/demo-seed';
import { earnCoins, ensureUser, grantRole } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { bearer, buildApp, type ErrorJson } from './helpers';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../../packages/db/seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;
const OIL = 'CAS-ACT4T-0900'; // ₹440 → at most 44 coins

let ctx: Awaited<ReturnType<typeof buildApp>>;

async function person(n: string, role: 'super_admin' | 'support_agent' | 'marketing' | null) {
  const phone = `+9198555555${n}`;
  const token = ctx.verifier.add(`token-coins-api-00000${n}`, {
    firebaseUid: `coins-${n}`,
    phone,
    email: `coins-${n}@example.com`,
    emailVerified: true,
  });
  const user = await ensureUser(ctx.db, {
    firebaseUid: `coins-${n}`,
    phone,
    email: `coins-${n}@example.com`,
    emailVerified: true,
  });
  if (role) await grantRole(ctx.db, { userId: user.id, role, cityId: null, grantedBy: null });
  return { id: user.id, headers: { ...bearer(token), 'content-type': 'application/json' } };
}

const address = {
  contactName: 'Ravi Sahu',
  contactPhone: '+919876543210',
  line1: 'House 12, Pandri',
  pincode: '492004',
};

async function quoteTotal(lines: { sku: string; qty: number }[]) {
  const res = await ctx.app.request('/v1/checkout/quote', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ pincode: '492004', lines }),
  });
  return ((await res.json()) as { totalPaise: number }).totalPaise;
}

let n = 0;
const idem = () => `coins-api-key-${String((n += 1)).padStart(6, '0')}`;

beforeAll(async () => {
  ctx = await buildApp();
  await seedRaipurDemo(ctx.db, fixture);
});

describe('customer coins', () => {
  it('needs sign-in; shows the caller’s own balance, rules and history', async () => {
    expect((await ctx.app.request('/v1/me/coins')).status).toBe(401);
    const ravi = await person('01', null);
    const asha = await person('02', null);
    const empty = await ctx.app.request('/v1/me/coins', { headers: ravi.headers });
    expect(empty.status).toBe(200);
    expect(await empty.json()).toMatchObject({
      balance: 0,
      pendingCoins: 0,
      nextExpiry: null,
      rules: {
        coinValuePaise: 100,
        maxRedeemBp: 1_000,
        unlockDays: 8,
        expiryDays: 180,
        earnOrderBp: 0,
        // Anti-abuse defaults for self-attested workshop payments (security review 2026-11-14).
        workshopRewardMinBillPaise: 50_000,
        workshopRewardCooldownDays: 30,
      },
    });
    await earnCoins(ctx.db, {
      userId: ravi.id,
      coins: 100,
      reason: 'Test coins',
      idemKey: 'earn:api-test:ravi-0001',
      expiresAt: new Date('2030-01-01T00:00:00Z'),
    });
    const mine = (await (await ctx.app.request('/v1/me/coins', { headers: ravi.headers })).json()) as {
      balance: number;
      nextExpiry: { coins: number; at: string } | null;
    };
    expect(mine.balance).toBe(100);
    expect(mine.nextExpiry).toEqual({ coins: 100, at: '2030-01-01T00:00:00.000Z' });
    const theirs = await ctx.app.request('/v1/me/coins/ledger', { headers: asha.headers });
    expect(await theirs.json()).toEqual({ entries: [], nextCursor: null });
    const bad = await ctx.app.request('/v1/me/coins/ledger?cursor=not-a-cursor', { headers: ravi.headers });
    expect(bad.status).toBe(422);
  });

  it('spends coins inside the order; a number no longer allowed is 409 COINS_CHANGED', async () => {
    const ravi = await person('01', null);
    const lines = [{ sku: OIL, qty: 1 }];
    const total = await quoteTotal(lines);
    const place = (coins: number, expected: number) =>
      ctx.app.request('/v1/orders', {
        method: 'POST',
        headers: { ...ravi.headers, 'idempotency-key': idem() },
        body: JSON.stringify({ address, lines, expectedTotalPaise: expected, paymentMethod: 'cod', coins }),
      });
    const tooMany = await place(45, total - 4_500);
    expect(tooMany.status).toBe(409);
    expect(((await tooMany.json()) as ErrorJson).error.code).toBe('COINS_CHANGED');
    const ok = await place(40, total - 4_000);
    expect(ok.status).toBe(201);
    expect(await ok.json()).toMatchObject({
      totalPaise: total - 4_000,
      coinsRedeemed: 40,
      coinDiscountPaise: 4_000,
    });
    const ledger = (await (
      await ctx.app.request('/v1/me/coins/ledger', { headers: ravi.headers })
    ).json()) as {
      entries: { kind: string; delta: number; orderCode: string | null; reasonCode: string | null }[];
    };
    expect(ledger.entries[0]).toMatchObject({ kind: 'redeem', delta: -40, reasonCode: 'order_redeem' });
    expect(ledger.entries[0]?.orderCode).toMatch(/^MD-RPR-/);
    const bad = await ctx.app.request('/v1/orders', {
      method: 'POST',
      headers: { ...ravi.headers, 'idempotency-key': idem() },
      body: JSON.stringify({ address, lines, expectedTotalPaise: total, paymentMethod: 'cod', coins: -1 }),
    });
    expect(bad.status).toBe(400);
  });
});

describe('admin coins', () => {
  it('coins:read to view; only a super admin adjusts (reason code, version, idempotency key)', async () => {
    const customer = await person('01', null);
    const support = await person('11', 'support_agent');
    const marketing = await person('12', 'marketing');
    const admin = await person('13', 'super_admin');
    const url = `/v1/admin/coins/accounts/${customer.id}`;
    expect((await ctx.app.request(url, { headers: customer.headers })).status).toBe(403);
    const view = await ctx.app.request(url, { headers: support.headers });
    expect(view.status).toBe(200);
    const acct = (await view.json()) as { balance: number; version: number | null; entries: unknown[] };
    expect(acct.entries.length).toBeGreaterThan(0);
    expect(
      (
        await ctx.app.request('/v1/admin/coins/accounts/01900000-0000-7000-8000-000000000000', {
          headers: support.headers,
        })
      ).status,
    ).toBe(404);

    const adjust = (who: { headers: Record<string, string> }, body: unknown, key = idem()) =>
      ctx.app.request(`${url}/adjust`, {
        method: 'POST',
        headers: { ...who.headers, 'idempotency-key': key },
        body: JSON.stringify(body),
      });
    const body = { delta: 25, reasonCode: 'goodwill', note: 'Late delivery', version: acct.version };
    expect((await adjust(support, body)).status).toBe(403);
    // User ruling 2026-11-14: super admin only (marketing no longer holds coins:adjust).
    expect((await adjust(marketing, body)).status).toBe(403);
    expect((await adjust(admin, { ...body, reasonCode: 'he asked nicely' })).status).toBe(400);
    const own = await ctx.app.request(`/v1/admin/coins/accounts/${admin.id}/adjust`, {
      method: 'POST',
      headers: { ...admin.headers, 'idempotency-key': idem() },
      body: JSON.stringify({ ...body, version: null }),
    });
    expect(own.status).toBe(403);
    expect(((await own.json()) as ErrorJson).error.code).toBe('COINS_SELF');
    const key = idem();
    const first = await adjust(admin, body, key);
    expect(first.status).toBe(200);
    const entry = (await first.json()) as { id: string; balanceAfter: number };
    expect(entry.balanceAfter).toBe(acct.balance + 25);
    const replay = await adjust(admin, body, key);
    expect(((await replay.json()) as { id: string }).id).toBe(entry.id);
    const stale = await adjust(admin, body);
    expect(stale.status).toBe(409);
    expect(((await stale.json()) as ErrorJson).error.code).toBe('STALE_COINS');

    const activity = await ctx.app.request('/v1/admin/coins/activity?limit=5', { headers: support.headers });
    expect(activity.status).toBe(200);
    expect(((await activity.json()) as { entries: { userId: string }[] }).entries[0]?.userId).toBe(
      customer.id,
    );
  });

  it('a note of spaces counts as no note; a too-short note is COINS_REASON, not a generic 400 (Q-AUDIT-1 item 6)', async () => {
    const target = await person('31', null);
    const admin = await person('32', 'super_admin');
    const adjust = (note: string) =>
      ctx.app.request(`/v1/admin/coins/accounts/${target.id}/adjust`, {
        method: 'POST',
        headers: { ...admin.headers, 'idempotency-key': idem() },
        body: JSON.stringify({ delta: 5, reasonCode: 'goodwill', note, version: null }),
      });
    const short = await adjust('ab');
    expect(short.status).toBe(422);
    expect(((await short.json()) as ErrorJson).error.code).toBe('COINS_REASON');
    expect((await adjust('     ')).status).toBe(200);
  });

  it('coin rules are site-wide settings (no city override); order rewards stay 0 until a guard is chosen', async () => {
    const admin = await person('21', 'super_admin');
    const save = (key: string, city: string | null, value: number) =>
      ctx.app.request(`/v1/admin/settings/${key}`, {
        method: 'PUT',
        headers: admin.headers,
        body: JSON.stringify({ city, value, version: null }),
      });
    expect((await save('coins.expiry_days', 'RPR', 200)).status).toBe(422);
    expect((await save('coins.expiry_days', null, 200)).status).toBe(200);
    const guarded = await save('coins.earn_order_bp', null, 200);
    expect(guarded.status).toBe(422);
    expect(((await guarded.json()) as ErrorJson).error.code).toBe('COIN_GUARD_REQUIRED');
    const customer = await person('01', null);
    const mine = (await (await ctx.app.request('/v1/me/coins', { headers: customer.headers })).json()) as {
      rules: { expiryDays: number; earnOrderBp: number };
    };
    expect(mine.rules).toMatchObject({ expiryDays: 200, earnOrderBp: 0 });
  });

  it('finance reads what MechDost owes shops (payouts:read)', async () => {
    const finance = await person('31', null);
    await grantRole(ctx.db, { userId: finance.id, role: 'finance', grantedBy: null });
    const support = await person('11', 'support_agent');
    const url = '/v1/admin/payouts/entries?limit=10';
    expect((await ctx.app.request(url, { headers: support.headers })).status).toBe(403);
    const res = await ctx.app.request(url, { headers: finance.headers });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ entries: [], nextCursor: null, totalPaise: 0 });
  });

  it('payout entries are every shop’s: a shop or workshop owner (who holds payouts:read) and a city manager are refused', async () => {
    const [shop] = await ctx.db.select({ id: s.shops.id, cityId: s.shops.cityId }).from(s.shops).limit(1);
    const owner = await person('33', null);
    await grantRole(ctx.db, { userId: owner.id, role: 'seller_owner', shopId: shop!.id, grantedBy: null });
    const cm = await person('34', null);
    await grantRole(ctx.db, { userId: cm.id, role: 'city_manager', cityId: shop!.cityId, grantedBy: null });
    for (const path of ['/v1/admin/payouts/entries', '/v1/admin/payouts/entries.csv']) {
      const r = await ctx.app.request(path, { headers: owner.headers });
      expect(r.status, path).toBe(403);
      expect((await ctx.app.request(path, { headers: cm.headers })).status, path).toBe(403);
    }
    const sup = await person('35', 'super_admin');
    expect((await ctx.app.request('/v1/admin/payouts/entries', { headers: sup.headers })).status).toBe(200);
  });

  it('payout entries: filters and the CSV export (finance only; audit batch B)', async () => {
    const finance = await person('32', null);
    await grantRole(ctx.db, { userId: finance.id, role: 'finance', grantedBy: null });
    const support = await person('12', 'support_agent');
    const q = 'kind=coin_discount&from=2026-11-01&to=2026-11-30';
    const list = await ctx.app.request(`/v1/admin/payouts/entries?${q}`, { headers: finance.headers });
    expect(list.status).toBe(200);
    const csv = await ctx.app.request(`/v1/admin/payouts/entries.csv?${q}`, { headers: finance.headers });
    expect(csv.status).toBe(200);
    expect(csv.headers.get('Content-Type')).toContain('text/csv');
    expect(await csv.text()).toContain('id,shop,order,kind,amount_rupees,created_at');
    expect(
      (await ctx.app.request(`/v1/admin/payouts/entries.csv?${q}`, { headers: support.headers })).status,
    ).toBe(403);
    expect((await ctx.app.request('/v1/admin/payouts/entries.csv')).status).toBe(401);
    expect(
      (await ctx.app.request('/v1/admin/payouts/entries.csv?kind=nope', { headers: finance.headers })).status,
    ).toBe(422);
  });
});
