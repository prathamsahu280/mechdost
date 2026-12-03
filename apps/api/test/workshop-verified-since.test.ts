/**
 * "Verified since {year}" over HTTP (decision 2026-12-03): the public workshop page and the nearby search carry the IST
 * year MechDost verified the location; the admin switch `workshops.verified_since_chip` (global, on by default) turns it
 * off site-wide by sending null.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createWorkshop, ensureUser } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { buildApp } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
const SLUG = 'vs-verified-garage';
const istYear = Number(
  new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', year: 'numeric' }).format(new Date()),
);

interface Ws {
  slug: string;
  verifiedSinceYear: number | null;
}

beforeAll(async () => {
  ctx = await buildApp();
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  const [raipur] = await ctx.db
    .insert(s.cities)
    .values({ stateId: state!.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' })
    .returning();
  await ctx.db.insert(s.pincodes).values({
    pincode: '492001',
    stateId: state!.id,
    cityId: raipur!.id,
    centroid: { lng: 81.63, lat: 21.25 },
  });
  const staff = await ensureUser(ctx.db, {
    firebaseUid: 'vs-admin',
    phone: '+919855555801',
    email: 'vs-admin@example.com',
    emailVerified: true,
  });
  await createWorkshop(ctx.db, {
    scope: { all: true },
    approveScope: { all: true },
    staffUserId: staff.id,
    workshop: {
      slug: SLUG,
      name: 'Verified Garage',
      nameHi: 'वेरिफ़ाइड गैराज',
      addressLine: 'GE Road',
      addressLineHi: 'जीई रोड',
      area: 'Shankar Nagar',
      areaHi: 'शंकर नगर',
      pincode: '492001',
      lat: 21.25,
      lng: 81.63,
      phone: '+919811199999',
      vehicleTypes: ['2W'],
      evBasic: false,
      pickup: false,
      hours: { open: '09:00', close: '19:00', days: [1, 2, 3] },
      gstin: null,
      locationVerified: true,
      published: true,
      menu: [],
    },
  });
});

const page = async () => (await (await ctx.app.request(`/v1/workshops/${SLUG}`)).json()) as Ws;
const nearby = async () =>
  ((await (await ctx.app.request('/v1/workshops?pincode=492001')).json()) as { workshops: Ws[] }).workshops;

describe('Verified since (API)', () => {
  it('carries the IST year of the verification on the page and in the nearby list', async () => {
    expect((await page()).verifiedSinceYear).toBe(istYear);
    expect((await nearby()).find((w) => w.slug === SLUG)?.verifiedSinceYear).toBe(istYear);
  });

  it('sends null everywhere while the admin switch is off, and the year again when it is on', async () => {
    await ctx.db
      .insert(s.settings)
      .values({ key: 'workshops.verified_since_chip', cityId: null, value: false });
    expect((await page()).verifiedSinceYear).toBeNull();
    expect((await nearby()).every((w) => w.verifiedSinceYear === null)).toBe(true);
    await ctx.db
      .insert(s.settings)
      .values({ key: 'workshops.verified_since_chip', cityId: null, value: true })
      .onConflictDoUpdate({ target: [s.settings.cityId, s.settings.key], set: { value: true } });
    expect((await page()).verifiedSinceYear).toBe(istYear);
  });
});
