/**
 * Admin → Analytics → Links over HTTP (founder 2026-12-24): `analytics:growth` with an all-cities grant (super_admin, finance,
 * marketing), everybody else refused by the API itself; ranges as on the other analytics routes; a browser event sent through the
 * public endpoint reaches the report, and a made-up order in it does not.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { LinksReportDto } from '@mechdost/shared/admin-links-api';
import { ensureUser, grantRole } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { sql } from '@mechdost/db/testing';
import type { RoleKey } from '@mechdost/shared/rbac';
import { bearer, buildApp, type ErrorJson } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
let n = 0;
let city: string;

async function person(role: RoleKey | null, cityId: string | null = null) {
  n += 1;
  const id = String(n).padStart(2, '0');
  const who = {
    firebaseUid: `ln-${id}`,
    phone: `+9198555566${id}`,
    email: `ln-${id}@example.com`,
    emailVerified: true,
  };
  const token = ctx.verifier.add(`token-links-analytics-00000${id}`, who);
  const user = await ensureUser(ctx.db, who);
  if (role) await grantRole(ctx.db, { userId: user.id, role, cityId, grantedBy: null });
  return bearer(token);
}
const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const links = (headers?: Record<string, string>, q = '') =>
  ctx.app.request(`/v1/admin/analytics/links${q}`, headers ? { headers } : {});
const codeOf = async (res: Response) => ((await res.json()) as ErrorJson).error.code;

beforeAll(async () => {
  ctx = await buildApp();
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .onConflictDoNothing()
    .returning();
  const [row] = await ctx.db
    .insert(s.cities)
    .values({ stateId: state!.id, code: 'BHI', slug: 'bhilai', name: 'Bhilai', status: 'live' })
    .returning();
  city = row!.id;
});

describe('GET /v1/admin/analytics/links', () => {
  it('answers super_admin, finance and marketing with the shared schema, cached privately', async () => {
    for (const role of ['super_admin', 'finance', 'marketing'] as const) {
      const res = await links(await person(role));
      expect(res.status, role).toBe(200);
      expect(res.headers.get('cache-control')).toBe('private, max-age=60');
      const body = LinksReportDto.parse(await res.json());
      expect(body.range).toMatchObject({ to: today(), days: 30 });
    }
  });

  it('refuses support, a city manager, other staff, customers, a city grant and signed-out callers', async () => {
    for (const role of ['support_agent', 'ops_manager', 'catalogue_manager', null] as const)
      expect((await links(await person(role))).status, role ?? 'customer').toBe(403);
    expect((await links(await person('city_manager', city))).status).toBe(403);
    // The three roles are never granted for one city; a row like that in the database is refused all the same.
    const headers = await person('marketing');
    await ctx.db.execute(sql`update user_roles set city_id = ${city}::uuid
      where user_id = (select id from users where firebase_uid = ${`ln-${String(n).padStart(2, '0')}`})`);
    const oneCity = await links(headers);
    expect(oneCity.status).toBe(403);
    expect(await codeOf(oneCity)).toBe('ALL_CITIES_REQUIRED');
    expect((await links()).status).toBe(401);
  });

  it('checks the range like the other analytics routes', async () => {
    const admin = await person('super_admin');
    const ranges = {
      '?from=2026-01-01&to=2026-11-30': 'RANGE_TOO_LONG',
      '?from=2026-02-30&to=2026-03-02': 'RANGE_INVALID',
      '?from=2026-11-10&to=2026-11-01': 'RANGE_INVALID',
    };
    for (const [q, code] of Object.entries(ranges)) {
      const res = await links(admin, q);
      expect(res.status, q).toBe(400);
      expect(await codeOf(res), q).toBe(code);
    }
    expect((await links(admin, '?city=RPR')).status).toBe(400);
    expect((await links(admin, '?from=yesterday')).status).toBe(400);
  });

  it('shows what the public events endpoint stored, and no order or application that does not exist', async () => {
    const send = (consent: boolean, events: { event: string; props: Record<string, unknown> }[]) =>
      ctx.app.request('/v1/events', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'user-agent':
            'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36',
        },
        body: JSON.stringify({
          source: 'web',
          anonymousId: randomUUID(),
          sessionId: randomUUID().replace(/-/g, ''),
          consent: { analytics: consent, version: '2026-11-14' },
          events: events.map((e) => ({ ...e, occurredAt: new Date().toISOString(), page: '/' })),
        }),
      });
    const ft = { ftSource: 'poster', ftMedium: 'qr', ftCampaign: 'battery' };
    const visit = {
      event: 'page_view',
      props: {
        path: '/shop',
        locale: 'hi',
        srcGroup: 'campaign',
        utmSource: 'poster',
        utmMedium: 'qr',
        utmCampaign: 'battery',
      },
    };
    const res = await send(true, [
      visit,
      { event: 'auth_signup_completed', props: { path: '/login', ...ft } },
      {
        event: 'purchase_submitted',
        props: {
          code: 'MD-RPR-2026-FAKE99',
          valuePaise: 9_999_900,
          demo: false,
          businessPurchase: false,
          ...ft,
        },
      },
      { event: 'goal_reached', props: { goal: 'mechanic_application', code: 'PA-RPR-2026-FAKE99', ...ft } },
      { event: 'goal_reached', props: { goal: 'win_a_prize', code: 'X-1', ...ft } },
    ]);
    // The last one is not a goal of the catalogue.
    expect(await res.json()).toEqual({ stored: 4, rejected: 1 });
    await send(false, [visit]);
    const body = LinksReportDto.parse(
      await (await links(await person('super_admin'), `?from=${today()}&to=${today()}`)).json(),
    );
    expect(body.links).toHaveLength(1);
    expect(body.links[0]).toMatchObject({
      name: { en: 'Poster 1: battery' },
      visits: 1,
      visitors: 1,
      signUps: 1,
      orders: 0,
      orderPaise: 0,
      goals: { mechanic_application: 0 },
    });
    expect(body.totals).toMatchObject({ orders: 0, orderPaise: 0 });
  });
});
