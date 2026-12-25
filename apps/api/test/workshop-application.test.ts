/**
 * Workshop applications over HTTP (founder 2026-12-17, Q111: the form is on the page, not a WhatsApp hand-off): the
 * signed-in application, the status read, the admin approval that creates exactly one unpublished workshop and makes the
 * applicant its owner, the reject path, and the role-leak and abuse checks.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { eq, TEST_KEYRING } from '@mechdost/db/testing';
import { ensureUser, grantRole, syncRbacCatalogue } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { MyWorkshopApplicationSchema } from '@mechdost/shared/partners';
import { bearer, buildApp, type ErrorJson } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
let n = 0;
let raipur = '';
let bhilai = '';

type Headers = Record<string, string>;

async function login(role: string | null = null, cityId: string | null = null, verifiedPhone = true) {
  n += 1;
  const uid = `ws-apply-${String(n)}-${randomUUID().slice(0, 6)}`;
  const phone = `+9195${String(30_000_000 + n).slice(-8)}`;
  const identity = {
    firebaseUid: uid,
    phone: verifiedPhone ? phone : null,
    email: `${uid}@example.com`,
    emailVerified: true,
  };
  const token = ctx.verifier.add(`token-ws-apply-${uid}`, identity);
  const user = await ensureUser(ctx.db, identity);
  if (role) await grantRole(ctx.db, { userId: user.id, role, cityId, grantedBy: null });
  return {
    headers: { ...bearer(token), 'Content-Type': 'application/json' } as Headers,
    userId: user.id,
    phone,
  };
}

const FORM = {
  name: 'Raju Sahu',
  business: 'Sahu Auto Works',
  pincode: '492001',
  addressLine: 'Shop 7, Pachpedi Naka Road, Tikrapara',
  landmark: 'Opposite the petrol pump',
  location: { lat: 21.2335, lng: 81.6612, accuracyM: 12, source: 'gps' },
  applicantRole: 'owner',
  vehicles: ['2W', 'EV'],
  details: 'Two-wheeler service and repair, twelve years in Raipur.',
  consent: true,
};

const apply = async (headers: Headers, body: unknown = FORM) => {
  const res = await ctx.app.request('/v1/me/workshop-application', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const text = await res.text();
  return {
    status: res.status,
    body: (text ? JSON.parse(text) : null) as Record<string, unknown> & ErrorJson,
  };
};
const mine = (headers: Headers) => ctx.app.request('/v1/me/workshop-application', { headers });
const admin = (headers: Headers, code: string, action: 'approve-workshop' | 'reject', body: unknown) =>
  ctx.app.request(`/v1/admin/partner-applications/${code}/${action}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
const detail = (headers: Headers, code: string) =>
  ctx.app.request(`/v1/admin/partner-applications/${code}`, { headers });

beforeAll(async () => {
  ctx = await buildApp({ keyring: TEST_KEYRING });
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
  await ctx.db.insert(s.pincodes).values([
    { pincode: '492001', stateId: state!.id, cityId: raipur, centroid: { lng: 81.64, lat: 21.227 } },
    { pincode: '492009', stateId: state!.id, cityId: raipur, centroid: null },
  ]);
});

describe('POST /v1/me/workshop-application', () => {
  it('401 without a token', async () => {
    const res = await ctx.app.request('/v1/me/workshop-application', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(FORM),
    });
    expect(res.status).toBe(401);
    expect((await ctx.app.request('/v1/me/workshop-application')).status).toBe(401);
  });

  it('accepts the form: a PA- reference and a new application; the status read returns it', async () => {
    const who = await login();
    const r = await apply(who.headers);
    expect(r.status).toBe(201);
    expect(r.body.code).toMatch(/^PA-RPR-\d{4}-[0-9A-Z]{6}$/);
    expect(r.body.status).toBe('new');
    const read = MyWorkshopApplicationSchema.parse(await (await mine(who.headers)).json());
    expect(read.application).toMatchObject({ code: r.body.code, status: 'new' });
    expect(read.labourPromiseDays).toBeNull();
  });

  it('the status read of another account never shows it', async () => {
    const a = await login();
    await apply(a.headers);
    const other = MyWorkshopApplicationSchema.parse(await (await mine((await login()).headers)).json());
    expect(other.application).toBeNull();
  });

  it('refuses a typed phone, unknown fields, no consent and short details (400, nothing stored)', async () => {
    const who = await login();
    for (const bad of [
      { ...FORM, phone: '9876543210' },
      { ...FORM, kind: 'seller' },
      { ...FORM, consent: false },
      { ...FORM, details: 'short' },
      { ...FORM, vehicles: [] },
      { ...FORM, applicantRole: 'cleaner' },
      { ...FORM, location: { ...FORM.location, source: 'guess' } },
      // Latitude and longitude the wrong way round.
      { ...FORM, location: { ...FORM.location, lat: FORM.location.lng, lng: FORM.location.lat } },
      // Nobody publishes, checks or approves their own workshop by adding a field.
      { ...FORM, published: true },
      { ...FORM, locationVerified: true },
      { ...FORM, status: 'approved' },
    ])
      expect((await apply(who.headers, bad)).status).toBe(400);
    const rows = await ctx.db
      .select()
      .from(s.partnerApplications)
      .where(eq(s.partnerApplications.applicantUserId, who.userId));
    expect(rows).toHaveLength(0);
  });

  it('saves the areas served; a PIN outside Chhattisgarh in the list is 422, more than 30 is 400', async () => {
    const who = await login();
    expect(
      (await apply(who.headers, { ...FORM, servicePincodes: ['492001', '495999', '492001'] })).status,
    ).toBe(201);
    const rows = await ctx.db
      .select()
      .from(s.partnerApplications)
      .where(eq(s.partnerApplications.applicantUserId, who.userId));
    expect(rows[0]?.servicePincodes).toEqual(['492001', '495999']);
    const other = await login();
    const bad = await apply(other.headers, { ...FORM, servicePincodes: ['110001'] });
    expect(bad.status).toBe(422);
    expect(bad.body.error.code).toBe('PINCODE_OUTSIDE_REGION');
    const many = Array.from({ length: 31 }, (_, i) => String(490000 + i));
    expect((await apply(other.headers, { ...FORM, servicePincodes: many })).status).toBe(400);
  });

  it('a Chhattisgarh PIN off the served list is accepted; a PIN outside is 422 and does not use up the day', async () => {
    const other = await login();
    expect((await apply(other.headers, { ...FORM, pincode: '495999' })).status).toBe(201);
    const who = await login();
    const bad = await apply(who.headers, { ...FORM, pincode: '110001' });
    expect(bad.status).toBe(422);
    expect(bad.body.error.code).toBe('PINCODE_OUTSIDE_REGION');
    expect((await apply(who.headers)).status).toBe(201);
  });

  it('a page from before this release sends no address and no place: accepted, and the approval starts at the PIN code', async () => {
    const who = await login();
    const { addressLine: _a, landmark: _l, location: _p, ...old } = FORM;
    const sent = await apply(who.headers, old);
    expect(sent.status).toBe(201);
    const [row] = await ctx.db
      .select()
      .from(s.partnerApplications)
      .where(eq(s.partnerApplications.applicantUserId, who.userId));
    expect(row).toMatchObject({ addressLine: null, location: null, locationSource: null });
    const staff = await login('super_admin');
    const d = (await (await detail(staff.headers, row!.code)).json()) as { version: number };
    const res = await admin(staff.headers, row!.code, 'approve-workshop', { version: d.version });
    expect(res.status).toBe(200);
    const { workshopId } = (await res.json()) as { workshopId: string };
    const [w] = await ctx.db.select().from(s.workshops).where(eq(s.workshops.id, workshopId));
    expect(w).toMatchObject({
      addressLine: `PIN ${FORM.pincode}`,
      published: false,
      locationVerified: false,
    });
  });

  it('a place outside Chhattisgarh is 422 and does not use up the day', async () => {
    const who = await login();
    const bad = await apply(who.headers, { ...FORM, location: { ...FORM.location, lat: 28.61, lng: 77.2 } });
    expect(bad.status).toBe(422);
    expect(bad.body.error.code).toBe('LOCATION_OUTSIDE_REGION');
    expect((await apply(who.headers)).status).toBe(201);
  });

  it('a repeat after an accepted application is refused and makes no second row', async () => {
    const who = await login();
    expect((await apply(who.headers)).status).toBe(201);
    expect([409, 429]).toContain((await apply(who.headers)).status);
    const rows = await ctx.db
      .select()
      .from(s.partnerApplications)
      .where(eq(s.partnerApplications.applicantUserId, who.userId));
    expect(rows).toHaveLength(1);
  });

  it('while the labour promise is on, the status read says so and the tick is required', async () => {
    await ctx.db
      .insert(s.settings)
      .values({ cityId: null, key: 'service.labour_promise_enabled', value: true });
    const who = await login();
    const read = MyWorkshopApplicationSchema.parse(await (await mine(who.headers)).json());
    expect(read.labourPromiseDays).toBe(30);
    const no = await apply(who.headers);
    expect(no.status).toBe(422);
    expect(no.body.error.code).toBe('LABOUR_PROMISE_REQUIRED');
    expect((await apply(who.headers, { ...FORM, labourPromise: true })).status).toBe(201);
    await ctx.db
      .update(s.settings)
      .set({ value: false })
      .where(eq(s.settings.key, 'service.labour_promise_enabled'));
  });
});

describe('admin: approve and reject a workshop application', () => {
  async function applied() {
    const who = await login();
    const r = await apply(who.headers);
    expect(r.status).toBe(201);
    return { who, code: r.body.code as string };
  }

  it('the review queue lists it with the vehicles and the details', async () => {
    const { code } = await applied();
    const staff = await login('super_admin');
    const list = await ctx.app.request('/v1/admin/partner-applications', { headers: staff.headers });
    const items = ((await list.json()) as { items: { code: string; kind: string }[] }).items;
    expect(items.find((i) => i.code === code)?.kind).toBe('garage');
    const d = (await (await detail(staff.headers, code)).json()) as Record<string, unknown>;
    expect(d).toMatchObject({
      applicantRole: 'owner',
      vehicleTypes: ['2W', 'EV'],
      businessName: 'Sahu Auto Works',
    });
    expect(String(d.details)).toContain('Two-wheeler');
  });

  it('approval creates exactly one unpublished workshop, makes the applicant its owner, and a replay is 409', async () => {
    const { who, code } = await applied();
    const staff = await login('super_admin');
    const d = (await (await detail(staff.headers, code)).json()) as { version: number };
    const res = await admin(staff.headers, code, 'approve-workshop', { version: d.version });
    expect(res.status).toBe(200);
    const out = (await res.json()) as { workshopId: string; slug: string };
    const [w] = await ctx.db.select().from(s.workshops).where(eq(s.workshops.id, out.workshopId));
    expect(w).toMatchObject({
      published: false,
      locationVerified: false,
      name: 'Sahu Auto Works',
      addressLine: 'Shop 7, Pachpedi Naka Road, Tikrapara, Opposite the petrol pump',
    });
    const grants = await ctx.db.select().from(s.userRoles).where(eq(s.userRoles.userId, who.userId));
    expect(grants).toHaveLength(1);
    const again = await admin(staff.headers, code, 'approve-workshop', { version: d.version });
    expect(again.status).toBe(409);
    const mineNow = MyWorkshopApplicationSchema.parse(await (await mine(who.headers)).json());
    expect(mineNow.application?.status).toBe('approved');
    expect(
      (await ctx.db.select().from(s.workshops).where(eq(s.workshops.name, 'Sahu Auto Works'))).filter(
        (x) => x.slug === out.slug,
      ),
    ).toHaveLength(1);
  });

  it('reject records a reason code, tells the applicant they may apply again', async () => {
    const { who, code } = await applied();
    const staff = await login('super_admin');
    const d = (await (await detail(staff.headers, code)).json()) as { version: number };
    const bad = await admin(staff.headers, code, 'reject', { version: d.version, reasonCode: 'made_up' });
    expect(bad.status).toBe(400);
    const ok = await admin(staff.headers, code, 'reject', {
      version: d.version,
      reasonCode: 'not_a_business',
      note: 'Add a shop photo',
    });
    expect(ok.status).toBe(200);
    const [row] = await ctx.db
      .select()
      .from(s.partnerApplications)
      .where(eq(s.partnerApplications.code, code));
    expect(row).toMatchObject({ status: 'rejected', reasonCode: 'not_a_business' });
    // The one-a-day limit was spent on the rejected application: the applicant can apply again at once (audit 2026-12-18).
    const again = await apply(who.headers);
    expect(again.status).toBe(201);
    expect(again.body.code).not.toBe(code);
    // A new application is open again: the daily limit is back in force.
    expect([409, 429]).toContain((await apply(who.headers)).status);
  });

  it('role leak: anonymous 401, a customer 403, support or finance 403, a city manager of another city 404', async () => {
    const { code } = await applied();
    const body = { version: 1 };
    const post = (h: Headers) => admin(h, code, 'approve-workshop', body);
    expect(
      (
        await ctx.app.request(`/v1/admin/partner-applications/${code}/approve-workshop`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
      ).status,
    ).toBe(401);
    expect((await post((await login()).headers)).status).toBe(403);
    expect((await post((await login('support_agent')).headers)).status).toBe(403);
    expect((await post((await login('finance')).headers)).status).toBe(403);
    expect((await post((await login('city_manager', bhilai)).headers)).status).toBe(404);
    expect((await detail((await login('city_manager', bhilai)).headers, code)).status).toBe(404);
  });

  it('a PIN with no map centre is a clean 422 and leaves the application waiting', async () => {
    const who = await login();
    const r = await apply(who.headers, { ...FORM, pincode: '492009' });
    // As an application from before the form asked for the place (2026-12-25).
    await ctx.db
      .update(s.partnerApplications)
      .set({ addressLine: null, location: null, locationAccuracyM: null, locationSource: null })
      .where(eq(s.partnerApplications.applicantUserId, who.userId));
    const staff = await login('super_admin');
    const res = await admin(staff.headers, r.body.code as string, 'approve-workshop', { version: 2 });
    expect(res.status).toBe(422);
    expect(((await res.json()) as ErrorJson).error.code).toBe('PINCODE_NO_CENTRE');
  });

  it('only a workshop application is approved here: a mechanic one is 409', async () => {
    const staff = await login('super_admin');
    const [m] = await ctx.db
      .insert(s.partnerApplications)
      .values({
        code: 'PA-RPR-2026-WSMECH',
        kind: 'mechanic',
        name: 'M',
        phone: '+919530099999',
        pincode: '492001',
        consentAt: new Date(),
      })
      .returning();
    const res = await admin(staff.headers, m!.code, 'approve-workshop', { version: m!.version });
    expect(res.status).toBe(409);
  });
});
