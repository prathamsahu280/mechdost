/**
 * Site-wide motion switches (decision 2026-12-04, founder picks 5B and 6B; `@mechdost/shared/motion-switches`): the
 * public `GET /v1/site/motion` answers every switch (default on), the admin turns one off through the settings
 * registry, and that save refreshes the website's `site-layout` cache tag.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureUser, grantRole } from '@mechdost/db/repo';
import { DEFAULT_MOTION_SWITCHES } from '@mechdost/shared/motion-switches';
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
  const phone = '+919844445501';
  const token = ctx.verifier.add('token-site-motion-admin-0001', {
    firebaseUid: 'motion-01',
    phone,
    email: 'motion-01@example.com',
    emailVerified: true,
  });
  const user = await ensureUser(ctx.db, {
    firebaseUid: 'motion-01',
    phone,
    email: 'motion-01@example.com',
    emailVerified: true,
  });
  await grantRole(ctx.db, { userId: user.id, role: 'super_admin', cityId: null, grantedBy: null });
  return { ...bearer(token), 'content-type': 'application/json' };
}

describe('site motion switches', () => {
  it('are all on by default, public and cacheable', async () => {
    const res = await ctx.app.request('/v1/site/motion');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('public');
    expect(await res.json()).toEqual({ switches: DEFAULT_MOTION_SWITCHES });
    expect(DEFAULT_MOTION_SWITCHES.addToCartFlight).toBe(true);
    expect(DEFAULT_MOTION_SWITCHES.cartCountBump).toBe(true);
    expect(DEFAULT_MOTION_SWITCHES.saveTick).toBe(false); // founder 2026-12-10
  });

  it('an admin switch turns one off, refreshes the website cache, and on again', async () => {
    const headers = await admin();
    const off = await ctx.app.request('/v1/admin/settings/motion.account_menu_grow', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ city: null, value: false, version: null }),
    });
    expect(off.status).toBe(200);
    expect(refreshed.at(-1)).toEqual(['site-layout']);
    expect(await (await ctx.app.request('/v1/site/motion')).json()).toEqual({
      switches: { ...DEFAULT_MOTION_SWITCHES, accountMenuGrow: false },
    });

    const { version } = (await off.json()) as { version: number };
    const on = await ctx.app.request('/v1/admin/settings/motion.account_menu_grow', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ city: null, value: true, version }),
    });
    expect(on.status).toBe(200);
    expect(await (await ctx.app.request('/v1/site/motion')).json()).toEqual({
      switches: DEFAULT_MOTION_SWITCHES,
    });
  });

  it('a small-touch switch with its own key name (4A ui.save_tick_animation, off by default) works the same way', async () => {
    const headers = await admin();
    const on = await ctx.app.request('/v1/admin/settings/ui.save_tick_animation', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ city: null, value: true, version: null }),
    });
    expect(on.status).toBe(200);
    expect(refreshed.at(-1)).toEqual(['site-layout']);
    expect(await (await ctx.app.request('/v1/site/motion')).json()).toEqual({
      switches: { ...DEFAULT_MOTION_SWITCHES, saveTick: true },
    });
    const { version } = (await on.json()) as { version: number };
    const off = await ctx.app.request('/v1/admin/settings/ui.save_tick_animation', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ city: null, value: false, version }),
    });
    expect(off.status).toBe(200);
    expect(await (await ctx.app.request('/v1/site/motion')).json()).toEqual({
      switches: DEFAULT_MOTION_SWITCHES,
    });
  });

  it('the add-to-cart flight keeps its catalogue key and refreshes the website cache too', async () => {
    const headers = await admin();
    const off = await ctx.app.request('/v1/admin/settings/catalogue.add_to_cart_animation', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ city: null, value: false, version: null }),
    });
    expect(off.status).toBe(200);
    expect(refreshed.at(-1)).toEqual(['site-layout']);
    expect(await (await ctx.app.request('/v1/site/motion')).json()).toEqual({
      switches: { ...DEFAULT_MOTION_SWITCHES, addToCartFlight: false },
    });
    const { version } = (await off.json()) as { version: number };
    const on = await ctx.app.request('/v1/admin/settings/catalogue.add_to_cart_animation', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ city: null, value: true, version }),
    });
    expect(on.status).toBe(200);
  });

  it('a motion switch is global only: a city override is refused', async () => {
    const headers = await admin();
    const res = await ctx.app.request('/v1/admin/settings/motion.wrong_code_shake', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ city: 'RPR', value: false, version: null }),
    });
    expect(res.status).toBe(422);
  });

  it('saving another setting does not refresh the website cache', async () => {
    const headers = await admin();
    const before = refreshed.length;
    const res = await ctx.app.request('/v1/admin/settings/orders.acceptance_timeout_min', {
      method: 'PUT',
      headers,
      body: JSON.stringify({ city: null, value: 20, version: null }),
    });
    expect(res.status).toBe(200);
    expect(refreshed.length).toBe(before);
  });
});

describe('where the first order offer is shown (founder 2026-12-25; `@mechdost/shared/offer-spots`)', () => {
  const spots = async () =>
    ((await (await ctx.app.request('/v1/offers?city=RPR')).json()) as { spots: unknown }).spots;

  it('travels with the public offers list: on by default, off with the switch, and the website hears of it', async () => {
    expect(await spots()).toEqual({ shop: true, cart: true });
    refreshed.length = 0;
    const off = await ctx.app.request('/v1/admin/settings/catalogue.offer_in_cart', {
      method: 'PUT',
      headers: await admin(),
      body: JSON.stringify({ city: null, value: false, version: null }),
    });
    expect(off.status).toBe(200);
    expect(await spots()).toEqual({ shop: true, cart: false });
    expect(refreshed).toContainEqual(['catalogue']);
  });
});
