/**
 * Support hours shown to customers (founder 2026-12-20): the public `GET /v1/site/support-hours` answers the admin's two
 * settings (default 9:00 to 21:00 IST); saving either refreshes the website's `site-layout` cache tag.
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
  const phone = '+919844445602';
  const token = ctx.verifier.add('token-site-sh-admin-0001', {
    firebaseUid: 'sh-01',
    phone,
    email: 'sh-01@example.com',
    emailVerified: true,
  });
  const user = await ensureUser(ctx.db, {
    firebaseUid: 'sh-01',
    phone,
    email: 'sh-01@example.com',
    emailVerified: true,
  });
  await grantRole(ctx.db, { userId: user.id, role: 'super_admin', cityId: null, grantedBy: null });
  return { ...bearer(token), 'content-type': 'application/json' };
}

describe('site support hours', () => {
  it('is 9 am to 9 pm by default, public and cacheable', async () => {
    const res = await ctx.app.request('/v1/site/support-hours');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('public');
    expect(await res.json()).toEqual({ startMinute: 540, endMinute: 1260 });
  });

  it('the admin changes the hours; each save refreshes the website cache', async () => {
    const headers = await admin();
    const start = await ctx.app.request('/v1/admin/settings/support.hours_start_minute', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ city: null, value: 600, version: null }),
    });
    expect(start.status).toBe(200);
    expect(refreshed.at(-1)).toEqual(['site-layout']);
    expect(await (await ctx.app.request('/v1/site/support-hours')).json()).toEqual({
      startMinute: 600,
      endMinute: 1260,
    });
  });
});
