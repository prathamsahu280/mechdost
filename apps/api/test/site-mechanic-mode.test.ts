/**
 * Mechanic mode (founder 2026-12-08, PROPOSED; spec 23 § 4c): the public `GET /v1/site/mechanic-mode` answers the
 * admin's master switch (default off) and the landing after sign-in (default the network); saving either refreshes the
 * website's `site-layout` cache tag; a city value is refused (global only).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureUser, grantRole } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import type { WebTag } from '../src/revalidate';
import { bearer, buildApp } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
const refreshed: WebTag[][] = [];

beforeAll(async () => {
  ctx = await buildApp({
    revalidate: (tags) => {
      refreshed.push([...tags]);
      return Promise.resolve();
    },
  });
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  if (!state) throw new Error('state not created');
  await ctx.db
    .insert(s.cities)
    .values({ stateId: state.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' });
});

let adminHeaders: Record<string, string> | null = null;
async function admin() {
  adminHeaders ??= await makeAdmin();
  return adminHeaders;
}

async function makeAdmin() {
  const phone = '+919844445601';
  const token = ctx.verifier.add('token-site-mx-admin-0001', {
    firebaseUid: 'mx-01',
    phone,
    email: 'mx-01@example.com',
    emailVerified: true,
  });
  const user = await ensureUser(ctx.db, {
    firebaseUid: 'mx-01',
    phone,
    email: 'mx-01@example.com',
    emailVerified: true,
  });
  await grantRole(ctx.db, { userId: user.id, role: 'super_admin', cityId: null, grantedBy: null });
  return { ...bearer(token), 'content-type': 'application/json' };
}

describe('site mechanic mode', () => {
  it('is on by default, lands on the site home, public and cacheable', async () => {
    const res = await ctx.app.request('/v1/site/mechanic-mode');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('public');
    expect(await res.json()).toEqual({ enabled: true, landing: 'home', roadside: false });
  });

  it('the admin turns it off and picks the network landing; each save refreshes the website cache', async () => {
    const headers = await admin();
    const on = await ctx.app.request('/v1/admin/settings/site.mechanic_mode', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ city: null, value: false, version: null }),
    });
    expect(on.status).toBe(200);
    expect(refreshed.at(-1)).toEqual(['site-layout']);
    refreshed.length = 0;
    const network = await ctx.app.request('/v1/admin/settings/auth.mechanic_landing_network', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ city: null, value: true, version: null }),
    });
    expect(network.status).toBe(200);
    expect(refreshed.at(-1)).toEqual(['site-layout']);
    expect(await (await ctx.app.request('/v1/site/mechanic-mode')).json()).toEqual({
      enabled: false,
      landing: 'network',
      roadside: false,
    });
    // The roadside switch for mechanics feeds the Roadside jobs entries and refreshes the same cache tag.
    refreshed.length = 0;
    const rsa = await ctx.app.request('/v1/admin/settings/roadside.mechanics_enabled', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ city: null, value: true, version: null }),
    });
    expect(rsa.status).toBe(200);
    expect(refreshed.at(-1)).toEqual(['site-layout']);
    expect(
      ((await (await ctx.app.request('/v1/site/mechanic-mode')).json()) as { roadside: boolean }).roadside,
    ).toBe(true);
  });

  it('refuses a city value (global only)', async () => {
    const headers = await admin();
    const res = await ctx.app.request('/v1/admin/settings/site.mechanic_mode', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ city: 'RPR', value: true, version: null }),
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});
