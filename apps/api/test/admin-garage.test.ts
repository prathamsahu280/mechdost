/**
 * Admin → My Garage routes (spec 08, 2026-11-29): the permission split (`garage:manage` for the catalogue and paper
 * lead days, `garage:review` for flags and suspect odometer readings), role-leak (customers, workshops-by-role,
 * city managers, finance), strict bodies, compare-and-set, and the not-found rules.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureUser, grantRole, listGarageParts, listPaperRules } from '@mechdost/db/repo';
import { loadGaragePartsSeed, seedGarageParts } from '@mechdost/db/garage-parts-seed';
import * as s from '@mechdost/db/schema';
import { bearer, buildApp, type ErrorJson } from './helpers';

type Role =
  'super_admin' | 'catalogue_manager' | 'support_agent' | 'ops_manager' | 'city_manager' | 'finance';

describe('/v1/admin/garage', () => {
  let ctx: Awaited<ReturnType<typeof buildApp>>;
  let raipur = '';
  let n = 0;

  async function person(role: Role | null) {
    n += 1;
    const tag = String(n).padStart(2, '0');
    const phone = `+9198777777${tag}`;
    const token = ctx.verifier.add(`token-garage-admin-${tag}`, {
      firebaseUid: `ga-${tag}`,
      phone,
      email: `ga-${tag}@example.com`,
      emailVerified: true,
    });
    const user = await ensureUser(ctx.db, {
      firebaseUid: `ga-${tag}`,
      phone,
      email: `ga-${tag}@example.com`,
      emailVerified: true,
    });
    if (role)
      await grantRole(ctx.db, {
        userId: user.id,
        role,
        cityId: role === 'city_manager' ? raipur : null,
        grantedBy: null,
      });
    return bearer(token);
  }
  const call = async (path: string, headers: Record<string, string> | undefined, init: RequestInit = {}) =>
    ctx.app.request(`/v1/admin/garage${path}`, {
      ...init,
      headers: { ...(headers ?? {}), ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    });

  beforeAll(async () => {
    ctx = await buildApp();
    await seedGarageParts(ctx.db, loadGaragePartsSeed());
    const existing = await ctx.db.select().from(s.cities);
    if (existing[0]) raipur = existing[0].id;
    else {
      const [state] = await ctx.db
        .insert(s.states)
        .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
        .returning();
      const [city] = await ctx.db
        .insert(s.cities)
        .values({ stateId: state!.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' })
        .returning();
      raipur = city!.id;
    }
  });

  it('the catalogue manager and the super admin read and edit the catalogue; the review roles cannot', async () => {
    const manager = await person('catalogue_manager');
    const list = await call('/parts?segment=car', manager);
    expect(list.status).toBe(200);
    expect(list.headers.get('cache-control')).toBe('no-store');
    const rows = ((await list.json()) as { items: { id: string; version: number }[] }).items;
    expect(rows.length).toBeGreaterThan(5);
    expect((await call('/parts?segment=car', await person('super_admin'))).status).toBe(200);
    for (const role of ['support_agent', 'ops_manager', 'city_manager', 'finance', null] as const)
      expect((await call('/parts?segment=car', await person(role))).status, String(role)).toBe(403);
    expect((await call('/parts?segment=car', undefined)).status).toBe(401);
    expect((await call('/parts?segment=boat', manager)).status).toBe(400);
  });

  it('saves a part, refuses a stale version (409), an unknown field (400) and an unknown id (404)', async () => {
    const manager = await person('catalogue_manager');
    const part = (await listGarageParts(ctx.db, 'car')).find((p) => p.unit !== 'bucket');
    if (!part) throw new Error('no measured part');
    const body = {
      nameEn: part.nameEn,
      nameHi: part.nameHi,
      kmInterval: part.kmInterval,
      monthInterval: part.monthInterval,
      severeFactorPct: 80,
      newX100: part.newX100,
      limitX100: part.limitX100,
      warnX100: part.warnX100,
      safetyCritical: part.safetyCritical,
      confidence: 'verified_secondary',
      active: true,
      expectedVersion: part.version,
    };
    const put = (id: string, b: unknown) =>
      call(`/parts/${id}`, manager, { method: 'PUT', body: JSON.stringify(b) });
    const ok = await put(part.id, body);
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { version: number }).version).toBe(part.version + 1);
    const stale = await put(part.id, body);
    expect(stale.status).toBe(409);
    expect(((await stale.json()) as ErrorJson).error.code).toBe('STALE_VERSION');
    expect((await put(part.id, { ...body, expectedVersion: part.version + 1, segment: 'car' })).status).toBe(
      400,
    );
    expect(
      (await put(part.id, { ...body, expectedVersion: part.version + 1, severeFactorPct: 5 })).status,
    ).toBe(400);
    expect((await put('00000000-0000-7000-8000-000000000000', body)).status).toBe(404);
    // A support agent cannot edit it.
    const denied = await call(`/parts/${part.id}`, await person('support_agent'), {
      method: 'PUT',
      body: JSON.stringify({ ...body, expectedVersion: part.version + 2 }),
    });
    expect(denied.status).toBe(403);
  });

  it('paper rules: read by the manager, saved with a valid order, refused when unordered or duplicated', async () => {
    const manager = await person('catalogue_manager');
    const list = await call('/paper-rules', manager);
    expect(list.status).toBe(200);
    const rule = (await listPaperRules(ctx.db)).find((r) => r.kind === 'rc');
    if (!rule) throw new Error('no rc rule');
    const put = (b: unknown) => call('/paper-rules/rc', manager, { method: 'PUT', body: JSON.stringify(b) });
    expect(
      (await put({ leadDays: [10, 20], commercialOnly: false, expectedVersion: rule.version })).status,
    ).toBe(400);
    expect(
      (await put({ leadDays: [10, 10], commercialOnly: false, expectedVersion: rule.version })).status,
    ).toBe(400);
    expect((await put({ leadDays: [], commercialOnly: false, expectedVersion: rule.version })).status).toBe(
      400,
    );
    expect(
      (await put({ leadDays: [60, 20, 5], commercialOnly: false, expectedVersion: rule.version })).status,
    ).toBe(200);
    expect(
      (await put({ leadDays: [60, 20, 5], commercialOnly: false, expectedVersion: rule.version })).status,
    ).toBe(409);
    expect((await call('/paper-rules', await person('ops_manager'))).status).toBe(403);
  });

  it('the review roles read the queues; the catalogue manager, finance, city managers and customers cannot', async () => {
    for (const role of ['super_admin', 'support_agent', 'ops_manager'] as const) {
      const h = await person(role);
      const flags = await call('/flags', h);
      expect(flags.status, role).toBe(200);
      expect(await flags.json()).toEqual({ items: [], nextCursor: null });
      expect((await call('/odometer-reviews?status=resolved', h)).status, role).toBe(200);
    }
    for (const role of ['catalogue_manager', 'finance', 'city_manager', null] as const) {
      const h = await person(role);
      expect((await call('/flags', h)).status, String(role)).toBe(403);
      expect((await call('/odometer-reviews', h)).status, String(role)).toBe(403);
      expect(
        (
          await call('/flags/00000000-0000-7000-8000-000000000000/resolve', h, {
            method: 'POST',
            body: JSON.stringify({ action: 'keep', reason: 'verified', expectedVersion: 1 }),
          })
        ).status,
        String(role),
      ).toBe(403);
    }
    expect((await call('/flags', undefined)).status).toBe(401);
  });

  it('decisions on unknown ids are 404, a bad body is 400, and an invalid cursor is refused', async () => {
    const h = await person('ops_manager');
    const id = '00000000-0000-7000-8000-000000000000';
    expect(
      (
        await call(`/flags/${id}/resolve`, h, {
          method: 'POST',
          body: JSON.stringify({ action: 'keep', reason: 'verified', expectedVersion: 1 }),
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(`/flags/${id}/resolve`, h, {
          method: 'POST',
          body: JSON.stringify({ action: 'delete', reason: 'verified', expectedVersion: 1 }),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call(`/odometer-reviews/${id}`, h, {
          method: 'POST',
          body: JSON.stringify({ decision: 'void', reason: 'other' }),
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(`/odometer-reviews/${id}`, h, {
          method: 'POST',
          body: JSON.stringify({ decision: 'void', reason: 'other', extra: 1 }),
        })
      ).status,
    ).toBe(400);
    expect((await call('/flags?cursor=not-a-cursor', h)).status).toBe(422);
  });
});
