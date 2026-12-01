/**
 * Admin growth analytics over HTTP (founder 2026-12-01): `analytics:growth` with an all-cities grant (super_admin,
 * finance, marketing); others are refused; ranges are IST dates up to 180 days; the answer matches the shared schema
 * and is cached privately for five minutes. Sign-up writes the authoritative `auth_signup_completed` server event.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { GrowthDto } from '@mechdost/shared/growth-api';
import { ensureUser, events, grantRole } from '@mechdost/db/repo';
import { bearer, buildApp, type ErrorJson } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
let n = 0;

async function person(
  role: 'super_admin' | 'finance' | 'marketing' | 'ops_manager' | 'catalogue_manager' | null,
) {
  n += 1;
  const id = String(n).padStart(2, '0');
  const phone = `+9198555555${id}`;
  const token = ctx.verifier.add(`token-growth-analytics-0000${id}`, {
    firebaseUid: `gr-${id}`,
    phone,
    email: `gr-${id}@example.com`,
    emailVerified: true,
  });
  const user = await ensureUser(ctx.db, {
    firebaseUid: `gr-${id}`,
    phone,
    email: `gr-${id}@example.com`,
    emailVerified: true,
  });
  if (role) await grantRole(ctx.db, { userId: user.id, role, cityId: null, grantedBy: null });
  return { id: user.id, headers: bearer(token) };
}

const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const growth = (q = '') => `/v1/admin/analytics/growth${q}`;

beforeAll(async () => {
  ctx = await buildApp();
});

describe('GET /v1/admin/analytics/growth', () => {
  it('answers super_admin, finance and marketing with the shared schema, cached privately', async () => {
    for (const role of ['super_admin', 'finance', 'marketing'] as const) {
      const p = await person(role);
      const res = await ctx.app.request(growth('?granularity=week'), { headers: p.headers });
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('private, max-age=300');
      const body = GrowthDto.parse(await res.json());
      expect(body.granularity).toBe('week');
      expect(body.range.days).toBe(30);
      expect(body.range.to).toBe(today());
      expect(body.includesToday).toBe(true);
    }
  });

  it('refuses staff without the growth permission, customers and signed-out callers', async () => {
    for (const role of ['ops_manager', 'catalogue_manager', null] as const) {
      const p = await person(role);
      const res = await ctx.app.request(growth(), { headers: p.headers });
      expect(res.status).toBe(403);
    }
    expect((await ctx.app.request(growth())).status).toBe(401);
  });

  it('validates the range and granularity', async () => {
    const p = await person('super_admin');
    const long = await ctx.app.request(growth('?from=2026-01-01&to=2026-11-30'), { headers: p.headers });
    expect(long.status).toBe(400);
    expect(((await long.json()) as ErrorJson).error.code).toBe('RANGE_TOO_LONG');
    const bad = await ctx.app.request(growth('?granularity=year'), { headers: p.headers });
    expect(bad.status).toBe(400);
    const extra = await ctx.app.request(growth('?city=RPR'), { headers: p.headers });
    expect(extra.status).toBe(400);
  });

  it('records the server sign-up event once, in the provisioning transaction, with no phone or email', async () => {
    const p = await person(null);
    const rows = (await ctx.db.select().from(events)).filter(
      (r) => r.event === 'auth_signup_completed' && r.userId === p.id,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.source).toBe('server');
    expect(rows[0]?.props).toEqual({ method: 'phone' });
  });
});
