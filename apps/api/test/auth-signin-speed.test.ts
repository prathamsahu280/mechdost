/**
 * Sign-in speed (founder 2026-12-02: "signing in and 2 step verification is still slow"). Production medians before:
 * password sign-in apiMs 2.2 s, staff code step apiMs 2.3 s. Every outside call here (limit store, Cloudflare, Firebase
 * password check, Firebase revocation check) is made to take `D` ms, so the answer time shows how many of them sit one
 * after another on the path. Security order is unchanged and pinned by auth-password.test.ts: Cloudflare before the
 * failure count, the failure count before Firebase, one phone code per staff sign-in.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { blockCustomer, deactivateUser, ensureUser, grantRole } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import {
  MemoryRateLimiter,
  RateLimitUnavailable,
  type RateLimiter,
  type RateRule,
} from '../src/rate-limit/limiter';
import { MemorySignInThrottle, type SignInThrottle } from '../src/auth/signin-throttle';
import {
  ALLOWED_ORIGIN,
  bearer,
  buildApp,
  FakePasswordAuthority,
  FakeTurnstile,
  type ErrorJson,
} from './helpers';

// Each outside call costs D of VIRTUAL time: nothing really sleeps. `drive` below moves a virtual clock forward by D
// whenever every call in flight is waiting on an outside call, so the virtual elapsed time is D times the number of
// outside calls one after another (calls made together share one D). The budget allows 6.5 serial calls; the 0.5 D
// slack is only for calls the driver saw one step apart, so the serial-call count is still what is proven. (Was real
// 400 ms waits and wall-clock thresholds: 34 s a run and load-dependent; the property is unchanged.)
const D = 400;
let virtualNow = 0;
const waiting: { at: number; release: () => void }[] = [];
const wait = <T>(v: T) =>
  new Promise<T>((resolve) => {
    waiting.push({
      at: virtualNow + D,
      release: () => {
        resolve(v);
      },
    });
  });
const realPause = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/** Runs `run` and advances the virtual clock whenever it is only waiting on outside calls. Returns virtual ms. */
async function drive<T>(run: () => Promise<T>): Promise<{ value: T; ms: number }> {
  const start = virtualNow;
  const state = { settled: false };
  const result = run().finally(() => {
    state.settled = true;
  });
  result.catch(() => undefined);
  const done = () => state.settled;
  while (!done()) {
    // Let real work (database, hashing) and calls made together register before the clock moves.
    await realPause(8);
    if (done()) break;
    if (waiting.length === 0) continue;
    virtualNow = Math.min(...waiting.map((w) => w.at));
    for (const due of waiting.filter((x) => x.at <= virtualNow)) {
      waiting.splice(waiting.indexOf(due), 1);
      due.release();
    }
  }
  return { value: await result, ms: virtualNow - start };
}

class SlowLimiter implements RateLimiter {
  private readonly inner = new MemoryRateLimiter();
  async hit(rule: RateRule, key: string, weight?: number) {
    return wait(await this.inner.hit(rule, key, weight));
  }
  async reset(rule: RateRule, key: string) {
    await this.inner.reset(rule, key);
    await wait(undefined);
  }
}

/** The per-account wait store (Q-SEC-3) is a Redis round trip too. */
class SlowThrottle implements SignInThrottle {
  private readonly inner = new MemorySignInThrottle();
  async take(key: string) {
    return wait(await this.inner.take(key));
  }
  async clear(key: string) {
    await this.inner.clear(key);
    await wait(undefined);
  }
}

class SlowTurnstile extends FakeTurnstile {
  override verifyFor(input: { token?: string | undefined }) {
    return super.verifyFor(input).then(wait);
  }
}

class SlowPasswords extends FakePasswordAuthority {
  override check(email: string, password: string) {
    return super.check(email, password).then(wait);
  }
}

let ctx: Awaited<ReturnType<typeof buildApp>>;
let auth: SlowPasswords;
const HUMAN = 'turnstile-ok-0000000000';

async function account(n: string, opts: { staff?: boolean } = {}) {
  const firebaseUid = `speed-${n}`;
  const phone = `+9198444444${n}`;
  const email = `speed-${n}@example.com`;
  const user = await ensureUser(ctx.db, { firebaseUid, phone, email, emailVerified: true });
  auth.add(email, firebaseUid, 'Raipur@2026');
  if (opts.staff) await grantRole(ctx.db, { userId: user.id, role: 'super_admin', grantedBy: null });
  return { user, firebaseUid, phone, email };
}

const signIn = async (body: Record<string, unknown>, headers: Record<string, string> = {}) =>
  (await drive(async () => signInNow(body, headers))).value;
const signInNow = async (body: Record<string, unknown>, headers: Record<string, string> = {}) =>
  ctx.app.request('/v1/auth/password', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: ALLOWED_ORIGIN, ...headers },
    body: JSON.stringify({ turnstileToken: HUMAN, ...body }),
  });

async function timed(run: () => Promise<Response>) {
  const { value, ms } = await drive(run);
  return { res: value, ms };
}

beforeAll(async () => {
  auth = new SlowPasswords();
  ctx = await buildApp({
    passwordAuth: auth,
    turnstile: new SlowTurnstile([HUMAN]),
    rateLimiter: new SlowLimiter(),
    signInThrottle: new SlowThrottle(),
  });
  // Firebase's revocation lookup (checkRevoked) is a network call; the plain signature check is local.
  const verify = ctx.verifier.verify.bind(ctx.verifier);
  ctx.verifier.verify = (token, opts) =>
    opts.checkRevoked ? verify(token, opts).then(wait) : verify(token, opts);
  // First request of the file warms the route and the database (not part of what is measured).
  await account('00');
  await signIn({ identifier: 'speed-00@example.com', password: 'Raipur@2026' });
});

describe('password sign-in: time on the path', () => {
  it('a customer sign-in waits for at most six outside calls one after another (was seven)', async () => {
    const a = await account('01');
    const { res, ms } = await timed(() => signInNow({ identifier: a.phone, password: 'Raipur@2026' }));
    expect(res.status).toBe(200);
    // Global limit (both counters at once) · per-IP limit (first, on its own: security review 2026-12-03 M1) ·
    // Cloudflare beside the account lookup · failure count · Firebase password check · clearing the failures beside
    // the device row.
    expect(ms).toBeLessThan(6.5 * D);
  });

  it('the staff code step checks the phone token beside the password (was nine calls in a row)', async () => {
    const a = await account('02', { staff: true });
    const first = await signIn({ identifier: a.email, password: 'Raipur@2026' });
    expect(((await first.json()) as { status: string }).status).toBe('staff_code');
    const phone = ctx.verifier.add('speed-phone-token-staff-02', {
      firebaseUid: a.firebaseUid,
      phone: a.phone,
    });
    const { res, ms } = await timed(() =>
      signInNow({ identifier: a.email, password: 'Raipur@2026' }, bearer(phone)),
    );
    expect(((await res.json()) as { status: string }).status).toBe('signed_in');
    // One more step than the speed pass: the per-IP limit now decides before anything else (security review M1).
    expect(ms).toBeLessThan(6.5 * D);
  });
});

describe('password sign-in: what it answers', () => {
  it('a signed-in answer carries the profile, so the browser needs no /v1/me before it navigates', async () => {
    const a = await account('03');
    const res = await signIn({ identifier: a.email, password: 'Raipur@2026' });
    const body = (await res.json()) as {
      status: string;
      me?: { id: string; phone: string; email: string; roles: { role: string }[]; permissions: string[] };
    };
    expect(body.status).toBe('signed_in');
    expect(body.me).toMatchObject({
      id: a.user.id,
      phone: a.phone,
      email: a.email,
      phoneVerified: true,
      emailVerified: true,
      roles: [{ role: 'customer' }],
      trade: { status: 'none' },
    });
  });

  it('a staff sign-in finished with the phone code carries the staff permissions', async () => {
    const a = await account('04', { staff: true });
    await signIn({ identifier: a.email, password: 'Raipur@2026' });
    const phone = ctx.verifier.add('speed-phone-token-staff-04', {
      firebaseUid: a.firebaseUid,
      phone: a.phone,
    });
    const res = await signIn({ identifier: a.email, password: 'Raipur@2026' }, bearer(phone));
    const body = (await res.json()) as { me?: { roles: { role: string }[]; permissions: string[] } };
    expect(body.me?.roles.map((r) => r.role)).toContain('super_admin');
    expect(body.me?.permissions.length).toBeGreaterThan(10);
  });

  it('Server-Timing splits a successful sign-in (bot, db, pw, sess, tok, total); the browser may read it', async () => {
    const a = await account('05');
    const res = await signIn({ identifier: a.email, password: 'Raipur@2026' });
    const header = res.headers.get('server-timing') ?? '';
    for (const name of ['rl', 'bot', 'db', 'pw', 'sess', 'tok', 'total'])
      expect(header, name).toMatch(new RegExp(`(^|, )${name};dur=\\d+(\\.\\d+)?`));
    expect(res.headers.get('access-control-expose-headers') ?? '').toMatch(/server-timing/i);

    const b = await account('06', { staff: true });
    await signIn({ identifier: b.email, password: 'Raipur@2026' });
    const phone = ctx.verifier.add('speed-phone-token-staff-06', {
      firebaseUid: b.firebaseUid,
      phone: b.phone,
    });
    const staff = await signIn({ identifier: b.email, password: 'Raipur@2026' }, bearer(phone));
    expect(staff.headers.get('server-timing') ?? '').toMatch(/(^|, )stf;dur=\d/);
  });

  it('a failed attempt carries no Server-Timing (the stage split could tell a known account from an unknown one)', async () => {
    const a = await account('07');
    const wrong = await signIn({ identifier: a.email, password: 'not-it-at-all' });
    expect(wrong.status).toBe(401);
    expect(wrong.headers.get('server-timing')).toBeNull();
    const unknown = await signIn({ identifier: 'nobody-07@example.com', password: 'not-it-at-all' });
    expect(unknown.headers.get('server-timing')).toBeNull();
  });

  it('a deactivated or fully blocked account is refused at sign-in, with no token minted', async () => {
    const admin = await account('08', { staff: true });
    const off = await account('09');
    await deactivateUser(ctx.db, { userId: off.user.id, actorUserId: admin.user.id, reason: 'test' });
    const blocked = await account('10');
    await blockCustomer(ctx.db, {
      userId: blocked.user.id,
      level: 'full',
      reasonCode: 'fake_orders',
      note: null,
      endsAt: null,
      staffUserId: admin.user.id,
    });
    const minted = auth.issued.length;
    const r1 = await signIn({ identifier: off.email, password: 'Raipur@2026' });
    expect(r1.status).toBe(403);
    expect(((await r1.json()) as ErrorJson).error.code).toBe('ACCOUNT_DEACTIVATED');
    const r2 = await signIn({ identifier: blocked.email, password: 'Raipur@2026' });
    expect(r2.status).toBe(403);
    expect(((await r2.json()) as ErrorJson).error.code).toBe('ACCOUNT_BLOCKED');
    expect(auth.issued.length).toBe(minted);
  });

  it('an approved seller applicant signing in with a password gets the shop role in the answer (as /v1/me did)', async () => {
    const [state] = await ctx.db
      .insert(s.states)
      .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
      .returning();
    if (!state) throw new Error('no state');
    const [city] = await ctx.db
      .insert(s.cities)
      .values({ stateId: state.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' })
      .returning();
    if (!city) throw new Error('no city');
    await ctx.db.insert(s.pincodes).values({ pincode: '492001', stateId: state.id, cityId: city.id });
    const [shop] = await ctx.db
      .insert(s.shops)
      .values({
        name: 'Speed Shop',
        phone: '+919844444411',
        addressLine: 'Pandri',
        pincode: '492001',
        cityId: city.id,
        stateId: state.id,
        location: { lng: 81.641, lat: 21.227 },
        status: 'approved',
      })
      .returning();
    if (!shop) throw new Error('no shop');
    const a = await account('11');
    await ctx.db.insert(s.partnerApplications).values({
      code: 'PA-RPR-2026-SPEED1',
      // Seller rows need the full onboarding form; the owner link reads only phone, status and the converted shop.
      kind: 'garage',
      name: 'Speed',
      phone: a.phone,
      pincode: '492001',
      details: 'Parts shop',
      status: 'approved',
      convertedShopId: shop.id,
      consentAt: new Date(),
    });
    const res = await signIn({ identifier: a.email, password: 'Raipur@2026' });
    const body = (await res.json()) as { me?: { roles: { role: string; shopId: string | null }[] } };
    expect(body.me?.roles).toContainEqual(expect.objectContaining({ role: 'seller_owner', shopId: shop.id }));
  });

  it('when clearing the failures cannot be confirmed the answer is 503 and no device row is left behind', async () => {
    const a = await account('12');
    const inner = new MemorySignInThrottle();
    const broken: SignInThrottle = {
      take: (key) => inner.take(key),
      clear: () => Promise.reject(new RateLimitUnavailable()),
    };
    const other = await buildApp({
      passwordAuth: auth,
      turnstile: new FakeTurnstile([HUMAN]),
      signInThrottle: broken,
    });
    const minted = auth.issued.length;
    // The fake password check still takes a (virtual) call, so this request is driven too.
    const { value: res } = await drive(async () =>
      other.app.request('/v1/auth/password', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ turnstileToken: HUMAN, identifier: a.email, password: 'Raipur@2026' }),
      }),
    );
    expect(res.status).toBe(503);
    expect(auth.issued.length).toBe(minted);
    const rows = await ctx.db.select().from(s.userSessions);
    expect(rows.filter((r) => r.userId === a.user.id)).toHaveLength(0);
  });
});
