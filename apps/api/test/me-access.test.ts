/**
 * Admin → My account → "Your access" (founder 2026-12-08; spec 08 "My account", spec 01, spec 13). `GET /v1/me/access`
 * answers the signed-in staff member's OWN staff roles with their city (or all cities) and when each was given, plus
 * the latest two completed staff sign-ins. Self-only by construction (no id in the path, unknown query keys refused),
 * a staff session (password + phone code) is required, a person with no staff role gets 404, it is rate limited and
 * never cached.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureUser, grantRole, recordStaffSignIn } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { eq } from '@mechdost/db/testing';
import { MyAccessDto, type MyAccess } from '@mechdost/shared/staff-account';
import { MemoryRateLimiter } from '../src/rate-limit/limiter';
import { MY_ACCESS_RATE } from '../src/routes/me-access';
import { bearer, buildApp, type ErrorJson } from './helpers';

let ctx: Awaited<ReturnType<typeof buildApp>>;
let cityId: string;
let n = 0;

async function person(opts: { staff2fa?: boolean } = {}) {
  n += 1;
  const id = String(n).padStart(2, '0');
  const identity = {
    firebaseUid: `acc-${id}`,
    phone: `+9198444444${id}`,
    email: `acc-${id}@example.com`,
    emailVerified: true,
  };
  const user = await ensureUser(ctx.db, identity);
  const token = ctx.verifier.add(`token-acc-0000000000${id}`, {
    ...identity,
    signInProvider: 'custom',
    staff2fa: opts.staff2fa ?? true,
  });
  return { user, headers: bearer(token) };
}

const get = (headers: Record<string, string>, query = '') =>
  ctx.app.request(`/v1/me/access${query}`, { headers });
const code = async (r: Response) => ((await r.json()) as ErrorJson).error.code;

beforeAll(async () => {
  ctx = await buildApp({ rateLimiter: new MemoryRateLimiter() });
  const [state] = await ctx.db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .onConflictDoNothing()
    .returning();
  const stateId = state?.id ?? (await ctx.db.select().from(s.states).where(eq(s.states.code, 'CG')))[0]!.id;
  const [city] = await ctx.db
    .insert(s.cities)
    .values({ stateId, code: 'BSP', slug: 'bilaspur-acc', name: 'Bilaspur', nameHi: 'बिलासपुर' })
    .returning();
  cityId = city!.id;
});

describe('GET /v1/me/access', () => {
  it('is 401 without a sign-in', async () => {
    expect((await get({})).status).toBe(401);
  });

  it('lists only the caller’s staff roles, with the city or all cities, and the last two staff sign-ins', async () => {
    const me = await person();
    const other = await person();
    await grantRole(ctx.db, { userId: me.user.id, role: 'ops_manager', grantedBy: null });
    await grantRole(ctx.db, { userId: me.user.id, role: 'city_manager', cityId, grantedBy: null });
    await grantRole(ctx.db, { userId: other.user.id, role: 'finance', grantedBy: null });
    await recordStaffSignIn(ctx.db, me.user.id);
    await recordStaffSignIn(ctx.db, me.user.id);
    await recordStaffSignIn(ctx.db, other.user.id);

    const res = await get(me.headers);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const body = MyAccessDto.parse(await res.json()) satisfies MyAccess;
    expect(body.grants.map((g) => g.role).sort()).toEqual(['city_manager', 'ops_manager']);
    expect(body.grants.find((g) => g.role === 'ops_manager')?.city).toBeNull();
    expect(body.grants.find((g) => g.role === 'city_manager')?.city).toEqual({
      code: 'BSP',
      name: 'Bilaspur',
      nameHi: 'बिलासपुर',
    });
    expect(body.lastSignInAt).not.toBeNull();
    expect(body.previousSignInAt).not.toBeNull();
    expect(Date.parse(body.lastSignInAt!)).toBeGreaterThanOrEqual(Date.parse(body.previousSignInAt!));
    // Nothing of the other staff member leaks into the answer.
    expect(JSON.stringify(body)).not.toContain('finance');
    expect(JSON.stringify(body)).not.toContain(other.user.id);
  });

  it('a first staff sign-in has no previous one; none at all is null', async () => {
    const me = await person();
    await grantRole(ctx.db, { userId: me.user.id, role: 'support_agent', grantedBy: null });
    let body = MyAccessDto.parse(await (await get(me.headers)).json());
    expect(body.lastSignInAt).toBeNull();
    expect(body.previousSignInAt).toBeNull();
    await recordStaffSignIn(ctx.db, me.user.id);
    body = MyAccessDto.parse(await (await get(me.headers)).json());
    expect(body.lastSignInAt).not.toBeNull();
    expect(body.previousSignInAt).toBeNull();
  });

  it('never lists partner or member roles (mechanic, shop, workshop belong to their own screens)', async () => {
    const me = await person();
    await grantRole(ctx.db, { userId: me.user.id, role: 'marketing', grantedBy: null });
    await grantRole(ctx.db, { userId: me.user.id, role: 'mechanic', grantedBy: null });
    const body = MyAccessDto.parse(await (await get(me.headers)).json());
    expect(body.grants.map((g) => g.role)).toEqual(['marketing']);
  });

  it('is 404 for a signed-in person with no staff role (customers and mechanics have no such section)', async () => {
    const me = await person();
    await grantRole(ctx.db, { userId: me.user.id, role: 'mechanic', grantedBy: null });
    const res = await get(me.headers);
    expect(res.status).toBe(404);
    expect(await code(res)).toBe('NOT_FOUND');
  });

  it('asks for the staff second step when the session has no phone code (403 STAFF_2FA_REQUIRED)', async () => {
    const me = await person({ staff2fa: false });
    await grantRole(ctx.db, { userId: me.user.id, role: 'super_admin', grantedBy: null });
    const res = await get(me.headers);
    expect(res.status).toBe(403);
    expect(await code(res)).toBe('STAFF_2FA_REQUIRED');
  });

  it('takes no id or any other query key: always the caller (400 for unknown keys)', async () => {
    const me = await person();
    const other = await person();
    await grantRole(ctx.db, { userId: me.user.id, role: 'marketing', grantedBy: null });
    await grantRole(ctx.db, { userId: other.user.id, role: 'finance', grantedBy: null });
    expect((await get(me.headers, `?userId=${other.user.id}`)).status).toBe(400);
    expect((await ctx.app.request(`/v1/me/access/${other.user.id}`, { headers: me.headers })).status).toBe(
      404,
    );
  });

  it('is rate limited per person', async () => {
    const me = await person();
    await grantRole(ctx.db, { userId: me.user.id, role: 'marketing', grantedBy: null });
    for (let i = 0; i < MY_ACCESS_RATE.limit; i += 1) expect((await get(me.headers)).status).toBe(200);
    const res = await get(me.headers);
    expect(res.status).toBe(429);
    // Someone else is not affected.
    const other = await person();
    await grantRole(ctx.db, { userId: other.user.id, role: 'marketing', grantedBy: null });
    expect((await get(other.headers)).status).toBe(200);
  });
});
