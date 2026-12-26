/**
 * Admin analytics over HTTP (spec 08 "Analytics"): `analytics:read` and verified staff only; city-scoped staff see
 * only their cities (another city is 404) and no site-wide traffic; ranges are IST dates, at most 180 days; answers
 * are cached privately for a short time. The Overview queue counts follow each queue's own read permission.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { AdminFeedDto, AdminOverviewDto, AnalyticsDashboardDto } from '@mechdost/shared/admin-analytics-api';
import { AudienceDto } from '@mechdost/shared/admin-audience-api';
import type { RoleKey } from '@mechdost/shared/rbac';
import { ensureUser, grantRole } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { bearer, buildApp, type ErrorJson } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
const F: Record<string, string> = {};
let n = 0;

async function person(
  role: RoleKey | null,
  cityId: string | null = null,
  verified = true,
  scope: { shopId?: string; workshopId?: string } = {},
  staff2fa = true,
) {
  n += 1;
  const id = String(n).padStart(2, '0');
  const phone = `+9198444444${id}`;
  const token = ctx.verifier.add(`token-analytics-0000${id}`, {
    firebaseUid: `an-${id}`,
    phone,
    email: `an-${id}@example.com`,
    emailVerified: verified,
    staff2fa,
  });
  const user = await ensureUser(ctx.db, {
    firebaseUid: `an-${id}`,
    phone,
    email: `an-${id}@example.com`,
    emailVerified: verified,
  });
  if (role) await grantRole(ctx.db, { userId: user.id, role, cityId, grantedBy: null, ...scope });
  return { id: user.id, headers: bearer(token) };
}

async function order(cityId: string, userId: string, at: string) {
  n += 1;
  const code = `MD-RPR-2026-AP${String(n).padStart(4, '0')}`;
  const [g] = await ctx.db
    .insert(s.orderGroups)
    .values({
      code,
      userId,
      cityId,
      paymentMethod: 'cod',
      paymentStatus: 'cod_pending',
      subtotalPaise: 40000,
      totalPaise: 40000,
      idempotencyKey: `analytics-api-${String(n).padStart(8, '0')}`,
      createdAt: new Date(at),
    })
    .returning();
  await ctx.db.insert(s.orders).values({
    groupId: g!.id,
    subNo: 1,
    code: `${code}-1`,
    userId,
    cityId,
    status: 'placed',
    shippingAddress: { line1: 'Sarona', pincode: '492001' },
    pincode: '492001',
    subtotalPaise: 40000,
    totalPaise: 40000,
    placedAt: new Date(at),
  });
}

const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const dashboard = (q = '') => `/v1/admin/analytics/dashboard${q}`;

beforeAll(async () => {
  ctx = await buildApp();
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  const [raipur] = await ctx.db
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
  const [bhilai] = await ctx.db
    .insert(s.cities)
    .values({ stateId: state!.id, code: 'BHI', slug: 'bhilai', name: 'Bhilai', status: 'live' })
    .returning();
  F.raipur = raipur!.id;
  F.bhilai = bhilai!.id;
  await ctx.db.insert(s.pincodes).values({ pincode: '492001', stateId: state!.id, cityId: raipur!.id });
  const [shop] = await ctx.db
    .insert(s.shops)
    .values({
      name: 'Feed Shop',
      phone: '+919811166666',
      addressLine: 'Pandri',
      pincode: '492001',
      cityId: raipur!.id,
      stateId: state!.id,
      location: { lng: 81.641, lat: 21.227 },
      status: 'approved',
    })
    .returning();
  F.shop = shop!.id;
  const [workshop] = await ctx.db
    .insert(s.workshops)
    .values({
      cityId: raipur!.id,
      slug: 'feed-garage',
      name: 'Feed Garage',
      addressLine: 'Pandri',
      area: 'Pandri',
      pincode: '492001',
      location: { lng: 81.64, lat: 21.23 },
      vehicleTypes: ['2W'],
      hours: { open: '09:00', close: '20:00', days: [0, 1, 2, 3, 4, 5, 6] },
    })
    .returning();
  F.workshop = workshop!.id;
  const buyer = await person(null);
  // Two orders today (IST) in Raipur, one in Bhilai.
  const now = new Date().toISOString();
  await order(F.raipur, buyer.id, now);
  await order(F.raipur, buyer.id, now);
  await order(F.bhilai, buyer.id, now);
});

describe('GET /admin/analytics/dashboard', () => {
  it('needs signing in, verification and analytics:read', async () => {
    expect((await ctx.app.request(dashboard())).status).toBe(401);
    const agent = await person('support_agent');
    const denied = await ctx.app.request(dashboard(), { headers: agent.headers });
    expect(denied.status).toBe(403);
    const unverified = await person('super_admin', null, false);
    const res = await ctx.app.request(dashboard(), { headers: unverified.headers });
    expect(res.status).toBe(403);
    expect(((await res.json()) as ErrorJson).error.code).toBe('VERIFICATION_REQUIRED');
  });

  it('gives an all-cities admin every city, site traffic and a private short cache', async () => {
    const admin = await person('super_admin');
    const res = await ctx.app.request(dashboard(), { headers: admin.headers });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, max-age=60');
    const body = AnalyticsDashboardDto.parse(await res.json());
    expect(body.range).toMatchObject({ to: today(), days: 30 });
    expect(body.city).toBeNull();
    expect(body.cities.map((c) => c.code)).toEqual(['BHI', 'RPR']);
    expect(body.kpis.ordersPlaced).toBe(3);
    expect(body.traffic).not.toBeNull();
    expect(body.daily).toHaveLength(30);

    const raipur = AnalyticsDashboardDto.parse(
      await (await ctx.app.request(dashboard('?city=RPR'), { headers: admin.headers })).json(),
    );
    expect(raipur.city).toBe('RPR');
    expect(raipur.kpis.ordersPlaced).toBe(2);
  });

  it('keeps a city manager to their city: no traffic, another city is 404', async () => {
    const manager = await person('city_manager', F.bhilai);
    const body = AnalyticsDashboardDto.parse(
      await (await ctx.app.request(dashboard(), { headers: manager.headers })).json(),
    );
    expect(body.cities).toEqual([{ code: 'BHI', name: 'Bhilai', nameHi: null }]);
    expect(body.kpis.ordersPlaced).toBe(1);
    expect(body.traffic).toBeNull();
    expect(body.topSearches).toBeNull();
    const other = await ctx.app.request(dashboard('?city=RPR'), { headers: manager.headers });
    expect(other.status).toBe(404);
    expect((await ctx.app.request(dashboard('?city=XYZ'), { headers: manager.headers })).status).toBe(404);
  });

  it('validates the range: IST dates, from ≤ to, at most 180 days, unknown parameters refused', async () => {
    const admin = await person('super_admin');
    const code = async (q: string) => {
      const res = await ctx.app.request(dashboard(q), { headers: admin.headers });
      return { status: res.status, code: ((await res.json()) as ErrorJson).error.code };
    };
    expect(await code('?from=2026-11-10&to=2026-11-01')).toEqual({ status: 400, code: 'RANGE_INVALID' });
    expect(await code('?from=2025-01-01&to=2026-11-01')).toEqual({ status: 400, code: 'RANGE_TOO_LONG' });
    expect(await code('?from=11/01/2026')).toEqual({ status: 400, code: 'VALIDATION' });
    expect(await code('?city=raipur')).toEqual({ status: 400, code: 'VALIDATION' });
    expect(await code('?days=999')).toEqual({ status: 400, code: 'VALIDATION' });
    const ok = await ctx.app.request(dashboard('?from=2026-11-01&to=2026-11-07'), { headers: admin.headers });
    expect(ok.status).toBe(200);
    expect(AnalyticsDashboardDto.parse(await ok.json()).range).toEqual({
      from: '2026-11-01',
      to: '2026-11-07',
      days: 7,
    });
  });
});

describe('GET /admin/overview', () => {
  it('counts each queue only with its read permission, in the staff member’s cities', async () => {
    const agent = await person('support_agent');
    const res = await ctx.app.request('/v1/admin/overview', { headers: agent.headers });
    expect(res.status).toBe(200);
    const body = AdminOverviewDto.parse(await res.json());
    expect(body).toMatchObject({
      ordersNeedRouting: 3,
      ticketsOpen: 0,
      reviewsPending: null,
      applicationsPending: null,
      ordersToday: null,
      gmvTodayPaise: null,
    });
    const manager = await person('city_manager', F.raipur);
    const city = AdminOverviewDto.parse(
      await (await ctx.app.request('/v1/admin/overview', { headers: manager.headers })).json(),
    );
    expect(city).toMatchObject({
      ordersNeedRouting: 2,
      ordersToday: 2,
      gmvTodayPaise: 80000,
      applicationsPending: null,
    });
  });

  it('the counts of 2026-12-25 follow their own permissions; numbers without a city need every city', async () => {
    const get = async (role: Parameters<typeof person>[0], cityId: string | null = null) => {
      const who = await person(role, cityId);
      const res = await ctx.app.request('/v1/admin/overview', { headers: who.headers });
      expect(res.status, String(role)).toBe(200);
      return AdminOverviewDto.parse(await res.json());
    };
    expect(await get('super_admin')).toMatchObject({
      codRequestsPending: 0,
      quotesWaiting: 0,
      workshopChangesPending: 0,
      workshopsToFinish: 1, // the workshop of this suite: approved, not shown
      verificationsPending: 0,
      networkReportsOpen: 0,
      recordFlagsOpen: 0,
      signupsUnfinished: 0,
      homeToday: true,
      analyticsGlance: true,
    });
    // Until then the overview refused a community manager, and Home said it could not load.
    expect(await get('community_manager', F.raipur)).toMatchObject({
      verificationsPending: 0,
      networkReportsOpen: 0,
      recordFlagsOpen: null,
      codRequestsPending: null,
      quotesWaiting: null,
      signupsUnfinished: null,
      ordersToday: null,
    });
    expect(await get('finance')).toMatchObject({
      verificationsPending: null,
      networkReportsOpen: null,
      recordFlagsOpen: null,
      signupsUnfinished: null,
    });
    // A number under "Needs attention" is work this person can do: reading partners or quotes is not enough.
    for (const role of ['finance', 'catalogue_manager', 'support_agent'] as const)
      expect(await get(role), role).toMatchObject({
        workshopChangesPending: null,
        workshopsToFinish: null,
        quotesWaiting: null,
      });
    expect(await get('city_manager', F.raipur)).toMatchObject({
      workshopChangesPending: 0,
      workshopsToFinish: 1, // the workshop of this suite: approved, not shown
      quotesWaiting: 0,
    });
  });

  it('the Home feed lists the oldest waiting items only for queues and cities the staff member may read', async () => {
    const agent = await person('support_agent');
    const all = AdminFeedDto.parse(
      await (await ctx.app.request('/v1/admin/overview/feed', { headers: agent.headers })).json(),
    );
    expect(all.orders).toHaveLength(3);
    expect(all.applications).toBeNull();
    const manager = await person('city_manager', F.raipur);
    const city = AdminFeedDto.parse(
      await (await ctx.app.request('/v1/admin/overview/feed', { headers: manager.headers })).json(),
    );
    expect(city.orders).toHaveLength(2);
    expect(city.applications).toBeNull();
    // Oldest first, and never more than the feed limit.
    const times = (city.orders ?? []).map((o) => Date.parse(o.at));
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect((all.orders ?? []).length).toBeLessThanOrEqual(5);
  });

  it('the Home feed refuses a person with no staff read permission', async () => {
    const res = await ctx.app.request('/v1/admin/overview/feed');
    expect(res.status).toBe(401);
  });

  it.each([
    ['a customer', null],
    ['a shop owner', 'seller_owner'],
    ['a workshop owner', 'workshop_owner'],
  ] as const)('the Home feed refuses %s (403)', async (_who, role) => {
    const who = await person(
      role,
      null,
      true,
      role === 'seller_owner'
        ? { shopId: F.shop }
        : role === 'workshop_owner'
          ? { workshopId: F.workshop }
          : {},
    );
    const res = await ctx.app.request('/v1/admin/overview/feed', { headers: who.headers });
    expect(res.status).toBe(403);
  });

  it('the Home feed refuses staff whose second step is withheld (staff powers off), and an unverified one', async () => {
    const withheld = await person('super_admin', null, true, {}, false);
    expect((await ctx.app.request('/v1/admin/overview/feed', { headers: withheld.headers })).status).toBe(
      403,
    );
    const unverified = await person('super_admin', null, false);
    const res = await ctx.app.request('/v1/admin/overview/feed', { headers: unverified.headers });
    expect(res.status).toBe(403);
    expect(((await res.json()) as ErrorJson).error.code).toBe('VERIFICATION_REQUIRED');
  });

  it('is staff only', async () => {
    const customer = await person(null);
    expect((await ctx.app.request('/v1/admin/overview', { headers: customer.headers })).status).toBe(403);
  });
});

describe('GET /admin/analytics/audience (founder 2026-12-03)', () => {
  const audience = (q = '') => `/v1/admin/analytics/audience${q}`;

  it('needs signing in, verification, analytics:read and an all-cities grant', async () => {
    expect((await ctx.app.request(audience())).status).toBe(401);
    const agent = await person('support_agent');
    expect((await ctx.app.request(audience(), { headers: agent.headers })).status).toBe(403);
    const unverified = await person('super_admin', null, false);
    expect((await ctx.app.request(audience(), { headers: unverified.headers })).status).toBe(403);
    const cm = await person('city_manager', F.raipur);
    const res = await ctx.app.request(audience(), { headers: cm.headers });
    expect(res.status).toBe(403);
    expect(((await res.json()) as ErrorJson).error.code).toBe('ALL_CITIES_REQUIRED');
  });

  it('answers today by default (hourly), 7 days daily, and rejects unknown ranges', async () => {
    const admin = await person('super_admin');
    const res = await ctx.app.request(audience(), { headers: admin.headers });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, max-age=60');
    const body = AudienceDto.parse(await res.json());
    expect(body.range).toBe('today');
    expect(body.from).toBe(today());
    expect(body.bucket).toBe('hour');
    expect(body.series).toHaveLength(24);
    const week = AudienceDto.parse(
      await (await ctx.app.request(audience('?range=7d'), { headers: admin.headers })).json(),
    );
    expect(week.bucket).toBe('day');
    expect(week.series).toHaveLength(7);
    expect(week.to).toBe(today());
    expect((await ctx.app.request(audience('?range=90d'), { headers: admin.headers })).status).toBe(400);
  });

  it('answers a custom from/to (hourly for one day, daily otherwise) and refuses bad ranges', async () => {
    const admin = await person('super_admin');
    const get = (q: string) => ctx.app.request(audience(q), { headers: admin.headers });
    const day = AudienceDto.parse(await (await get(`?from=${today()}&to=${today()}`)).json());
    expect(day.range).toBe('custom');
    expect(day.bucket).toBe('hour');
    expect(day.series).toHaveLength(24);
    // IST dates on both ends (a UTC "90 days ago" is one day off between 00:00 and 05:30 IST).
    const from90 = new Date(Date.now() + 330 * 60_000 - 89 * 86_400_000).toISOString().slice(0, 10);
    const ninety = AudienceDto.parse(await (await get(`?from=${from90}&to=${today()}`)).json());
    expect(ninety.range).toBe('custom');
    expect(ninety.bucket).toBe('day');
    expect(ninety.series).toHaveLength(90);
    expect(ninety.totals.activeUsers).toBeNull();
    expect((await get(`?from=2026-01-01&to=${today()}`)).status).toBe(400);
    expect((await get(`?from=${today()}`)).status).toBe(400);
    expect((await get(`?range=7d&from=${today()}&to=${today()}`)).status).toBe(400);
    expect((await get('?from=2026-02-30&to=2026-03-01')).status).toBe(400);
  });
});
