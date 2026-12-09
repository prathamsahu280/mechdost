/**
 * Vehicle catalogue routes (founder 2026-12-01): the public picker lists (no sign-in, cached, strict queries) and
 * Admin → Catalogue → Vehicles (`categories:write` only; role-leak for every other role; compare-and-set; the typed
 * queue's add / dismiss).
 */
import { gzipSync, zstdCompressSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureUser, grantRole, recordCustomVehicle } from '@mechdost/db/repo';
import { loadVehicleCatalogue, seedVehicleCatalogue } from '@mechdost/db/vehicle-catalogue-seed';
import { VehicleIndexDto } from '@mechdost/shared/vehicle-catalogue-api';
import { VEHICLES_RATE } from '../src/routes/vehicles';
import { bearer, buildApp } from './helpers';

type Role = 'super_admin' | 'catalogue_manager' | 'support_agent' | 'ops_manager' | 'finance' | 'marketing';

describe('/v1/vehicles and /v1/admin/vehicles', () => {
  let ctx: Awaited<ReturnType<typeof buildApp>>;
  let n = 0;

  async function person(role: Role | null) {
    n += 1;
    const tag = String(n).padStart(2, '0');
    const phone = `+9198666666${tag}`;
    const token = ctx.verifier.add(`token-vehicle-catalogue-${tag}`, {
      firebaseUid: `vc-${tag}`,
      phone,
      email: `vc-${tag}@example.com`,
      emailVerified: true,
    });
    const user = await ensureUser(ctx.db, {
      firebaseUid: `vc-${tag}`,
      phone,
      email: `vc-${tag}@example.com`,
      emailVerified: true,
    });
    if (role) await grantRole(ctx.db, { userId: user.id, role, cityId: null, grantedBy: null });
    return bearer(token);
  }
  const req = (path: string, headers?: Record<string, string>, init: RequestInit = {}) =>
    ctx.app.request(`/v1${path}`, {
      ...init,
      headers: { ...(headers ?? {}), ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    });

  beforeAll(async () => {
    ctx = await buildApp();
    await seedVehicleCatalogue(ctx.db, loadVehicleCatalogue());
  });

  it('answers the one-search index publicly: every active model with its make, cached, ETag and 304', async () => {
    const res = await req('/vehicles/index');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=300, stale-while-revalidate=3600');
    const etag = res.headers.get('etag');
    expect(etag).toMatch(/^W\/".+"$/);
    const body = VehicleIndexDto.parse(await res.json());
    expect(body.items.length).toBeGreaterThan(900);
    const activa = body.items.find((i) => i.name === 'Activa 6G');
    expect(activa).toMatchObject({ make: 'Honda', type: '2W', body: 'scooter', slug: 'honda-activa-6g-2w' });
    expect(activa?.makeAliases).toContain('honda');
    expect(new Set(body.items.map((i) => i.id)).size).toBe(body.items.length);
    // Compact enough for one fetch when the sheet opens: ~42 KB gzip, ~47 KB zstd at its default level (Caddy `encode zstd gzip`) for 997
    // models on 2026-12-08; design § 5.4 estimated 30–40 KB. Fail past 45 KB gzip or 50 KB zstd.
    expect(gzipSync(JSON.stringify(body)).length).toBeLessThan(45_000);
    expect(zstdCompressSync(JSON.stringify(body)).length).toBeLessThan(50_000);
    const again = await req('/vehicles/index', { 'If-None-Match': etag ?? '' });
    expect(again.status).toBe(304);
    expect(await again.text()).toBe('');
    expect(again.headers.get('etag')).toBe(etag);
  });

  it('the index rejects unknown query fields and shares the per-IP vehicles limit', async () => {
    expect((await req('/vehicles/index?x=1')).status).toBe(400);
    expect(VEHICLES_RATE).toEqual({ name: 'vehicles_ip', limit: 120, windowSeconds: 60 });
  });

  it('lists makes and models publicly with a shared cache and small answers', async () => {
    const res = await req('/vehicles/makes?type=2W');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('public');
    const makes = ((await res.json()) as { items: { id: string; name: string; popular: boolean }[] }).items;
    const honda = makes.find((m) => m.name === 'Honda');
    expect(honda).toBeDefined();
    expect(makes[0]?.popular).toBe(true);
    const models = await req(`/vehicles/models?type=2W&makeId=${honda?.id ?? ''}`);
    expect(models.status).toBe(200);
    const body = (await models.json()) as { items: { name: string; yearFrom: number; body: string }[] };
    expect(body.items.some((m) => m.name === 'Activa 6G')).toBe(true);
    expect(JSON.stringify(body).length).toBeLessThan(20_000);
  });

  it('refuses bad queries', async () => {
    expect((await req('/vehicles/makes?type=5W')).status).toBe(400);
    expect((await req('/vehicles/makes')).status).toBe(400);
    expect((await req('/vehicles/models?type=2W&makeId=nope')).status).toBe(400);
  });

  it('admin: catalogue roles only; everyone else is refused before any data is read', async () => {
    const manager = await person('catalogue_manager');
    const list = await req('/admin/vehicles/makes', manager);
    expect(list.status).toBe(200);
    expect(list.headers.get('cache-control')).toBe('no-store');
    expect((await req('/admin/vehicles/makes', await person('super_admin'))).status).toBe(200);
    for (const role of ['support_agent', 'ops_manager', 'finance', 'marketing', null] as const)
      expect((await req('/admin/vehicles/makes', await person(role))).status, String(role)).toBe(403);
    expect((await req('/admin/vehicles/makes', undefined)).status).toBe(401);
  });

  it('admin: edit a model with compare-and-set; a stale version is a 409; mass assignment refused', async () => {
    const manager = await person('catalogue_manager');
    const found = await req('/admin/vehicles/models?q=activa%206g', manager);
    const model = ((await found.json()) as { items: Record<string, unknown>[] }).items.find(
      (m) => m.name === 'Activa 6G',
    );
    if (!model) throw new Error('model');
    const input = {
      makeId: model.makeId,
      name: model.name,
      nameHi: null,
      aliases: ['activa'],
      type: model.type,
      body: model.body,
      fuels: model.fuels,
      yearFrom: model.yearFrom,
      yearTo: null,
      yearsApprox: false,
      popular: true,
      active: true,
      expectedVersion: model.version,
    };
    const put = (b: unknown) =>
      req(`/admin/vehicles/models/${String(model.id)}`, manager, { method: 'PUT', body: JSON.stringify(b) });
    expect((await put(input)).status).toBe(200);
    expect((await put(input)).status).toBe(409);
    expect((await put({ ...input, source: 'seed' })).status).toBe(400);
    expect((await put({ ...input, body: 'sedan', expectedVersion: Number(model.version) + 1 })).status).toBe(
      422,
    );
  });

  it('admin: the typed queue lists entries and dismisses them once', async () => {
    const id = await recordCustomVehicle(ctx.db, {
      type: '3W',
      make: 'Local',
      model: 'E-Cart 9',
      makeId: null,
      surface: 'service_request',
    });
    const manager = await person('catalogue_manager');
    const list = (await (await req('/admin/vehicles/typed?status=open', manager)).json()) as {
      items: { id: string; version: number }[];
    };
    const entry = list.items.find((e) => e.id === id);
    expect(entry).toBeDefined();
    const dismiss = () =>
      req(`/admin/vehicles/typed/${id}/dismiss`, manager, {
        method: 'POST',
        body: JSON.stringify({ expectedVersion: entry?.version }),
      });
    expect((await dismiss()).status).toBe(200);
    expect((await dismiss()).status).toBe(409);
  });
});
