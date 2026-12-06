/**
 * Founder 2026-12-06 (reverses 2026-11-30): only people whose mechanic application staff approved may join or use the
 * Mechanic Network; a workshop owner or staff member and a plain customer cannot, even with the network open.
 * Role-leak rows: customer, approved mechanic, workshop owner, workshop staff, a workshop member from the old rule, a
 * workshop owner who is also an approved mechanic, a member who lost the approval, banned, staff preview.
 * Also the signed-in "Apply as a mechanic" and the staff approval over HTTP.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from '@mechdost/db/testing';
import { ensureUser, grantRole, joinUstaad, syncRbacCatalogue } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { bearer, buildApp, FakeTurnstile, type ErrorJson } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
interface Person {
  id: string;
  headers: Record<string, string>;
}
let n = 0;

async function person(opts: { role?: string; cityId?: string; staff2fa?: boolean } = {}): Promise<Person> {
  n += 1;
  const id = String(n).padStart(4, '0');
  const identity = {
    firebaseUid: `ustaad-elig-${id}`,
    phone: `+9197300${id.padStart(5, '0')}`,
    email: `ustaad-elig-${id}@example.com`,
    emailVerified: true,
  };
  const token = ctx.verifier.add(`token-ustaad-elig-00000${id}`, {
    ...identity,
    staff2fa: opts.staff2fa ?? true,
  });
  const user = await ensureUser(ctx.db, identity);
  if (opts.role)
    await grantRole(ctx.db, {
      userId: user.id,
      role: opts.role,
      cityId: opts.cityId ?? null,
      grantedBy: null,
    });
  return { id: user.id, headers: { ...bearer(token), 'content-type': 'application/json' } };
}

const call = async (p: Person | null, method: string, path: string, payload?: unknown) => {
  const res = await ctx.app.request(`/v1${path}`, {
    method,
    headers: p?.headers ?? { 'content-type': 'application/json' },
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
  });
  const text = await res.text();
  return {
    status: res.status,
    body: (text ? JSON.parse(text) : null) as Record<string, unknown> & ErrorJson,
  };
};

const JOIN = {
  track: 'ustaad',
  specialities: ['two_wheeler'],
  displayName: 'Ramesh Sahu',
  showGarage: false,
  pincode: '492001',
  areaLabel: 'Pandri',
  yearsClaimed: 8,
  workPlace: 'shop',
  verifyMethods: [],
  consents: { ustaad_profile: true, ustaad_directory: false, ustaad_training: false, ustaad_offers: false },
  turnstileToken: 'human-token-123',
};
const APPLY = {
  name: 'Raju Sahu',
  pincode: '492001',
  specialities: ['two_wheeler', 'engine'],
  yearsClaimed: 6,
  serviceRadiusKm: 5,
  note: 'Gudhiyari side.',
};

let superAdmin: Person;
let workshopId: string;

async function approveMechanic(p: Person): Promise<void> {
  const applied = await call(p, 'POST', '/me/mechanic-application', APPLY);
  expect(applied.status).toBe(201);
  const code = applied.body.code as string;
  const ok = await call(superAdmin, 'POST', `/admin/partner-applications/${code}/approve-mechanic`, {
    version: 1,
  });
  expect(ok.status).toBe(200);
}

beforeAll(async () => {
  ctx = await buildApp({ turnstile: new FakeTurnstile(['human-token-123']) });
  await syncRbacCatalogue(ctx.db);
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  if (!state) throw new Error('state');
  const [raipur] = await ctx.db
    .insert(s.cities)
    .values({ stateId: state.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' })
    .returning();
  if (!raipur) throw new Error('city');
  await ctx.db.insert(s.pincodes).values({ pincode: '492001', stateId: state.id, cityId: raipur.id });
  await ctx.db.insert(s.ustaadReachCities).values({ cityId: raipur.id });
  superAdmin = await person({ role: 'super_admin' });
  const [w] = await ctx.db
    .insert(s.workshops)
    .values({
      slug: 'elig-garage',
      name: 'Elig Garage',
      nameHi: 'एलिग गैराज',
      addressLine: 'GE Road',
      area: 'Pandri',
      pincode: '492001',
      cityId: raipur.id,
      location: { lng: 81.63, lat: 21.25 },
      vehicleTypes: ['2W'],
      hours: { open: '09:00', close: '19:00', days: [1, 2, 3, 4, 5, 6] },
    })
    .returning({ id: s.workshops.id });
  if (!w) throw new Error('workshop');
  workshopId = w.id;
  // The network is open to everyone signed in: eligibility is the only thing that keeps customers out.
  const list = await call(superAdmin, 'GET', '/admin/ustaad/settings');
  const row = (list.body.settings as { key: string; version: number | null }[]).find(
    (r) => r.key === 'ustaad.access',
  );
  const open = await call(superAdmin, 'PUT', '/admin/ustaad/settings/ustaad.access', {
    value: 'open',
    version: row?.version ?? null,
  });
  expect(open.status).toBe(200);
});

describe('eligibility (founder 2026-11-30)', () => {
  it('a plain customer is told the network is for approved mechanics, and cannot join', async () => {
    const customer = await person();
    const me = await call(customer, 'GET', '/ustaad/me');
    expect(me.status).toBe(403);
    expect(me.body.error.code).toBe('USTAAD_NOT_ELIGIBLE');
    const join = await call(customer, 'POST', '/ustaad/join', JOIN);
    expect(join.status).toBe(403);
    expect(join.body.error.code).toBe('USTAAD_NOT_ELIGIBLE');
    expect((await call(customer, 'GET', '/ustaad/threads')).status).toBe(404);
  });

  it('refuses an application without a vehicle type, a kind of work, years or a radius, and old free text', async () => {
    const p = await person();
    const bad = async (body: Record<string, unknown>) =>
      (await call(p, 'POST', '/me/mechanic-application', body)).status;
    expect(await bad({ ...APPLY, specialities: ['engine'] })).toBe(400);
    expect(await bad({ ...APPLY, specialities: ['two_wheeler'] })).toBe(400);
    expect(await bad({ ...APPLY, specialities: ['two_wheeler', 'wizardry'] })).toBe(400);
    expect(await bad({ ...APPLY, yearsClaimed: 61 })).toBe(400);
    expect(await bad({ ...APPLY, serviceRadiusKm: 7 })).toBe(400);
    const { yearsClaimed: _y, ...noYears } = APPLY;
    expect(await bad(noYears)).toBe(400);
    expect(
      await bad({ name: 'Raju Sahu', pincode: '492001', details: 'Bike mechanic for 6 years in Raipur.' }),
    ).toBe(400);
  });

  it('a submitted (not yet approved) mechanic application is not enough', async () => {
    const p = await person();
    expect((await call(p, 'POST', '/me/mechanic-application', APPLY)).status).toBe(201);
    const mine = await call(p, 'GET', '/me/mechanic-application');
    expect(mine.body.application).toMatchObject({
      status: 'new',
      specialities: ['two_wheeler', 'engine'],
      yearsClaimed: 6,
      serviceRadiusKm: 5,
    });
    expect((await call(p, 'POST', '/ustaad/join', JOIN)).body.error.code).toBe('USTAAD_NOT_ELIGIBLE');
    // One open application per account.
    expect((await call(p, 'POST', '/me/mechanic-application', APPLY)).status).toBe(429);
  });

  it('an approved mechanic joins and uses member routes', async () => {
    const p = await person();
    await approveMechanic(p);
    expect((await call(p, 'POST', '/ustaad/join', JOIN)).status).toBe(201);
    expect((await call(p, 'GET', '/ustaad/me')).status).toBe(200);
    expect((await call(p, 'GET', '/ustaad/threads')).status).toBe(200);
  });

  // Founder 2026-12-06: "We won't give Mechanic Network access to workshop owners" (reverses 2026-11-30).
  it('role leak: a workshop owner and a workshop staff member are refused (403 on me and join, 404 on member routes)', async () => {
    for (const role of ['workshop_owner', 'workshop_staff']) {
      const p = await person();
      await grantRole(ctx.db, { userId: p.id, role, workshopId, grantedBy: superAdmin.id });
      const me = await call(p, 'GET', '/ustaad/me');
      expect(me.status, role).toBe(403);
      expect(me.body.error.code, role).toBe('USTAAD_NOT_ELIGIBLE');
      const join = await call(p, 'POST', '/ustaad/join', { ...JOIN, displayName: 'Suresh Verma' });
      expect(join.status, role).toBe(403);
      expect(join.body.error.code, role).toBe('USTAAD_NOT_ELIGIBLE');
      // Member routes keep the generic 404 for anyone without a membership (no existence leak).
      expect((await call(p, 'GET', '/ustaad/threads')).status, role).toBe(404);
      expect((await call(p, 'GET', '/ustaad/feed')).status, role).toBe(404);
    }
  });

  it('a workshop owner who joined under the old rule loses access at once; the row is kept', async () => {
    const p = await person();
    await grantRole(ctx.db, { userId: p.id, role: 'workshop_owner', workshopId, grantedBy: superAdmin.id });
    // Joined before 2026-12-06 (the old rule let workshops in): written straight through the repository.
    await joinUstaad(
      ctx.db,
      { userId: p.id },
      { ...JOIN, displayName: 'Old Workshop Member' } as Parameters<typeof joinUstaad>[2],
      { via: 'ustaad' },
    );
    expect((await call(p, 'GET', '/ustaad/me')).body.error.code).toBe('USTAAD_NOT_ELIGIBLE');
    expect((await call(p, 'GET', '/ustaad/threads')).status).toBe(404);
    const rows = await ctx.db.select().from(s.ustaadMembers).where(eq(s.ustaadMembers.userId, p.id));
    expect(rows[0]?.status).toBe('active');
  });

  it('a workshop owner who is also an approved mechanic joins through the mechanic approval (Q-USTAAD-WS-1)', async () => {
    const p = await person();
    await grantRole(ctx.db, { userId: p.id, role: 'workshop_owner', workshopId, grantedBy: superAdmin.id });
    await approveMechanic(p);
    expect((await call(p, 'POST', '/ustaad/join', { ...JOIN, displayName: 'Dual Sahu' })).status).toBe(201);
    expect((await call(p, 'GET', '/ustaad/me')).status).toBe(200);
    expect((await call(p, 'GET', '/ustaad/threads')).status).toBe(200);
  });

  it('a member whose mechanic approval is suspended is treated as not a member; the row is kept', async () => {
    const p = await person();
    await approveMechanic(p);
    expect((await call(p, 'POST', '/ustaad/join', { ...JOIN, displayName: 'Suresh Verma' })).status).toBe(
      201,
    );
    expect((await call(p, 'GET', '/ustaad/threads')).status).toBe(200);
    await ctx.db.execute(
      sql`update partner_applications set standing = 'suspended' where applicant_user_id = ${p.id} and kind = 'mechanic'`,
    );
    expect((await call(p, 'GET', '/ustaad/me')).body.error.code).toBe('USTAAD_NOT_ELIGIBLE');
    expect((await call(p, 'GET', '/ustaad/threads')).status).toBe(404);
    const rows = await ctx.db.select().from(s.ustaadMembers).where(eq(s.ustaadMembers.userId, p.id));
    expect(rows[0]?.status).toBe('active');
  });

  it('a banned member who is still linked gets USTAAD_BANNED, not a pass', async () => {
    const p = await person();
    await approveMechanic(p);
    expect((await call(p, 'POST', '/ustaad/join', { ...JOIN, displayName: 'Mohan Dewangan' })).status).toBe(
      201,
    );
    await ctx.db.update(s.ustaadMembers).set({ status: 'banned' }).where(eq(s.ustaadMembers.userId, p.id));
    const r = await call(p, 'GET', '/ustaad/threads');
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('USTAAD_BANNED');
  });

  it('staff preview without a link, but staff cannot join without one', async () => {
    const me = await call(superAdmin, 'GET', '/ustaad/me');
    expect(me.status).toBe(200);
    expect(me.body.staffPreview).toBe(true);
    expect((await call(superAdmin, 'POST', '/ustaad/join', JOIN)).body.error.code).toBe(
      'USTAAD_NOT_ELIGIBLE',
    );
  });

  it('staff with an expired staff session is asked to sign in again; a customer stays not eligible', async () => {
    const expired = await person({ role: 'super_admin', staff2fa: false });
    const r = await call(expired, 'GET', '/ustaad/me');
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('STAFF_2FA_REQUIRED');
    const customer = await person();
    expect((await call(customer, 'GET', '/ustaad/me')).body.error.code).toBe('USTAAD_NOT_ELIGIBLE');
  });

  it('the staff network routers answer STAFF_2FA_REQUIRED like the rest of admin (audit batch B)', async () => {
    const expired = await person({ role: 'super_admin', staff2fa: false });
    for (const path of ['/admin/ustaad/console', '/admin/ustaad/analytics', '/admin/ustaad/pinned']) {
      const r = await call(expired, 'GET', path);
      expect(r.status, path).toBe(403);
      expect(r.body.error.code, path).toBe('STAFF_2FA_REQUIRED');
    }
    const customer = await call(await person(), 'GET', '/admin/ustaad/console');
    expect(customer.status).toBe(403);
    expect(customer.body.error.code).toBe('FORBIDDEN');
  });

  it('/me exposes staffSessionExpired without permissions', async () => {
    const expired = await person({ role: 'super_admin', staff2fa: false });
    const m = await call(expired, 'GET', '/me');
    expect(m.body.staffSessionExpired).toBe(true);
    expect(m.body.roles).not.toContainEqual(expect.objectContaining({ role: 'super_admin' }));
    expect((await call(superAdmin, 'GET', '/me')).body.staffSessionExpired).toBe(false);
    expect((await call(await person(), 'GET', '/me')).body.staffSessionExpired).toBe(false);
  });

  it('only staff with partners:approve can approve a mechanic', async () => {
    const applicant = await person();
    const applied = await call(applicant, 'POST', '/me/mechanic-application', APPLY);
    const code = applied.body.code as string;
    const customer = await person();
    const r = await call(customer, 'POST', `/admin/partner-applications/${code}/approve-mechanic`, {
      version: 1,
    });
    expect([403, 404]).toContain(r.status);
    expect((await call(applicant, 'POST', '/ustaad/join', JOIN)).body.error.code).toBe('USTAAD_NOT_ELIGIBLE');
  });
});
