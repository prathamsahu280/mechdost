/**
 * Q-SEC-3 (founder 2026-12-03): instead of a hard 15-minute lock, each miss past the first three makes the next try
 * of that typed identifier wait longer (2 s → 5 min; 429 + Retry-After, never sent to Firebase), and the account keeps
 * a hidden count across its phone and email (a try inside it is answered like a wrong password, never checked), so
 * nothing on the wire links the two identifiers (security review 2026-12-03). An unknown identifier behaves the same;
 * a successful sign-in clears the counts; the store failing refuses.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureUser, grantRole } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import {
  SIGNIN_DISABLE_AFTER_MISSES,
  SIGNIN_FREE_MISSES,
  SIGNIN_SUGGEST_RESET_MISSES,
  signInWaitSeconds,
} from '@mechdost/shared/auth';
import { MemorySignInThrottle, type SignInThrottle } from '../src/auth/signin-throttle';
import { RateLimitUnavailable } from '../src/rate-limit/limiter';
import { bearer, buildApp, FakePasswordAuthority, FakeTurnstile, type ErrorJson } from './helpers';

const HUMAN = 'turnstile-ok-0000000000';
let clock = Date.now();
const now = () => clock;
const advance = (seconds: number) => {
  clock += seconds * 1000;
};

let ctx: Awaited<ReturnType<typeof buildApp>>;
let auth: FakePasswordAuthority;

async function account(n: string, opts: { staff?: boolean } = {}) {
  const firebaseUid = `thr-${n}`;
  const phone = `+9198666666${n}`;
  const email = `thr-${n}@example.com`;
  const user = await ensureUser(ctx.db, { firebaseUid, phone, email, emailVerified: true });
  auth.add(email, firebaseUid, 'Raipur@2026');
  if (opts.staff) await grantRole(ctx.db, { userId: user.id, role: 'super_admin', grantedBy: null });
  return { user, firebaseUid, phone, email };
}

// A new address per request: the per-IP limits (60 an hour) are not what these tests are about.
let ipN = 0;
const nextIp = () => {
  ipN += 1;
  return `198.51.${String(Math.floor(ipN / 250))}.${String((ipN % 250) + 1)}`;
};

const signIn = (
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
  app: Awaited<ReturnType<typeof buildApp>>['app'] = ctx.app,
) =>
  app.request('/v1/auth/password', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': nextIp(), ...headers },
    body: JSON.stringify({ turnstileToken: HUMAN, ...body }),
  });

const codeOf = async (r: Response) => ((await r.json()) as ErrorJson).error.code;

beforeAll(async () => {
  auth = new FakePasswordAuthority();
  ctx = await buildApp({
    passwordAuth: auth,
    turnstile: new FakeTurnstile([HUMAN]),
    signInThrottle: new MemorySignInThrottle(now),
    env: { TRUSTED_PROXY_HOPS: '1' },
  });
});

describe('sign-in: per-account count with growing delays', () => {
  it('the phone and the email of one account share one guess budget (hidden, answered as a wrong password)', async () => {
    const a = await account('01');
    // Four misses, alternating how the account is named: two per identifier (no visible wait on either), four on the
    // account, which starts the account's 2 s wait.
    await signIn({ identifier: a.phone, password: 'wrong-1' });
    await signIn({ identifier: a.email, password: 'wrong-2' });
    await signIn({ identifier: '98666 66601', password: 'wrong-3' });
    expect((await signIn({ identifier: a.email.toUpperCase(), password: 'wrong-4' })).status).toBe(401);
    // Even the right password is not checked against the account during its wait: an ordinary 401.
    const before = auth.checks.length;
    const held = await signIn({ identifier: a.phone, password: 'Raipur@2026' });
    expect(held.status).toBe(401);
    expect(await codeOf(held)).toBe('INVALID_CREDENTIALS');
    expect(held.headers.get('retry-after')).toBeNull();
    expect(auth.checks.slice(before)).toEqual(['no-account@invalid.mechdost.example']);
    // When the account's wait is over, the right password works and clears both counts.
    advance(2);
    expect((await signIn({ identifier: a.phone, password: 'Raipur@2026' })).status).toBe(200);
  });

  it('nothing links identifiers: misses on the email, then one try on the phone, looks like a miss on a stranger', async () => {
    const a = await account('11');
    for (let i = 0; i <= SIGNIN_FREE_MISSES; i++)
      await signIn({ identifier: a.email, password: `w-${String(i)}` });
    // The account is now inside its wait. One try on its phone vs one try on an unrelated account's phone and on a
    // number nobody has: same status, code, headers and Firebase work.
    const b = await account('12');
    const look = async (identifier: string) => {
      const before = auth.checks.length;
      const r = await signIn({ identifier, password: 'Raipur@2026-not' });
      return {
        status: r.status,
        code: await codeOf(r),
        retry: r.headers.get('retry-after'),
        rateHeaders: [...r.headers.keys()].filter((h) => h.startsWith('ratelimit')).sort(),
        firebaseCalls: auth.checks.length - before,
      };
    };
    const linked = await look(a.phone);
    expect(linked).toEqual(await look(b.phone));
    expect(linked).toEqual(await look('+919866666699'));
    expect(linked.status).toBe(401);
  });

  it('follows the schedule: 3 free tries, then 2 s, 5 s, 15 s, 30 s, 60 s, 120 s, 300 s', async () => {
    const a = await account('02');
    const expected = [0, 0, 2, 5, 15, 30, 60, 120, 300, 300];
    for (const wait of expected) {
      const miss = await signIn({ identifier: a.email, password: 'wrong' });
      expect(miss.status).toBe(401);
      if (wait > 0) {
        advance(wait - 1);
        const early = await signIn({ identifier: a.email, password: 'wrong' });
        expect(early.status).toBe(429);
        expect(early.headers.get('retry-after')).toBe('1');
        advance(1);
      }
    }
  });

  it('a try inside the wait is 429 with Retry-After and the seconds in the body, and never reaches Firebase', async () => {
    const a = await account('03');
    for (let i = 0; i <= SIGNIN_FREE_MISSES; i++)
      await signIn({ identifier: a.email, password: `w-${String(i)}` });
    const checks = auth.checks.length;
    const res = await signIn({ identifier: a.email, password: 'Raipur@2026' });
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('2');
    const body = (await res.json()) as ErrorJson & { error: { details?: { retryAfterSeconds?: number } } };
    expect(body.error.code).toBe('ACCOUNT_LOCKED');
    expect(body.error.details).toEqual({ retryAfterSeconds: 2 });
    expect(auth.checks.length).toBe(checks);
    // A refused try neither counts nor extends the wait: the right password works as soon as it ends.
    advance(2);
    expect((await signIn({ identifier: a.email, password: 'Raipur@2026' })).status).toBe(200);
  });

  it('a successful sign-in clears the count', async () => {
    const a = await account('04');
    for (let i = 0; i < SIGNIN_FREE_MISSES - 1; i++)
      await signIn({ identifier: a.phone, password: `w-${String(i)}` });
    expect((await signIn({ identifier: a.email, password: 'Raipur@2026' })).status).toBe(200);
    // Three free misses again, no wait in between.
    for (let i = 0; i < SIGNIN_FREE_MISSES - 1; i++)
      expect((await signIn({ identifier: a.phone, password: `again-${String(i)}` })).status).toBe(401);
  });

  it('an unknown identifier behaves exactly like an account: same answers, same Firebase work, same waits', async () => {
    const a = await account('05');
    const known: { status: number; code: string; retry: string | null }[] = [];
    const unknown: typeof known = [];
    const run = async (identifier: string, out: typeof known) => {
      for (let i = 0; i < 5; i++) {
        const r = await signIn({ identifier, password: `w-${String(i)}` });
        out.push({ status: r.status, code: await codeOf(r), retry: r.headers.get('retry-after') });
      }
    };
    const before = auth.checks.length;
    await run(a.email, known);
    const mid = auth.checks.length;
    await run('nobody-05@example.com', unknown);
    expect(unknown).toEqual(known);
    expect(auth.checks.length - mid).toBe(mid - before);
  });

  it('parallel guesses: at most the free misses reach Firebase at once', async () => {
    const a = await account('06');
    const before = auth.checks.length;
    const results = await Promise.all(
      Array.from({ length: 10 }, async (_, i) =>
        signIn({ identifier: a.phone, password: `guess-${String(i)}` }),
      ),
    );
    expect(auth.checks.length - before).toBeLessThanOrEqual(SIGNIN_FREE_MISSES);
    expect(results.filter((r) => r.status === 429)).toHaveLength(10 - SIGNIN_FREE_MISSES);
  });

  it('lock-out-a-victim: an attacker keeping the account at the cap delays the owner only by the current wait', async () => {
    const a = await account('07');
    // The attacker burns the account up to the 5-minute cap and keeps re-arming it at each expiry.
    for (let n = 1; n < SIGNIN_SUGGEST_RESET_MISSES; n++) {
      await signIn({ identifier: a.email, password: 'attacker' });
      advance(signInWaitSeconds(n));
    }
    await signIn({ identifier: a.email, password: 'attacker' }); // re-armed: 300 s from now
    advance(120);
    // The owner tries the same email in the middle of the wait: refused, told how long, the try costs them nothing.
    const owner = await signIn({ identifier: a.email, password: 'Raipur@2026' });
    expect(owner.status).toBe(429);
    expect(Number(owner.headers.get('retry-after'))).toBe(180);
    // By phone, the account's hidden wait answers like a wrong password (residual, decisions 2026-12-03), and still
    // does not extend anything.
    expect((await signIn({ identifier: a.phone, password: 'Raipur@2026' })).status).toBe(401);
    // The attacker fires again inside the wait: refused too, and the wait does not grow.
    expect((await signIn({ identifier: a.email, password: 'attacker-2' })).status).toBe(429);
    advance(180);
    // At the end of the wait the owner is first through and the count is cleared.
    expect((await signIn({ identifier: a.email, password: 'Raipur@2026' })).status).toBe(200);
    expect((await signIn({ identifier: a.email, password: 'attacker-3' })).status).toBe(401);
    expect((await signIn({ identifier: a.email, password: 'attacker-4' })).status).toBe(401);
  });

  it('a fresh Firebase session of the same account (just reset by phone code) skips the wait and clears it', async () => {
    const a = await account('08');
    for (let i = 0; i < 8; i++) {
      await signIn({ identifier: a.email, password: `attacker-${String(i)}` });
      if (i < 7) advance(60); // the eighth miss leaves a 60 s wait running
    }
    expect((await signIn({ identifier: a.email, password: 'Raipur@2026' })).status).toBe(429);
    // Someone else's fresh session proves nothing about this account.
    const other = ctx.verifier.add('throttle-fresh-other-account-08', { firebaseUid: 'thr-someone-else' });
    expect((await signIn({ identifier: a.email, password: 'Raipur@2026' }, bearer(other))).status).toBe(429);
    // A session of this account, but not fresh (older than 5 minutes), proves nothing either.
    const stale = ctx.verifier.add('throttle-stale-session-08-abc', {
      firebaseUid: a.firebaseUid,
      authTime: Math.floor(Date.now() / 1000) - 3600,
      signInProvider: 'password',
    });
    expect((await signIn({ identifier: a.email, password: 'Raipur@2026' }, bearer(stale))).status).toBe(429);
    const fresh = ctx.verifier.add('throttle-fresh-session-08-abc', {
      firebaseUid: a.firebaseUid,
      signInProvider: 'password',
    });
    expect((await signIn({ identifier: a.email, password: 'Raipur@2026' }, bearer(fresh))).status).toBe(200);
  });

  it('staff: the second (phone code) call shares the count and recovers from a wait with its fresh phone session', async () => {
    const a = await account('09', { staff: true });
    expect(await (await signIn({ identifier: a.email, password: 'Raipur@2026' })).json()).toEqual({
      status: 'staff_code',
      phone: a.phone,
    });
    // Someone guesses the phone between the two steps and starts the account's wait: the email's right password is
    // then answered like a wrong one (hidden wait).
    for (let i = 0; i <= SIGNIN_FREE_MISSES; i++)
      await signIn({ identifier: a.phone, password: `attacker-${String(i)}` });
    expect((await signIn({ identifier: a.email, password: 'Raipur@2026' })).status).toBe(401);
    const code = ctx.verifier.add('throttle-staff-09-phone-token', {
      firebaseUid: a.firebaseUid,
      phone: a.phone,
    });
    const done = await signIn({ identifier: a.email, password: 'Raipur@2026' }, bearer(code));
    expect(done.status).toBe(200);
    expect(((await done.json()) as { status: string }).status).toBe('signed_in');
  });

  it('100 misses in a row stop the password for 24 h (NIST); answers stay unlinkable; the escape still signs in', async () => {
    const a = await account('13');
    for (let n = 1; n <= SIGNIN_DISABLE_AFTER_MISSES; n++) {
      expect((await signIn({ identifier: a.email, password: `attacker-${String(n)}` })).status).toBe(401);
      if (n < SIGNIN_DISABLE_AFTER_MISSES) advance(signInWaitSeconds(n));
    }
    // The ceiling: a day, even for the right password, and the form is told to reset.
    advance(3_600);
    const stopped = await signIn({ identifier: a.email, password: 'Raipur@2026' });
    expect(stopped.status).toBe(429);
    expect(stopped.headers.get('retry-after')).toBe(String(86_400 - 3_600));
    const audits = (await ctx.db.select().from(s.auditLog)).filter(
      (r) => r.action === 'auth.locked' && r.actorUserId === a.user.id,
    );
    expect(audits.length).toBeGreaterThanOrEqual(2); // the 5-minute cap (10th) and the ceiling (100th)
    // The phone of the same account answers like a stranger's phone: nothing links them.
    const b = await account('14');
    const look = async (identifier: string, password: string) => {
      const before = auth.checks.length;
      const r = await signIn({ identifier, password });
      return {
        status: r.status,
        code: await codeOf(r),
        retry: r.headers.get('retry-after'),
        firebaseCalls: auth.checks.length - before,
      };
    };
    // Even with the right password, the held account's phone looks exactly like a wrong password on a stranger.
    const held = await look(a.phone, 'Raipur@2026');
    expect(held).toEqual(await look(b.phone, 'not-the-password'));
    expect(held.status).toBe(401);
    // The owner's escape: a phone-code reset gives a fresh session of the account, which gets them in at once.
    const fresh = ctx.verifier.add('throttle-fresh-session-13-ceiling', {
      firebaseUid: a.firebaseUid,
      signInProvider: 'password',
    });
    expect((await signIn({ identifier: a.email, password: 'Raipur@2026' }, bearer(fresh))).status).toBe(200);
    expect((await signIn({ identifier: a.phone, password: 'Raipur@2026' })).status).toBe(200);
  });

  it('105 tries: exactly one ceiling audit row; tries held by the account write no more than a stranger’s miss', async () => {
    const a = await account('15');
    const rows = async (userId: string | null, action: string) =>
      (await ctx.db.select().from(s.auditLog)).filter((r) => r.action === action && r.actorUserId === userId)
        .length;
    // 100 misses spread over the email and the phone: the account reaches the ceiling, each identifier only 50.
    for (let n = 1; n <= SIGNIN_DISABLE_AFTER_MISSES; n++) {
      await signIn({ identifier: n % 2 ? a.email : a.phone, password: `attacker-${String(n)}` });
      if (n < SIGNIN_DISABLE_AFTER_MISSES) advance(signInWaitSeconds(n));
    }
    const lockedAfter100 = await rows(a.user.id, 'auth.locked');
    // The account's 10th miss (cap is per identifier: 10th on each of email and phone) and the account's 100th.
    expect(lockedAfter100).toBe(3);
    advance(301); // past the identifiers' own 5-minute waits; the account's 24 h stop still runs
    // Five more tries are held by the account: answered as wrong passwords, and no extra audit row each.
    const failedBefore = await rows(a.user.id, 'auth.password_failed');
    for (let i = 0; i < 5; i++) {
      const r = await signIn({ identifier: i % 2 ? a.email : a.phone, password: 'Raipur@2026' });
      expect(r.status).toBe(401);
      advance(301);
    }
    expect(await rows(a.user.id, 'auth.locked')).toBe(lockedAfter100);
    expect((await rows(a.user.id, 'auth.password_failed')) - failedBefore).toBe(5); // one per miss, like anyone
  });

  it('H1: a sent token is verified on every path: a held account and an open one cost the same outbound calls', async () => {
    const a = await account('16');
    const b = await account('17');
    // The attacker's own valid (but not fresh for these accounts) session token is sent with every try.
    const mine = ctx.verifier.add('throttle-attacker-own-token-16', { firebaseUid: 'thr-attacker' });
    for (let i = 0; i < SIGNIN_FREE_MISSES; i++)
      await signIn({ identifier: a.email, password: `w-${String(i)}` });
    const calls = async (identifier: string) => {
      const v = ctx.verifier.calls.length;
      const c = auth.checks.length;
      const r = await signIn({ identifier, password: 'not-it' }, bearer(mine));
      return { status: r.status, verify: ctx.verifier.calls.length - v, check: auth.checks.length - c };
    };
    const held = await calls(a.phone); // the account's hidden wait
    const open = await calls(b.phone); // nothing held
    expect(held).toEqual(open);
    expect(held).toMatchObject({ status: 401, check: 1 });
    expect(held.verify).toBeGreaterThan(0); // the token was checked on the held path too, like on the open one
  });

  it('M1: the escape works 3 times a day per account, and the try still counts (only a right password clears)', async () => {
    const a = await account('18');
    let n = 0;
    const token = () => {
      n += 1;
      return ctx.verifier.add(`throttle-escape-18-session-${String(n)}`, { firebaseUid: a.firebaseUid });
    };
    for (let i = 0; i < SIGNIN_FREE_MISSES; i++)
      await signIn({ identifier: a.email, password: `w-${String(i)}` });
    // Three escapes with a wrong password: each skips the wait, each is counted (the wait keeps growing).
    for (let i = 0; i < 3; i++) {
      const r = await signIn({ identifier: a.email, password: `holder-${String(i)}` }, bearer(token()));
      expect(r.status).toBe(401);
    }
    const waiting = await signIn({ identifier: a.email, password: 'Raipur@2026' });
    expect(waiting.status).toBe(429);
    expect(Number(waiting.headers.get('retry-after'))).toBe(signInWaitSeconds(SIGNIN_FREE_MISSES + 3));
    // The 4th escape of the day is refused: the wait stands, even for the right password.
    expect((await signIn({ identifier: a.email, password: 'Raipur@2026' }, bearer(token()))).status).toBe(
      429,
    );
  });

  it('only failed escapes use the budget: 5 successful escapes during an attack all sign in; the 4th failed one is refused', async () => {
    const a = await account('19');
    let n = 0;
    const token = () => {
      n += 1;
      return ctx.verifier.add(`throttle-escape-19-session-${String(n)}`, { firebaseUid: a.firebaseUid });
    };
    const strangerRebuildsTheWait = async () => {
      for (let i = 0; i < SIGNIN_FREE_MISSES; i++)
        await signIn({ identifier: a.email, password: `stranger-${String(n)}-${String(i)}` });
      expect((await signIn({ identifier: a.email, password: 'Raipur@2026' })).status).toBe(429);
    };
    for (let round = 0; round < 5; round++) {
      await strangerRebuildsTheWait();
      const owner = await signIn({ identifier: a.email, password: 'Raipur@2026' }, bearer(token()));
      expect(owner.status).toBe(200);
    }
    // Failed escapes do use it: three go through (and count), the fourth is refused.
    await strangerRebuildsTheWait();
    for (let i = 0; i < 3; i++)
      expect(
        (await signIn({ identifier: a.email, password: `holder-${String(i)}` }, bearer(token()))).status,
      ).toBe(401);
    expect((await signIn({ identifier: a.email, password: 'holder-x' }, bearer(token()))).status).toBe(429);
  });

  it('fails closed: when the store cannot answer, sign-in refuses with 503 and Firebase is not asked', async () => {
    const a = await account('10');
    const broken: SignInThrottle = {
      take: () => Promise.reject(new RateLimitUnavailable()),
      clear: () => Promise.reject(new RateLimitUnavailable()),
    };
    const other = await buildApp({
      passwordAuth: auth,
      turnstile: new FakeTurnstile([HUMAN]),
      signInThrottle: broken,
    });
    const checks = auth.checks.length;
    const res = await signIn({ identifier: a.email, password: 'Raipur@2026' }, {}, other.app);
    expect(res.status).toBe(503);
    expect(auth.checks.length).toBe(checks);
  });
});
