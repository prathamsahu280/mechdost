/**
 * Admin → Partners → Mechanics on the API (audit batch B 2026-12-02): list with standing and history, pause / suspend /
 * resume with a reason. Role leak: anonymous 401; a role without partners:read 403; finance reads but cannot change
 * (403); a city manager of another city sees nothing and gets 404 on a change; a stale version 409.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from '@mechdost/db/testing';
import {
  approveMechanicApplication,
  ensureUser,
  grantRole,
  submitMechanicApplication,
  syncRbacCatalogue,
} from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { AdminMechanicList } from '@mechdost/shared/admin-partners-api';
import { bearer, buildApp, type ErrorJson } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
let n = 0;
let raipur = '';
let bhilai = '';
let code = '';

async function login(role: string | null, cityId: string | null = null) {
  n += 1;
  const uid = `mech-adm-${String(n)}-${randomUUID().slice(0, 6)}`;
  const phone = `+9196${String(40_000_000 + n).slice(-8)}`;
  const token = ctx.verifier.add(`token-admin-mechanics-${uid}`, {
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

const get = (headers: Record<string, string>) => ctx.app.request('/v1/admin/mechanics', { headers });
const post = (headers: Record<string, string>, body: unknown) =>
  ctx.app.request(`/v1/admin/mechanics/${code}/standing`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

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
  const mech = await login(null);
  const staff = await login('super_admin');
  const r = await submitMechanicApplication(ctx.db, {
    userId: mech.userId,
    name: 'Raju Sahu',
    pincode: '492001',
    specialities: ['two_wheeler'],
    yearsClaimed: 5,
    serviceRadiusKm: 5,
    note: 'Gudhiyari side.',
  });
  await approveMechanicApplication(ctx.db, {
    scope: { all: true },
    code: r.code,
    expectedVersion: 1,
    staffUserId: staff.userId,
  });
  code = r.code;
});

describe('admin mechanics', () => {
  it('lists the mechanic for ops and finance; 401 anonymous; 403 without partners:read', async () => {
    const ops = await login('ops_manager');
    const res = await get(ops.headers);
    expect(res.status).toBe(200);
    const body = AdminMechanicList.parse(await res.json());
    expect(body.mechanics.map((m) => m.code)).toContain(code);
    expect((await get((await login('finance')).headers)).status).toBe(200);
    expect((await ctx.app.request('/v1/admin/mechanics')).status).toBe(401);
    expect((await get((await login('marketing')).headers)).status).toBe(403);
  });

  it('a city manager of another city sees none and cannot change it (404)', async () => {
    const cm = await login('city_manager', bhilai);
    const body = AdminMechanicList.parse(await (await get(cm.headers)).json());
    expect(body.mechanics).toEqual([]);
    const res = await post(cm.headers, {
      to: 'paused',
      reasonCode: 'partner_request',
      reason: 'Asked for a short break',
      version: 2,
    });
    expect(res.status).toBe(404);
  });

  it('finance (read only) is refused a change (403)', async () => {
    const res = await post((await login('finance')).headers, {
      to: 'paused',
      reasonCode: 'partner_request',
      reason: 'Asked for a short break',
      version: 2,
    });
    expect(res.status).toBe(403);
  });

  it('the city manager of its city suspends with a reason, history shows it; a stale version is 409', async () => {
    const cm = await login('city_manager', raipur);
    const [row] = await ctx.db
      .select({ v: s.partnerApplications.version })
      .from(s.partnerApplications)
      .where(eq(s.partnerApplications.code, code));
    const ok = await post(cm.headers, {
      to: 'suspended',
      reasonCode: 'quality_complaints',
      reason: 'Customers complained about the work',
      version: row!.v,
    });
    expect(ok.status).toBe(200);
    const stale = await post(cm.headers, {
      to: 'approved',
      reasonCode: 'issue_resolved',
      reason: 'All sorted out now',
      version: row!.v,
    });
    expect(stale.status).toBe(409);
    expect(((await stale.json()) as ErrorJson).error.code).toBe('STALE_VERSION');
    const listed = AdminMechanicList.parse(await (await get(cm.headers)).json()).mechanics.find(
      (m) => m.code === code,
    );
    expect(listed?.standing).toBe('suspended');
    expect(listed?.history[0]).toMatchObject({
      from: 'approved',
      to: 'suspended',
      reasonCode: 'quality_complaints',
    });
  });

  it('refuses a bad body (400) before anything is written', async () => {
    const ops = await login('ops_manager');
    expect(
      (await post(ops.headers, { to: 'paused', reasonCode: 'pause_ended', reason: 'x', version: 1 })).status,
    ).toBe(400);
  });
});
