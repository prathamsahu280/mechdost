/**
 * Who asked for a sign-in code (founder 2026-12-24, spec 01, 08, 13). The public route takes reports and gives nothing away: the
 * same empty answer for every number, strict bodies, limits per address, per number and for everyone. The staff list shows numbers
 * of people who are not customers yet, so its rights are tested for every role.
 */
import { createHash } from 'node:crypto';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureUser, grantRole, syncRbacCatalogue } from '@mechdost/db/repo';
import { blindIndex } from '@mechdost/db/crypto';
import * as s from '@mechdost/db/schema';
import { TEST_KEYRING } from '@mechdost/db/testing';
import { CodeAttemptListDto } from '@mechdost/shared/code-attempts-api';
import { opsFixedMessage } from '@mechdost/shared/ops-copy';
import { ROLES, type RoleKey } from '@mechdost/shared/rbac';
import { CODE_REPORTS_ALL, CODE_REPORTS_PER_IP, CODE_REPORTS_PER_NUMBER } from '../src/routes/code-attempts';
import { setLogSink } from '../src/logger';
import { MemoryRateLimiter } from '../src/rate-limit/limiter';
import { RedisRestRateLimiter } from '../src/rate-limit/redis-rest';
import { fakeRedis } from './fake-redis';
import { bearer, buildApp, FakePasswordAuthority, FakeTurnstile, type ErrorJson } from './helpers';

const HUMAN = 'turnstile-ok-0000000000';
const PASSWORD = 'Raipur@2026';
let ctx: Awaited<ReturnType<typeof buildApp>>;
let auth: FakePasswordAuthority;
let n = 0;
const number = () => `+91970000${String((n += 1)).padStart(4, '0')}`;
const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

const report = (body: Record<string, unknown>, headers: Record<string, string> = {}, app = ctx.app) =>
  app.request('/v1/auth/code-attempts', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': ANDROID, ...headers },
    body: JSON.stringify({ kind: 'signup', step: 'requested', locale: 'en', ...body }),
  });
const rows = async (phone: string) =>
  (await ctx.db.select().from(s.authCodeAttempts)).filter((r) => r.phone === phone);
const codeOf = async (r: Response) => ((await r.json()) as ErrorJson).error.code;
const until = async (ok: () => Promise<boolean>) => {
  for (let i = 0; i < 50; i++) {
    if (await ok()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('did not happen');
};

async function member(role: RoleKey | null, over: { staff2fa?: boolean; cityId?: string | null } = {}) {
  n += 1;
  const uid = `ca-staff-${String(n)}`;
  const identity = {
    firebaseUid: uid,
    phone: `+91960000${String(n).padStart(4, '0')}`,
    email: `${uid}@example.com`,
    emailVerified: true,
  };
  const user = await ensureUser(ctx.db, identity);
  if (role) await grantRole(ctx.db, { userId: user.id, role, cityId: over.cityId ?? null, grantedBy: null });
  const token = ctx.verifier.add(`ca-staff-session-token-${String(n)}`, {
    ...identity,
    signInProvider: 'custom',
    staff2fa: over.staff2fa ?? true,
  });
  return { id: user.id, headers: { ...bearer(token), 'content-type': 'application/json' } };
}
const get = (headers: Record<string, string>, query = '') =>
  ctx.app.request(`/v1/admin/code-attempts${query}`, { headers });
const mark = (headers: Record<string, string>, id: string, body: Record<string, unknown> = {}) =>
  ctx.app.request(`/v1/admin/code-attempts/${id}/mark`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ markVersion: 0, mark: 'called', note: 'no_answer', ...body }),
  });

beforeAll(async () => {
  auth = new FakePasswordAuthority();
  ctx = await buildApp({ passwordAuth: auth, turnstile: new FakeTurnstile([HUMAN]) });
  await syncRbacCatalogue(ctx.db);
});
// Each test is a browser of its own: the limits are tested below.
beforeEach(async () => {
  ctx = await buildApp({ passwordAuth: auth, turnstile: new FakeTurnstile([HUMAN]) });
});

describe('POST /v1/auth/code-attempts', () => {
  it('notes the steps of a sign-up in one row, with the kind of device from the request', async () => {
    const phone = number();
    for (const body of [
      { step: 'requested' },
      { step: 'sent' },
      { step: 'confirm_failed', code: 'auth/invalid-verification-code' },
    ]) {
      const r = await report({ phone, ...body });
      expect(r.status).toBe(204);
      expect(await r.text()).toBe('');
      expect(r.headers.get('cache-control')).toBe('no-store');
    }
    expect(await rows(phone)).toMatchObject([
      { status: 'confirm_failed', failCode: 'auth/invalid-verification-code', deviceKind: 'mobile' },
    ]);
  });

  it('says the same for a number with an account and one without', async () => {
    const known = number();
    await ensureUser(ctx.db, { firebaseUid: 'ca-known', phone: known, email: null, emailVerified: false });
    const seen = await Promise.all(
      [known, number()].map(async (phone) => {
        const r = await report({ phone });
        // What differs between any two requests, whoever they are about.
        const own = ['x-request-id', 'ratelimit-remaining', 'ratelimit-reset'];
        return [r.status, await r.text(), [...r.headers].filter(([name]) => !own.includes(name))];
      }),
    );
    expect(seen[0]).toEqual(seen[1]);
  });

  it('refuses anything but an Indian mobile, a known step and a code without words', async () => {
    const phone = number();
    const bad: Record<string, unknown>[] = [
      { phone: '9876500000' },
      { phone: '+911234567890' },
      { phone: '+14155550100' },
      { phone: [phone] },
      { phone, kind: 'login' },
      { phone, step: 'finished' },
      { phone, step: 'send_failed' },
      { phone, step: 'send_failed', code: `the number ${phone} did not work` },
      { phone, step: 'sent', code: 'net/lost' },
      { phone, locale: 'fr' },
      { phone, userId: '0190b6a0-0000-7000-8000-000000000001' },
      { phone, status: 'finished' },
      { phone, mark: 'sorted' },
    ];
    for (const body of bad) expect((await report(body)).status, JSON.stringify(body)).toBe(400);
    expect(await rows(phone)).toEqual([]);
  });

  it('believes "confirmed" only with the token of that number’s code session', async () => {
    const phone = number();
    const token = (id: string, over = {}) =>
      bearer(
        ctx.verifier.add(`code-attempt-token-${id}`, {
          firebaseUid: `ca-${id}`,
          phone,
          staff2fa: false,
          ...over,
        }),
      );
    await report({ phone, step: 'sent' });
    for (const headers of [
      {},
      token('other-number', { phone: number() }),
      token('password', { signInProvider: 'custom' }),
      bearer('not-a-token-at-all-000'),
    ])
      expect((await report({ phone, step: 'confirmed' }, headers)).status).toBe(204);
    expect(await rows(phone)).toMatchObject([{ status: 'sent', userId: null }]);
    await report({ phone, step: 'confirmed' }, token('right'));
    expect(await rows(phone)).toMatchObject([{ status: 'confirmed', userId: null }]);
  });

  it('a signed-in person cannot confirm another number, nor hang their account on it', async () => {
    const [theirs, mine] = [number(), number()];
    const me = await ensureUser(ctx.db, {
      firebaseUid: 'ca-me',
      phone: mine,
      email: null,
      emailVerified: false,
    });
    const session = bearer(
      ctx.verifier.add('ca-me-phone-session-token', { firebaseUid: 'ca-me', phone: mine, staff2fa: false }),
    );
    for (const phone of [theirs, mine]) await report({ phone, step: 'sent', kind: 'reset' });
    const before = [await rows(theirs), await rows(mine)];
    expect((await report({ phone: theirs, step: 'confirmed', kind: 'reset' }, session)).status).toBe(204);
    expect([await rows(theirs), await rows(mine)]).toEqual(before);
    // The same token for its own number does both.
    await report({ phone: mine, step: 'confirmed', kind: 'reset' }, session);
    expect(await rows(mine)).toMatchObject([{ status: 'confirmed', userId: me.id }]);
  });

  it('stores no words of a stranger: a code that is not on our list becomes "auth/other"', async () => {
    const who = await member('support_agent');
    for (const code of [
      'auth/call-9876543210-for-your-refund',
      'api/CALL_9876543210_FOR_YOUR_REFUND',
      'js/CallThisNumberForYourRefund',
    ]) {
      const phone = number();
      expect((await report({ phone, step: 'send_failed', code })).status).toBe(204);
      expect(await rows(phone)).toMatchObject([{ status: 'send_failed', failCode: 'auth/other' }]);
    }
    const known = number();
    await report({ phone: known, step: 'send_failed', code: 'auth/error-code-39' });
    expect(await rows(known)).toMatchObject([{ failCode: 'auth/error-code-39' }]);
    const list = await (await get(who.headers, '?view=all&limit=100')).text();
    expect(list).not.toMatch(/refund/i);
  });

  describe('limits', () => {
    const from = (ip: string) => ({ 'x-forwarded-for': ip });
    /** Every key the limiter was asked with, by rule. */
    class Watched extends MemoryRateLimiter {
      readonly keys: Record<string, string> = {};
      override hit(...args: Parameters<MemoryRateLimiter['hit']>) {
        this.keys[args[0].name] = args[1];
        return super.hit(...args);
      }
    }
    async function site() {
      const limiter = new Watched();
      const alerts: string[] = [];
      const { app, verifier } = await buildApp({
        rateLimiter: limiter,
        keyring: TEST_KEYRING,
        opsAlert: (code) => Promise.resolve(alerts.push(code) > 0),
        env: { TRUSTED_PROXY_HOPS: '1' },
      });
      return { app, limiter, alerts, verifier };
    }
    const seenBy = async (r: Response) => [r.status, r.headers.get('ratelimit-remaining'), await r.text()];

    it('per number: past it nothing is written, and nothing tells it from any other number', async () => {
      const { app, limiter } = await site();
      const [full, other] = [number(), number()];
      await report({ phone: full }, from('203.0.113.7'), app);
      const key = limiter.keys[CODE_REPORTS_PER_NUMBER.name] ?? '';
      await limiter.hit(CODE_REPORTS_PER_NUMBER, key, CODE_REPORTS_PER_NUMBER.limit);
      const left = (used: number) => [204, String(CODE_REPORTS_PER_IP.limit - used), ''];
      expect(await seenBy(await report({ phone: full, kind: 'reset' }, from('203.0.113.7'), app))).toEqual(
        left(2),
      );
      expect((await rows(full)).map((r) => r.kind)).toEqual(['signup']);
      expect(await seenBy(await report({ phone: other }, from('203.0.113.7'), app))).toEqual(left(3));
      expect(await rows(other)).toHaveLength(1);
    });

    it('the key of a number is made with our secret: knowing the number is not enough to find it', async () => {
      const { app, limiter } = await site();
      const phone = number();
      await report({ phone }, {}, app);
      const key = limiter.keys[CODE_REPORTS_PER_NUMBER.name];
      expect(key).toBe(blindIndex(phone, TEST_KEYRING, 'code_attempt_number'));
      expect(key).not.toBe(createHash('sha256').update(phone).digest('hex'));
    });

    it('per address: told to wait, as everywhere', async () => {
      const { app, limiter } = await site();
      await limiter.hit(CODE_REPORTS_PER_IP, '203.0.113.7', CODE_REPORTS_PER_IP.limit);
      expect((await report({ phone: number() }, from('203.0.113.7'), app)).status).toBe(429);
      expect((await report({ phone: number() }, from('203.0.113.8'), app)).status).toBe(204);
    });

    it('per address: a few sign-ups fit, and one address cannot use up what everybody shares', () => {
      expect(CODE_REPORTS_PER_IP.limit).toBeGreaterThanOrEqual(10);
      expect(CODE_REPORTS_PER_IP.limit * 10).toBeLessThanOrEqual(CODE_REPORTS_ALL.limit);
    });

    it('per address: the addresses of one IPv6 line are one', async () => {
      const { app, limiter } = await site();
      await report({ phone: number() }, from('2001:db8:1:2::a'), app);
      const key = limiter.keys[CODE_REPORTS_PER_IP.name] ?? '';
      await limiter.hit(CODE_REPORTS_PER_IP, key, CODE_REPORTS_PER_IP.limit);
      for (const [ip, status] of [
        ['2001:DB8:1:2:ffff:1:2:3', 429],
        ['2001:db8:1:3::a', 204],
      ] as const)
        expect((await report({ phone: number() }, from(ip), app)).status).toBe(status);
    });

    it('a proven number is noted when strangers have used up the shared limits, and uses nothing of them', async () => {
      const { app, limiter, alerts, verifier } = await site();
      const phone = number();
      const token = verifier.add('ca-proof-session-token-1', {
        firebaseUid: 'ca-proof',
        phone,
        email: null,
        emailVerified: false,
        signInProvider: 'phone',
      });
      await report({ phone }, {}, app);
      const all = await limiter.hit(CODE_REPORTS_ALL, 'all', CODE_REPORTS_ALL.limit - 2);
      expect(all.remaining).toBe(1);
      const confirm = (headers = {}) => report({ phone, step: 'confirmed' }, headers, app);
      // Without the proof it says nothing, and costs nothing either.
      expect((await confirm()).status).toBe(204);
      expect(await rows(phone)).toMatchObject([{ status: 'requested' }]);
      expect((await limiter.hit(CODE_REPORTS_ALL, 'all')).allowed).toBe(true);
      const key = limiter.keys[CODE_REPORTS_PER_NUMBER.name] ?? '';
      await limiter.hit(CODE_REPORTS_PER_NUMBER, key, CODE_REPORTS_PER_NUMBER.limit);
      expect((await confirm(bearer(token))).status).toBe(204);
      expect(await rows(phone)).toMatchObject([{ status: 'confirmed' }]);
      expect(alerts).toEqual([]);
    });

    it('for everybody: a busy hour of real sign-ups fits, past it nothing is written and we are told, once', async () => {
      // Five reports a sign-up is much (asked, sent, one wrong code, right).
      expect(CODE_REPORTS_ALL.limit / 5).toBeGreaterThanOrEqual(40);
      expect(CODE_REPORTS_ALL.limit).toBeLessThanOrEqual(200);
      const { app, limiter, alerts } = await site();
      await limiter.hit(CODE_REPORTS_ALL, 'all', CODE_REPORTS_ALL.limit - 1);
      const [last, late] = [number(), number()];
      expect((await report({ phone: last }, {}, app)).status).toBe(204);
      expect(await rows(last)).toHaveLength(1);
      expect(alerts).toEqual([]);
      for (let i = 0; i < 3; i++) expect((await report({ phone: late }, {}, app)).status).toBe(204);
      expect(await rows(late)).toEqual([]);
      await until(() => Promise.resolve(alerts.length > 0));
      expect(alerts).toEqual(['code_reports_full']);
      expect(opsFixedMessage('code_reports_full', 'en').value).toContain(String(CODE_REPORTS_ALL.limit));
    });

    describe('a flood that goes on, on the limiter of the live site', () => {
      afterEach(() => {
        vi.useRealTimers();
      });
      async function flooded(reached: () => boolean) {
        vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 24, 0, 10) });
        const alerts: number[] = [];
        const { store: redis } = fakeRedis();
        const build = () =>
          buildApp({
            rateLimiter: new RedisRestRateLimiter(redis, () => Date.now()),
            env: { TRUSTED_PROXY_HOPS: '1' },
            opsAlert: () => {
              alerts.push(new Date().getUTCHours());
              return Promise.resolve(reached());
            },
          });
        // Two instances of the API share the store.
        const apps = [await build(), await build()];
        const limiter = new RedisRestRateLimiter(redis, () => Date.now());
        /** Ten minutes of it: many reports from many addresses. */
        const tenMinutes = async () => {
          await limiter.hit(CODE_REPORTS_ALL, 'all', CODE_REPORTS_ALL.limit);
          for (const { app } of [...apps, ...apps]) {
            const phone = number();
            await report({ phone }, from(`198.51.${phone.slice(-4, -2)}.${phone.slice(-2)}`), app);
          }
          await new Promise((r) => setTimeout(r, 5));
          vi.setSystemTime(Date.now() + 600_000);
        };
        return { alerts, tenMinutes };
      }

      it('is told once in every six hours, however many reports are refused', async () => {
        const { alerts, tenMinutes } = await flooded(() => true);
        for (let i = 0; i < 6 * 19; i++) await tenMinutes(); // 19 hours
        expect(alerts).toEqual([0, 6, 12, 18]);
      });

      it('is told again when the message reached nobody', async () => {
        let up = false;
        const { alerts, tenMinutes } = await flooded(() => up);
        await tenMinutes();
        const tries = alerts.length;
        expect(tries).toBeGreaterThan(0);
        up = true;
        for (let i = 0; i < 6; i++) await tenMinutes();
        expect(alerts).toHaveLength(tries + 1);
      });
    });

    it('a store that does not answer refuses', () => {
      for (const rule of [CODE_REPORTS_PER_NUMBER, CODE_REPORTS_PER_IP, CODE_REPORTS_ALL])
        expect(rule.failClosed).toBe(true);
    });
  });

  it('a database that does not take it is logged without the number, and answered as always', async () => {
    const lines: string[] = [];
    const phone = number();
    const app = await buildApp();
    setLogSink((...line: unknown[]) => void lines.push(JSON.stringify(line)));
    const broken = new Proxy(app.db, {
      get: (db, key): unknown =>
        key === 'transaction'
          ? () => Promise.reject(new Error(`no table for ${phone}`))
          : Reflect.get(db, key),
    });
    const { createApp } = await import('../src/app');
    const { loadConfig } = await import('../src/config');
    const down = createApp({
      config: loadConfig({ NODE_ENV: 'test', DATABASE_POOL_URL: 'postgres://test' }),
      db: broken,
      verifier: app.verifier,
      rateLimiter: new MemoryRateLimiter(),
    } as never);
    expect((await report({ phone }, {}, down)).status).toBe(204);
    setLogSink(() => undefined);
    expect(lines.join()).toContain('code_attempt_failed');
    expect(lines.join()).not.toContain(phone.slice(3));
  });
});

describe('a sign-in finishes the attempt', () => {
  it('and takes the number out of it', async () => {
    const phone = number();
    const user = await ensureUser(ctx.db, {
      firebaseUid: 'ca-done',
      phone,
      email: null,
      emailVerified: false,
    });
    auth.add('ca-done@example.com', 'ca-done', PASSWORD);
    await report({ phone, step: 'sent' });
    const token = ctx.verifier.add('ca-done-phone-session-token', {
      firebaseUid: 'ca-done',
      phone,
      staff2fa: false,
    });
    const r = await ctx.app.request('/v1/auth/password', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...bearer(token) },
      body: JSON.stringify({ identifier: phone, password: PASSWORD }),
    });
    expect(r.status).toBe(200);
    await until(async () => (await rows(phone)).length === 0);
    const mine = (await ctx.db.select().from(s.authCodeAttempts)).filter((a) => a.userId === user.id);
    expect(mine).toMatchObject([{ status: 'finished', phone: null }]);
  });

  it('a wrong password does not', async () => {
    const phone = number();
    await ensureUser(ctx.db, { firebaseUid: 'ca-wrong', phone, email: null, emailVerified: false });
    auth.add('ca-wrong@example.com', 'ca-wrong', PASSWORD);
    await report({ phone, step: 'sent' });
    await ctx.app.request('/v1/auth/password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ identifier: phone, password: 'not-it-at-all', turnstileToken: HUMAN }),
    });
    expect(await rows(phone)).toMatchObject([{ status: 'sent' }]);
  });
});

describe('the staff list and the mark', () => {
  it('super admin, operations manager and support agent, and nobody else', async () => {
    const phone = number();
    await report({ phone, step: 'send_failed', code: 'net/lost' });
    const [row] = await rows(phone);
    const [state] = await ctx.db
      .insert(s.states)
      .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
      .returning();
    const [city] = await ctx.db
      .insert(s.cities)
      .values({ stateId: state!.id, code: 'RPR', slug: 'raipur', name: 'Raipur', status: 'live' })
      .returning();
    const allowed: RoleKey[] = ['super_admin', 'ops_manager', 'support_agent'];
    const staffRoles = (Object.keys(ROLES) as RoleKey[]).filter((r) => ROLES[r].staff);
    expect(staffRoles.length).toBeGreaterThan(6);
    let version = 0;
    for (const role of staffRoles) {
      const cityId = ROLES[role].scope === 'city' ? city!.id : null;
      const who = await member(role, { cityId });
      const may = allowed.includes(role);
      const list = await get(who.headers);
      expect([role, list.status]).toEqual([role, may ? 200 : 403]);
      expect((await list.text()).includes(phone), role).toBe(may);
      const marked = await mark(who.headers, row!.id, { markVersion: version });
      expect([role, marked.status]).toEqual([role, may ? 200 : 403]);
      if (may) version += 1;
    }
    const customer = await member(null);
    expect((await get(customer.headers)).status).toBe(403);
    expect((await mark(customer.headers, row!.id)).status).toBe(403);
    expect((await get({})).status).toBe(401);
    expect((await mark({ 'content-type': 'application/json' }, row!.id)).status).toBe(401);
    // The password alone does not open it.
    const half = await member('super_admin', { staff2fa: false });
    expect(await codeOf(await get(half.headers))).toBe('STAFF_2FA_REQUIRED');
  });

  it('numbers of customers, partners and staff reach nobody without customers:read_pii, in neither list', async () => {
    const [stuck, customer, resetting] = [number(), number(), number()];
    const colleague = await member('support_agent');
    const [team] = (await ctx.db.select().from(s.users)).filter((u) => u.id === colleague.id);
    for (const [phone, uid] of [
      [customer, 'ca-cust-1'],
      [resetting, 'ca-cust-2'],
    ] as const)
      await ensureUser(ctx.db, {
        firebaseUid: uid,
        phone,
        email: `${uid}@example.com`,
        emailVerified: false,
      });
    for (const body of [
      { phone: stuck },
      { phone: customer },
      { phone: resetting, kind: 'reset' },
      { phone: team!.phone, kind: 'staff' },
    ])
      await report(body);
    const hidden = [customer, resetting, team!.phone!];
    for (const role of ['ops_manager', 'support_agent', 'super_admin'] as const) {
      const who = await member(role);
      const reads = (ROLES[role].permissions as readonly string[]).includes('customers:read_pii');
      expect(reads).toBe(role === 'super_admin');
      for (const view of ['unfinished', 'all']) {
        const text = await (await get(who.headers, `?view=${view}&limit=100`)).text();
        expect(text, `${role} ${view}`).toContain(stuck);
        expect(text).toContain(reads ? customer : `••••••${customer.slice(-4)}`);
        for (const phone of hidden)
          if (!reads) expect(text, `${role} ${view} ${phone}`).not.toContain(phone.slice(3));
      }
    }
  });

  it('answers what the screen expects, both lists, never from a cache', async () => {
    const phone = number();
    await report({ phone, step: 'confirm_failed', code: 'auth/code-expired' }); // dropped: no code was asked for
    await report({ phone, step: 'sent', locale: 'hi' });
    await report({ phone, step: 'confirm_failed', code: 'auth/code-expired', locale: 'hi' });
    const who = await member('support_agent');
    const res = await get(who.headers);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const item = CodeAttemptListDto.parse(await res.json()).items.find((i) => i.phone === phone);
    expect(item).toMatchObject({
      kind: 'signup',
      status: 'confirm_failed',
      failStep: 'confirm',
      language: 'hi',
      deviceKind: 'mobile',
      phoneMasked: false,
      account: 'none',
      mark: null,
      markVersion: 0,
    });
    expect(item?.requestedAt).toMatch(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/);
    await report({ phone: number(), kind: 'reset' });
    const all = CodeAttemptListDto.parse(await (await get(who.headers, '?view=all&limit=1')).json());
    expect(all.items).toMatchObject([{ kind: 'reset' }]);
    expect(all.nextCursor).not.toBeNull();
    for (const bad of ['?view=mine', '?limit=0', '?limit=1000', '?phone=1'])
      expect((await get(who.headers, bad)).status, bad).toBe(400);
  });

  it('the second of two staff is told, an unknown row is a 404, and only codes are taken', async () => {
    const phone = number();
    await report({ phone });
    const [row] = await rows(phone);
    const [a, b] = [await member('support_agent'), await member('ops_manager')];
    const first = await mark(a.headers, row!.id);
    expect(await first.json()).toEqual({ mark: 'called', note: 'no_answer', markVersion: 1 });
    const second = await mark(b.headers, row!.id);
    expect(second.status).toBe(409);
    expect(await codeOf(second)).toBe('STALE_MARK');
    expect((await mark(a.headers, '00000000-0000-7000-8000-000000000000')).status).toBe(404);
    for (const bad of [
      { mark: 'done' },
      { note: 'free text' },
      { note: undefined },
      { phone },
      { markVersion: -1 },
    ])
      expect((await mark(a.headers, row!.id, { markVersion: 1, ...bad })).status).toBe(400);
  });
});
