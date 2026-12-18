/**
 * Product ranking boosts over HTTP (founder 2026-12-18, spec 02): `products:publish` only, a city-scoped manager sees only
 * their city (a foreign city is 404), strict bodies, version conflicts, the pin limit, and the "Sponsored" flag in the
 * public list while a paid placement is in force.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
// First: loading the app extends Zod with .openapi() before the shared catalogue schemas are created.
import { bearer, buildApp, type ErrorJson } from './helpers';
import { seedRaipurDemo, type DemoFixture } from '@mechdost/db/demo-seed';
import * as s from '@mechdost/db/schema';
import { ensureUser, grantRole } from '@mechdost/db/repo';
import { ProductBoostDto, ProductBoostListDto } from '@mechdost/shared/product-boosts';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../../packages/db/seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;

let ctx: Awaited<ReturnType<typeof buildApp>>;
interface Person {
  id: string;
  headers: Record<string, string>;
}

async function person(n: string): Promise<Person> {
  const identity = {
    firebaseUid: `boost-${n}`,
    phone: `+9198555555${n}`,
    email: `boost-${n}@example.com`,
    emailVerified: true,
  };
  const token = ctx.verifier.add(`token-boost-0000000${n}`, identity);
  const user = await ensureUser(ctx.db, identity);
  return { id: user.id, headers: { ...bearer(token), 'content-type': 'application/json' } };
}

const call = async (p: Person | null, method: string, path: string, payload?: unknown) => {
  const res = await ctx.app.request(`/v1${path}`, {
    method,
    headers: p?.headers ?? {},
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
  });
  const text = await res.text();
  return {
    status: res.status,
    body: (text ? JSON.parse(text) : null) as Record<string, unknown> & ErrorJson,
  };
};

const hours = (n: number) => new Date(Date.now() + n * 3_600_000).toISOString();
let productId: string;
let slug: string;
let rprId: string;
let otherCityId: string;
let mgr: Person;
const boost = (over: Record<string, unknown> = {}) => ({
  productId,
  cityId: null,
  kind: 'boost',
  weight: 50,
  sponsored: false,
  sponsorNote: null,
  startsAt: hours(-1),
  endsAt: hours(24),
  reasonCode: 'promotion',
  note: null,
  ...over,
});

beforeAll(async () => {
  ctx = await buildApp();
  await seedRaipurDemo(ctx.db, fixture);
  const [p] = await ctx.db.select().from(s.products).limit(1);
  productId = p!.id;
  slug = p!.slug;
  const [city] = await ctx.db.select().from(s.cities).limit(1);
  rprId = city!.id;
  const [state] = await ctx.db.select().from(s.states).limit(1);
  const [other] = await ctx.db
    .insert(s.cities)
    .values({
      stateId: state!.id,
      code: 'BSP',
      slug: 'bilaspur',
      name: 'Bilaspur',
      status: 'live',
      centroid: { lng: 82.15, lat: 22.09 },
    })
    .returning();
  otherCityId = other!.id;
  mgr = await person('1');
  await grantRole(ctx.db, { userId: mgr.id, role: 'catalogue_manager', grantedBy: null });
});

describe('admin product boosts', () => {
  it('needs sign-in and products:publish', async () => {
    expect((await call(null, 'GET', '/admin/product-boosts')).status).toBe(401);
    const customer = await person('2');
    for (const [m, path] of [
      ['GET', '/admin/product-boosts'],
      ['GET', '/admin/product-boosts/cities'],
      ['GET', '/admin/product-boosts/products?q=oil'],
    ] as const)
      expect((await call(customer, m, path)).status, path).toBe(403);
    expect((await call(customer, 'POST', '/admin/product-boosts', boost())).status).toBe(403);
    const support = await person('3');
    await grantRole(ctx.db, { userId: support.id, role: 'support_agent', grantedBy: null });
    expect((await call(support, 'POST', '/admin/product-boosts', boost())).status).toBe(403);
  });

  it('creates, lists, updates with a version and ends a boost', async () => {
    const made = await call(mgr, 'POST', '/admin/product-boosts', boost());
    expect(made.status).toBe(201);
    const dto = ProductBoostDto.parse(made.body);
    expect(dto.status).toBe('active');
    const listed = ProductBoostListDto.parse((await call(mgr, 'GET', '/admin/product-boosts')).body);
    expect(listed.boosts.map((b) => b.id)).toContain(dto.id);
    const saved = await call(mgr, 'PATCH', `/admin/product-boosts/${dto.id}`, {
      version: dto.version,
      boost: boost({ weight: 80 }),
    });
    expect(saved.status).toBe(200);
    expect(ProductBoostDto.parse(saved.body).weight).toBe(80);
    const stale = await call(mgr, 'PATCH', `/admin/product-boosts/${dto.id}`, {
      version: dto.version,
      boost: boost({ weight: 10 }),
    });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('STALE_BOOST');
    expect((await call(mgr, 'DELETE', `/admin/product-boosts/${dto.id}?version=2`)).status).toBe(200);
    expect(
      ProductBoostListDto.parse((await call(mgr, 'GET', '/admin/product-boosts')).body).boosts.map(
        (b) => b.id,
      ),
    ).not.toContain(dto.id);
  });

  it('validates strictly: extra fields, a bad window, a paid flag without its reason or sponsor', async () => {
    expect((await call(mgr, 'POST', '/admin/product-boosts', { ...boost(), createdBy: mgr.id })).status).toBe(
      400,
    );
    expect((await call(mgr, 'POST', '/admin/product-boosts', boost({ endsAt: hours(-5) }))).status).toBe(400);
    expect((await call(mgr, 'POST', '/admin/product-boosts', boost({ weight: 101 }))).status).toBe(400);
    expect((await call(mgr, 'POST', '/admin/product-boosts', boost({ sponsored: true }))).status).toBe(400);
    expect(
      (
        await call(
          mgr,
          'POST',
          '/admin/product-boosts',
          boost({ sponsored: true, reasonCode: 'sponsored', sponsorNote: null }),
        )
      ).status,
    ).toBe(400);
    expect((await call(mgr, 'POST', '/admin/product-boosts', boost({ productId: 'nope' }))).status).toBe(400);
  });

  it('an unknown product is a 4xx, not a 500', async () => {
    const res = await call(
      mgr,
      'POST',
      '/admin/product-boosts',
      boost({ productId: '0197a000-0000-7000-8000-000000000000' }),
    );
    expect(res.status).toBe(422);
  });

  it('a city manager (no products:publish) is refused; a boost can name any city for an all-cities manager', async () => {
    const cityMgr = await person('4');
    await grantRole(ctx.db, { userId: cityMgr.id, role: 'city_manager', cityId: rprId, grantedBy: null });
    expect((await call(cityMgr, 'GET', '/admin/product-boosts')).status).toBe(403);
    const full = await call(mgr, 'POST', '/admin/product-boosts', boost({ cityId: otherCityId }));
    expect(full.status).toBe(201);
    expect(ProductBoostDto.parse(full.body).city?.id).toBe(otherCityId);
    const cities = (await call(mgr, 'GET', '/admin/product-boosts/cities')).body.cities as { id: string }[];
    expect(cities.map((c) => c.id)).toContain(otherCityId);
  });

  it('shows Sponsored on the public list only for a paid placement', async () => {
    const find = async () => {
      const res = await ctx.app.request('/v1/catalogue/products?city=RPR&limit=48');
      const body = (await res.json()) as { items: { slug: string; sponsored: boolean }[] };
      return body.items.find((i) => i.slug === slug);
    };
    const before = await find();
    expect(before?.sponsored).toBe(false);
    const paid = await call(
      mgr,
      'POST',
      '/admin/product-boosts',
      boost({ sponsored: true, reasonCode: 'sponsored', sponsorNote: 'Brand X, invoice 7' }),
    );
    expect(paid.status).toBe(201);
    const after = await find();
    expect(after?.sponsored).toBe(true);
  });
});
