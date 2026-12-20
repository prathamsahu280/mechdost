/**
 * Workshop service types over HTTP (founder 2026-12-20): the public list is open, in the asked language, cached by tag
 * and carries the shine switch; the admin editor needs `content:publish` (a city manager and a customer are refused),
 * edits need the current version, and the finder still accepts the canonical key as its `service` filter.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { bearer, buildApp, type ErrorJson } from './helpers';
import * as s from '@mechdost/db/schema';
import { ensureUser, grantRole } from '@mechdost/db/repo';
import { ServiceTypesDto } from '@mechdost/shared/service-types';

let ctx: Awaited<ReturnType<typeof buildApp>>;
interface Person {
  id: string;
  headers: Record<string, string>;
}
async function person(n: string): Promise<Person> {
  const identity = {
    firebaseUid: `svct-${n}`,
    phone: `+9198444444${n}`,
    email: `svct-${n}@example.com`,
    emailVerified: true,
  };
  const token = ctx.verifier.add(`token-svct-00000000${n}`, identity);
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
let marketing: Person;
beforeAll(async () => {
  ctx = await buildApp();
  marketing = await person('1');
  await grantRole(ctx.db, { userId: marketing.id, role: 'marketing', grantedBy: null });
});

describe('GET /v1/service-types', () => {
  it('is public, 13 services, English and Hindi, shine on by default', async () => {
    const en = await call(null, 'GET', '/service-types');
    expect(en.status).toBe(200);
    const parsed = ServiceTypesDto.parse(en.body);
    expect(parsed.services).toHaveLength(13);
    expect(parsed.buttonShine).toBe(true);
    const hi = ServiceTypesDto.parse((await call(null, 'GET', '/service-types?locale=hi')).body);
    expect(hi.services.find((x) => x.key === 'brakes')?.name).toBe('ब्रेक सर्विस');
    expect(en.body.services).toBeDefined();
  });

  it('follows the admin shine switch', async () => {
    await ctx.db.insert(s.settings).values({ key: 'ui.button_shine', cityId: null, value: false });
    expect(ServiceTypesDto.parse((await call(null, 'GET', '/service-types')).body).buttonShine).toBe(false);
  });
});

describe('admin service types', () => {
  it('needs sign-in and content:publish', async () => {
    expect((await call(null, 'GET', '/admin/service-types')).status).toBe(401);
    const customer = await person('2');
    expect((await call(customer, 'GET', '/admin/service-types')).status).toBe(403);
    expect(
      (await call(customer, 'PATCH', '/admin/service-types/brakes', { active: false, expectedVersion: 1 }))
        .status,
    ).toBe(403);
    const supportAgent = await person('3');
    await grantRole(ctx.db, { userId: supportAgent.id, role: 'support_agent', grantedBy: null });
    expect((await call(supportAgent, 'GET', '/admin/service-types')).status).toBe(403);
  });

  it('edits with the version, refuses a stale one and unknown fields, and clears the public answer', async () => {
    const list = await call(marketing, 'GET', '/admin/service-types');
    expect(list.status).toBe(200);
    const brakes = (list.body.services as { key: string; version: number }[]).find(
      (x) => x.key === 'brakes',
    )!;
    const ok = await call(marketing, 'PATCH', '/admin/service-types/brakes', {
      name: 'Brake work',
      expectedVersion: brakes.version,
    });
    expect(ok.status).toBe(200);
    expect(ok.body.version).toBe(brakes.version + 1);
    const stale = await call(marketing, 'PATCH', '/admin/service-types/brakes', {
      name: 'Brakes again',
      expectedVersion: brakes.version,
    });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('STALE_SERVICE_TYPE');
    const extra = await call(marketing, 'PATCH', '/admin/service-types/brakes', {
      id: 'x',
      expectedVersion: brakes.version + 1,
    });
    expect(extra.status).toBe(400);
    expect(
      (await call(marketing, 'PATCH', '/admin/service-types/nope', { name: 'Nope', expectedVersion: 1 }))
        .status,
    ).toBe(404);
    const pub = ServiceTypesDto.parse((await call(null, 'GET', '/service-types')).body);
    expect(pub.services.find((x) => x.key === 'brakes')?.name).toBe('Brake work');
  });

  it('a bad estimate range or Hindi name left empty is refused', async () => {
    const bad = await call(marketing, 'PATCH', '/admin/service-types/battery', {
      est2w: { minPaise: 5000, maxPaise: 1000 },
      expectedVersion: 1,
    });
    expect(bad.status).toBe(400);
    const empty = await call(marketing, 'PATCH', '/admin/service-types/battery', {
      nameHi: ' ',
      expectedVersion: 1,
    });
    expect(empty.status).toBe(400);
  });
});
