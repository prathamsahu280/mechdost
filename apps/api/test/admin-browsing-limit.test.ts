/**
 * The admin must not stop its own staff (founder 2026-12-25: "Too many tries at once. Wait a moment and try again." on AI usage & cost,
 * after about thirty screens in four minutes). One day's worth of clicking is replayed on the limiter production uses, with its
 * sliding window and refused calls counted, on a clock of its own.
 */
import { Hono } from 'hono';
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureUser, grantRole } from '@mechdost/db/repo';
import { users } from '@mechdost/db/schema';
import { handleError } from '../src/errors';
import { accountRateLimit, RATE_RULES } from '../src/middleware/rate-limit';
import { MemoryRateLimiter, type RateRule } from '../src/rate-limit/limiter';
import { RedisRestRateLimiter } from '../src/rate-limit/redis-rest';
import type { AppEnv } from '../src/types';
import { fakeRedis } from './fake-redis';
import { bearer, buildApp, FakePasswordAuthority } from './helpers';

/**
 * What one screen asks the API for when it is opened by its address (a whole page load): reads of the admin, and reads of every
 * signed-in page (the profile, the bell, the saved cart and wishlist). Counted in the browser on 2026-12-25: at most 6 and, on nearly
 * every screen, 4 (Coupons 5, My account 7). `apps/web/e2e/real/admin-laptop-screens.api.ts` opens every screen and refuses one that
 * asks for more than these numbers.
 */
export const PER_SCREEN = { admin: 8, everywhere: 7 };
const SCREENS = 40;
const MINUTES = 4;

type Call = 'admin' | 'everywhere';
/** The calls of the replay in order, with their time: forty screens, evenly over four minutes. */
function* clicks(): Generator<{ at: number; call: Call }> {
  const step = (MINUTES * 60_000) / SCREENS;
  for (let i = 0; i < SCREENS; i++) {
    for (let k = 0; k < PER_SCREEN.everywhere; k++) yield { at: i * step, call: 'everywhere' };
    for (let k = 0; k < PER_SCREEN.admin; k++) yield { at: i * step, call: 'admin' };
  }
}

async function refused(ruleOf: (call: Call) => RateRule): Promise<number> {
  let now = 1_000_000_000_000;
  const start = now;
  const limiter = new RedisRestRateLimiter(fakeRedis().store, () => now);
  let n = 0;
  for (const { at, call } of clicks()) {
    now = start + at;
    if (!(await limiter.hit(ruleOf(call), 'founder')).allowed) n += 1;
  }
  return n;
}

describe('forty screens in four minutes', () => {
  it('reproduction: one budget of 120 a minute for everything refuses them', async () => {
    expect(await refused(() => RATE_RULES.apiPerUser)).toBeGreaterThan(0);
  });
  it('with the budget for staff reads nothing is refused, not even twice as many', async () => {
    expect(await refused((call) => (call === 'admin' ? RATE_RULES.staffRead : RATE_RULES.apiPerUser))).toBe(
      0,
    );
    expect(PER_SCREEN.admin * (SCREENS / MINUTES) * 2).toBeLessThan(RATE_RULES.staffRead.limit);
  });
  it('stays inside the global limit of an account too (`api_user`, 300)', async () => {
    expect(await refused(() => ({ name: 'api_user', limit: 300, windowSeconds: 60 }))).toBe(0);
  });
});

describe('who gets the budget for staff reads', () => {
  const grant = (role: string) => ({ role, permissions: [], cityId: null, shopId: null, workshopId: null });
  const app = (role: string | null, withheld = false) => {
    const h = new Hono<AppEnv>();
    h.onError(handleError);
    h.use('*', async (c, next) => {
      c.set('auth', {
        user: { id: 'u1' },
        grants: role && !withheld ? [grant(role)] : [],
        staffWithheld: role && withheld ? [grant(role)] : [],
      } as unknown as AppEnv['Variables']['auth']);
      await next();
    });
    h.use('*', accountRateLimit(new MemoryRateLimiter()));
    h.all('*', (c) => c.json({ ok: true }));
    return h;
  };
  const limitOf = async (h: Hono<AppEnv>, path: string, method = 'GET') =>
    Number((await h.request(path, { method })).headers.get('ratelimit-limit'));

  it('a proven staff session, reading the admin', async () => {
    for (const role of ['super_admin', 'support_agent', 'city_manager'])
      expect(await limitOf(app(role), '/v1/admin/orders'), role).toBe(RATE_RULES.staffRead.limit);
    expect(await limitOf(app('super_admin'), '/v1/admin/orders', 'HEAD')).toBe(RATE_RULES.staffRead.limit);
  });
  it('never a write, never another path', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'])
      expect(await limitOf(app('super_admin'), '/v1/admin/orders', method), method).toBe(120);
    for (const path of ['/v1/me', '/v1/orders', '/v1/administer', '/v1/shop/admin/orders'])
      expect(await limitOf(app('super_admin'), path), path).toBe(120);
  });
  it('never a customer, a shop, or a staff member whose second step is missing', async () => {
    for (const role of [null, 'seller_owner', 'workshop_owner'])
      expect(await limitOf(app(role), '/v1/admin/orders'), String(role)).toBe(120);
    expect(await limitOf(app('super_admin', true), '/v1/admin/orders')).toBe(120);
  });
});

describe('on the real routes', () => {
  let ctx: Awaited<ReturnType<typeof buildApp>>;
  let staff: Record<string, string>;
  let shopper: Record<string, string>;
  beforeAll(async () => {
    ctx = await buildApp({ passwordAuth: new FakePasswordAuthority() });
    const who = async (n: string, role: 'super_admin' | null) => {
      const identity = {
        firebaseUid: `abl-${n}`,
        phone: `+91984444440${n}`,
        email: `abl-${n}@example.com`,
        emailVerified: true,
      };
      const token = ctx.verifier.add(`token-browsing-0000${n}`, identity);
      const user = await ensureUser(ctx.db, identity);
      if (role) await grantRole(ctx.db, { userId: user.id, role, cityId: null, grantedBy: null });
      return bearer(token);
    };
    staff = await who('1', 'super_admin');
    shopper = await who('2', null);
  });
  const limitOf = async (path: string, headers: Record<string, string>) => {
    const r = await ctx.app.request(path, { headers });
    return { status: r.status, limit: Number(r.headers.get('ratelimit-limit')) };
  };

  it('every screen the founder opened reads from the staff budget', async () => {
    for (const path of [
      '/v1/admin/overview',
      '/v1/admin/overview/feed',
      '/v1/admin/usage',
      '/v1/admin/settings',
      '/v1/admin/orders?view=needs_routing',
      '/v1/admin/shops',
      '/v1/admin/partner-applications',
      '/v1/admin/notifications/templates',
      '/v1/admin/staff',
      '/v1/admin/quotes',
      '/v1/admin/reviews',
      '/v1/admin/coupons',
    ])
      expect(await limitOf(path, staff), path).toEqual({ status: 200, limit: RATE_RULES.staffRead.limit });
  });
  it('the searches of the admin keep their own, smaller budget on top', async () => {
    expect((await limitOf('/v1/admin/customers', staff)).limit).toBe(RATE_RULES.adminSearch.limit);
    expect((await limitOf('/v1/admin/audit', staff)).limit).toBe(RATE_RULES.adminSearch.limit);
  });
  it('an answer with whole personal data has its own thirty a minute, in one budget for all of them', async () => {
    const [someone] = await ctx.db.select({ id: users.id }).from(users).limit(1);
    const id = '019b0000-0000-7000-8000-00000000abcd';
    for (const path of [
      `/v1/admin/customers/${someone!.id}`,
      '/v1/admin/code-attempts',
      `/v1/admin/delivery/agents/${id}/documents/pan`,
      `/v1/admin/refunds/${id}/destination`,
    ])
      expect((await limitOf(path, staff)).limit, path).toBe(RATE_RULES.adminPersonal.limit);
    // Four are used; the page of a customer is refused with the thirty-first, and so is everything else in the budget.
    let last = 200;
    let asked = 4;
    while (last === 200 && asked < 40) {
      last = (await limitOf(`/v1/admin/customers/${someone!.id}`, staff)).status;
      asked += 1;
    }
    expect({ last, asked }).toEqual({ last: 429, asked: RATE_RULES.adminPersonal.limit + 1 });
    expect((await limitOf('/v1/admin/code-attempts', staff)).status).toBe(429);
    // The ordinary screens go on.
    expect(await limitOf('/v1/admin/orders', staff)).toEqual({
      status: 200,
      limit: RATE_RULES.staffRead.limit,
    });
  });
  it('a customer who tries the same addresses is refused at the old pace', async () => {
    const r = await limitOf('/v1/admin/overview', shopper);
    expect(r.status).toBe(403);
    expect(r.limit).toBe(120);
  });
});
