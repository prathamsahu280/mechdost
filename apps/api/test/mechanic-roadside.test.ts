/**
 * The individual mechanic's roadside routes (founder 2026-12-10, spec 22 "Responder kinds"). Role leak: anonymous 401;
 * a customer, a workshop owner and a mechanic whose application is not approved all get 403 from every route; a mechanic
 * sees only their own application (another mechanic's id is 404); the profile needs the admin switch; towing and a
 * location are not part of the body (400, strict); the staff offer takes exactly one responder; the staff switch-off is
 * scoped to the staff member's cities, needs a reason and a current version, and writes an audit row.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from '@mechdost/db/testing';
import { ensureUser, grantRole, syncRbacCatalogue } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { bearer, buildApp, type ErrorJson } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
let n = 0;
let raipur = '';
let bhilai = '';

interface Person {
  userId: string;
  headers: Record<string, string>;
}

async function login(role: string | null, cityId: string | null = null): Promise<Person> {
  n += 1;
  const uid = `mech-rsa-${String(n)}-${randomUUID().slice(0, 6)}`;
  const phone = `+9196${String(50_000_000 + n).slice(-8)}`;
  const token = ctx.verifier.add(`token-mech-rsa-${uid}`, {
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
  if (role) await grantRole(ctx.db, { userId: user.id, role, cityId, grantedBy: null });
  return { headers: { ...bearer(token), 'Content-Type': 'application/json' }, userId: user.id };
}

async function mechanic(status = 'approved'): Promise<Person & { appId: string; code: string }> {
  const p = await login(null);
  const code = `PA-RPR-2026-R${String(n).padStart(5, '0')}`;
  const [a] = await ctx.db
    .insert(s.partnerApplications)
    .values({
      code,
      kind: 'mechanic',
      name: 'Raju Sahu',
      phone: `+9196${String(60_000_000 + n).slice(-8)}`,
      pincode: '492001',
      status,
      applicantUserId: p.userId,
      applicantClaimedAt: new Date(),
      consentAt: new Date(),
    })
    .returning();
  return { ...p, appId: a!.id, code };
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

const PROFILE = {
  enabled: true,
  availableNow: true,
  vehicleTypes: ['2W'],
  problemTypes: ['dead_battery', 'unknown'],
  version: 0,
};
const setSwitch = async (on: boolean) => {
  await ctx.db.delete(s.settings).where(eq(s.settings.key, 'roadside.mechanics_enabled'));
  await ctx.db.insert(s.settings).values({ cityId: null, key: 'roadside.mechanics_enabled', value: on });
};

beforeAll(async () => {
  ctx = await buildApp();
  await syncRbacCatalogue(ctx.db);
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  const [a] = await ctx.db
    .insert(s.cities)
    .values({ stateId: state!.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' })
    .returning();
  const [b] = await ctx.db
    .insert(s.cities)
    .values({ stateId: state!.id, code: 'BHI', slug: 'bhilai', name: 'Bhilai', status: 'live' })
    .returning();
  raipur = a!.id;
  bhilai = b!.id;
  await ctx.db
    .insert(s.pincodes)
    .values({ pincode: '492001', stateId: state!.id, cityId: raipur, centroid: { lng: 81.64, lat: 21.227 } });
});

describe('role leak', () => {
  it('refuses anonymous callers (401) and anyone without an approved mechanic application (403)', async () => {
    expect((await call(null, 'GET', '/mechanic/roadside')).status).toBe(401);
    const customer = await login(null);
    const owner = await login('finance');
    const pending = await mechanic('new');
    for (const who of [customer, owner, pending]) {
      expect((await call(who, 'GET', '/mechanic/roadside')).status).toBe(403);
      expect((await call(who, 'POST', '/mechanic/roadside/requests/RSA-RPR-2026-ABCDEF/accept')).status).toBe(
        403,
      );
    }
    expect((await call(customer, 'PUT', `/mechanic/roadside/profile/${pending.appId}`, PROFILE)).status).toBe(
      403,
    );
  });
});

describe("the mechanic's own page", () => {
  it("needs the admin switch to save, then saves with a version check, and keeps another mechanic's id out (404)", async () => {
    const m = await mechanic();
    const other = await mechanic();
    await setSwitch(false);
    const off = await call(m, 'PUT', `/mechanic/roadside/profile/${m.appId}`, PROFILE);
    expect(off.status).toBe(422);
    expect(off.body.error?.code).toBe('ROADSIDE_MECHANICS_OFF');
    await setSwitch(true);
    const view = await call(m, 'GET', '/mechanic/roadside');
    expect(view.status).toBe(200);
    expect(view.body).toMatchObject({ offers: [], jobs: [] });
    expect((view.body.profiles as { switchedOn: boolean }[])[0]!.switchedOn).toBe(true);
    expect((await call(m, 'PUT', `/mechanic/roadside/profile/${m.appId}`, PROFILE)).status).toBe(200);
    expect((await call(m, 'PUT', `/mechanic/roadside/profile/${m.appId}`, PROFILE)).status).toBe(409);
    expect((await call(m, 'PUT', `/mechanic/roadside/profile/${other.appId}`, PROFILE)).status).toBe(404);
    // No towing and no location in the body.
    expect(
      (
        await call(m, 'PUT', `/mechanic/roadside/profile/${m.appId}`, {
          ...PROFILE,
          version: 1,
          problemTypes: ['needs_towing'],
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call(m, 'PUT', `/mechanic/roadside/profile/${m.appId}`, {
          ...PROFILE,
          version: 1,
          lat: 21.2,
          lng: 81.6,
        })
      ).status,
    ).toBe(400);
    // An offer or job that is not theirs is 404, never a hint that it exists.
    expect((await call(m, 'POST', '/mechanic/roadside/requests/RSA-RPR-2026-ABCDEF/accept')).status).toBe(
      404,
    );
  });
});

describe('staff', () => {
  it('sends an offer to exactly one responder and switches a mechanic off only with a reason, a version and city scope', async () => {
    await setSwitch(true);
    const m = await mechanic();
    await call(m, 'PUT', `/mechanic/roadside/profile/${m.appId}`, PROFILE);
    const ops = await login('city_manager', raipur);
    const bhilaiOps = await login('city_manager', bhilai);
    const customer = await login(null);
    const both = await call(ops, 'POST', '/admin/roadside/requests/RSA-RPR-2026-ABCDEF/offer', {
      workshopId: randomUUID(),
      mechanicId: m.appId,
      expectedVersion: 1,
    });
    expect(both.status).toBe(400);
    const none = await call(ops, 'POST', '/admin/roadside/requests/RSA-RPR-2026-ABCDEF/offer', {
      expectedVersion: 1,
    });
    expect(none.status).toBe(400);
    expect((await call(customer, 'GET', '/admin/mechanics/roadside')).status).toBe(403);
    const listed = await call(ops, 'GET', '/admin/mechanics/roadside');
    expect(listed.status).toBe(200);
    const profiles = listed.body.profiles as Record<string, { enabled: boolean; version: number }>;
    expect(profiles[m.code]).toMatchObject({ enabled: true });
    const path = `/admin/mechanics/${m.code}/roadside-off`;
    const version = profiles[m.code]!.version;
    expect((await call(ops, 'POST', path, { reason: 'x', expectedVersion: version })).status).toBe(400);
    expect(
      (await call(bhilaiOps, 'POST', path, { reason: 'Customer complaint', expectedVersion: version }))
        .status,
    ).toBe(404);
    expect(
      (await call(customer, 'POST', path, { reason: 'Customer complaint', expectedVersion: version })).status,
    ).toBe(403);
    expect(
      (await call(ops, 'POST', path, { reason: 'Customer complaint', expectedVersion: version + 3 })).status,
    ).toBe(409);
    expect(
      (await call(ops, 'POST', path, { reason: 'Customer complaint', expectedVersion: version })).status,
    ).toBe(200);
    const audit = await ctx.db
      .select()
      .from(s.auditLog)
      .where(eq(s.auditLog.action, 'staff.mechanic_rsa_switched_off'));
    expect(audit.some((a) => a.entityId === m.appId && a.actorUserId === ops.userId)).toBe(true);
    const after = await call(m, 'GET', '/mechanic/roadside');
    expect((after.body.profiles as { enabled: boolean }[])[0]!.enabled).toBe(false);
  });
});
