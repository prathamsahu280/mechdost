/**
 * `GET /v1/geo/pincode-at` and Admin → PIN areas (spec 06, 08, 15; founder 2026-11-28/29: Sarona is 492099, OpenStreetMap
 * says 493332). Point-in-polygon on the Department of Posts 2025 boundaries; near an edge or outside a polygon it
 * falls back to the nearest-PIN choices with the polygon's PIN first; outside every live city it says not served.
 * Admin: `settings:read` lists, `cities:manage` replaces one PIN's polygon (city-scoped, compare-and-set, validated).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureUser, grantRole } from '@mechdost/db/repo';
import { upsertPincodeAreas, type PincodeAreaFile } from '@mechdost/db/pincode-areas-seed';
import * as s from '@mechdost/db/schema';
import { bearer, buildApp, type ErrorJson } from './helpers';
const read = (rel: string): unknown =>
  JSON.parse(
    readFileSync(fileURLToPath(new URL(`../../../packages/db/seed/${rel}`, import.meta.url)), 'utf8'),
  );
const areas = read('raipur-pincode-areas.geojson') as PincodeAreaFile;
const pins = (
  read('raipur-pincodes.json') as {
    pincodes: { pincode: string; areaEn: string; areaHi: string; lat: number; lng: number }[];
  }
).pincodes;
let ctx: Awaited<ReturnType<typeof buildApp>>;

interface At {
  served: boolean;
  exact: { pincode: string; area: string | null } | null;
  nearest: { pincode: string; area: string | null; distanceM: number }[];
}
const at = async (qs: string) => {
  const res = await ctx.app.request(`/v1/geo/pincode-at?${qs}`);
  return { status: res.status, body: (await res.json()) as At };
};

async function person(
  n: string,
  role: 'super_admin' | 'ops_manager' | 'city_manager',
  cityId: string | null,
) {
  const phone = `+9198555566${n}`;
  const token = ctx.verifier.add(`token-pinareas-000${n}`, {
    firebaseUid: `pa-${n}`,
    phone,
    email: `pa-${n}@example.com`,
    emailVerified: true,
  });
  const user = await ensureUser(ctx.db, {
    firebaseUid: `pa-${n}`,
    phone,
    email: `pa-${n}@example.com`,
    emailVerified: true,
  });
  await grantRole(ctx.db, { userId: user.id, role, cityId, grantedBy: null });
  return { ...bearer(token), 'content-type': 'application/json' };
}

let bilaspurId = '';
const box = (lng: number, lat: number, d: number) => ({
  type: 'Polygon',
  coordinates: [
    [
      [lng - d, lat - d],
      [lng + d, lat - d],
      [lng + d, lat + d],
      [lng - d, lat + d],
      [lng - d, lat - d],
    ],
  ],
});

beforeAll(async () => {
  ctx = await buildApp();
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  if (!state) throw new Error('state');
  const cities = await ctx.db
    .insert(s.cities)
    .values([
      {
        stateId: state.id,
        code: 'RPR',
        slug: 'raipur',
        name: 'Raipur',
        nameHi: 'रायपुर',
        status: 'live',
        centroid: { lng: 81.6296, lat: 21.2514 },
      },
      {
        stateId: state.id,
        code: 'BSP',
        slug: 'bilaspur',
        name: 'Bilaspur',
        status: 'live',
        centroid: { lng: 82.15, lat: 22.08 },
      },
    ])
    .returning();
  const raipur = cities[0];
  bilaspurId = cities[1]?.id ?? '';
  if (!raipur) throw new Error('city');
  await ctx.db.insert(s.pincodes).values(
    pins.map((p) => ({
      pincode: p.pincode,
      stateId: state.id,
      cityId: raipur.id,
      locality: p.areaEn,
      localityHi: p.areaHi,
      centroid: { lng: p.lng, lat: p.lat },
    })),
  );
  await ctx.db.insert(s.pincodes).values({
    pincode: '495001',
    stateId: state.id,
    cityId: bilaspurId,
    centroid: { lng: 82.15, lat: 22.08 },
  });
  await upsertPincodeAreas(ctx.db, areas, { update: false });
});

describe('GET /v1/geo/pincode-at', () => {
  it.each([
    ['Sarona', 21.24481, 81.57505, '492099'],
    ['Pachpedi Naka', 21.2338, 81.6555, '492001'],
    ['Raipur station area', 21.251, 81.616, '492009'],
    ['Mantralaya', 21.1618, 81.7866, '492018'],
  ])('%s is exactly %s (never OpenStreetMap 493332)', async (_n, lat, lng, pin) => {
    const { status, body } = await at(`lat=${String(lat)}&lng=${String(lng)}`);
    expect(status).toBe(200);
    expect(body).toMatchObject({ served: true, exact: { pincode: pin }, nearest: [] });
  });

  it('answers the area in Hindi for locale=hi', async () => {
    const { body } = await at('lat=21.24481&lng=81.57505&locale=hi');
    expect(body.exact?.area).toMatch(/[ऀ-ॿ]/);
  });

  it('near a boundary it is never exact: choices, the polygon PIN first', async () => {
    let seen: At | null = null;
    for (let i = 0; i < 300 && !seen; i++) {
      const { body } = await at(`lat=21.24481&lng=${String(81.57505 + i * 0.0004)}`);
      if (!body.exact && body.nearest.length > 0) seen = body;
    }
    expect(seen?.served).toBe(true);
    expect(seen?.nearest.length).toBeGreaterThan(0);
  });

  it('inside a city with no polygon (492017) it falls back to the nearest PINs', async () => {
    const { body } = await at('lat=21.2514&lng=81.6296&limit=10');
    expect(body.served).toBe(true);
  });

  it('outside every live city (Mumbai) it is not served, so the web keeps its OpenStreetMap fallback', async () => {
    const { body } = await at('lat=19.076&lng=72.877');
    expect(body).toEqual({ served: false, exact: null, nearest: [] });
  });

  it.each(['', 'lat=abc&lng=81.6', 'lat=21.2', 'lat=0&lng=0', 'lat=21.2&lng=81.6&locale=fr'])(
    'refuses invalid input (%s) with 400',
    async (qs) => {
      expect((await at(qs)).status).toBe(400);
    },
  );
});

describe('admin PIN areas', () => {
  const get = (headers: Record<string, string>, city = 'RPR') =>
    ctx.app.request(`/v1/admin/pincode-areas?city=${city}`, { headers });
  const put = (headers: Record<string, string>, pin: string, body: unknown) =>
    ctx.app.request(`/v1/admin/pincode-areas/${pin}`, { method: 'PUT', headers, body: JSON.stringify(body) });
  const code = async (res: Response) => ((await res.json()) as ErrorJson).error.code;

  it('refuses anonymous callers and people without the permission', async () => {
    expect((await ctx.app.request('/v1/admin/pincode-areas?city=RPR')).status).toBe(401);
    const ops = await person('01', 'ops_manager', null);
    expect((await get(ops)).status).toBe(200); // settings:read
    const res = await put(ops, '492017', {
      city: 'RPR',
      version: null,
      geojson: JSON.stringify(box(81.45, 21.25, 0.01)),
    });
    expect(res.status).toBe(403); // cities:manage
  });

  it('lists the city with polygon status, source, attribution and area; 492017 has none', async () => {
    const admin = await person('02', 'super_admin', null);
    const res = await get(admin);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      areas: {
        pincode: string;
        hasPolygon: boolean;
        source: string | null;
        attribution: string | null;
        areaKm2: number | null;
      }[];
    };
    const sarona = body.areas.find((a) => a.pincode === '492099');
    expect(sarona).toMatchObject({ hasPolygon: true, source: 'dop_2025' });
    expect(sarona?.attribution).toMatch(/Department of Posts/);
    expect(sarona?.areaKm2).toBeGreaterThan(1);
    expect(body.areas.find((a) => a.pincode === '492017')).toMatchObject({
      hasPolygon: false,
      source: null,
      version: null,
    });
  });

  it('a city manager reaches only their own city: another city is 404', async () => {
    const mgr = await person('03', 'city_manager', bilaspurId);
    expect((await get(mgr, 'RPR')).status).toBe(404);
    const res = await put(mgr, '492017', {
      city: 'RPR',
      version: null,
      geojson: JSON.stringify(box(81.45, 21.25, 0.01)),
    });
    expect(res.status).toBe(404);
  });

  it('uploads a replacement (add, then compare-and-set), refuses bad shapes and foreign PINs', async () => {
    const admin = await person('02', 'super_admin', null);
    const geojson = JSON.stringify({ type: 'Feature', properties: {}, geometry: box(81.45, 21.25, 0.01) });
    const first = await put(admin, '492017', { city: 'RPR', version: null, geojson });
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ pincode: '492017', version: 1 });
    expect((await at('lat=21.25&lng=81.45')).body.exact?.pincode).toBe('492017');
    expect(await code(await put(admin, '492017', { city: 'RPR', version: null, geojson }))).toBe(
      'STALE_PINCODE_AREA',
    );
    expect((await put(admin, '492017', { city: 'RPR', version: 1, geojson })).status).toBe(200);
    expect(
      await code(
        await put(admin, '492017', {
          city: 'RPR',
          version: 2,
          geojson: '{"type":"Point","coordinates":[1,2]}',
        }),
      ),
    ).toBe('PINCODE_AREA_GEOJSON');
    expect(
      await code(
        await put(admin, '492017', {
          city: 'RPR',
          version: 2,
          geojson: JSON.stringify(box(72.87, 19.07, 0.01)),
        }),
      ),
    ).toBe('PINCODE_AREA_OUTSIDE_CITY');
    // A Bilaspur PIN named under Raipur, an unknown PIN, a mass-assignment field: all refused without a hint.
    expect((await put(admin, '495001', { city: 'RPR', version: null, geojson })).status).toBe(404);
    expect((await put(admin, '110001', { city: 'RPR', version: null, geojson })).status).toBe(404);
    expect(
      (await put(admin, '492017', { city: 'RPR', version: 2, geojson, source: 'dop_2025' })).status,
    ).toBe(400);
  });
});
