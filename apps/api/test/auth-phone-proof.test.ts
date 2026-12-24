/**
 * The end of sign-up without a second robot check (founder 2026-12-24, spec 01 "A confirmed SMS code is the proof"): on
 * `POST /v1/auth/password` the ID token of a phone-code session stands in for Cloudflare, only for the account and the number it was
 * made for, for ten minutes, a few times, and never for staff. In every other case Cloudflare is needed as before.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { ensureUser, grantRole } from '@mechdost/db/repo';
import * as s from '@mechdost/db/schema';
import { seedRaipurDemo, type DemoFixture } from '@mechdost/db/demo-seed';
import { PHONE_PROOF_MAX_AGE_SECONDS, SIGNIN_FREE_MISSES } from '@mechdost/shared/auth';
import { PHONE_PROOF_PER_SESSION, SIGNIN_ESCAPE_PER_ACCOUNT } from '../src/routes/auth';
import { MemoryRateLimiter, RateLimitUnavailable } from '../src/rate-limit/limiter';
import { TokenError, type VerifiedToken } from '../src/auth/token-verifier';
import { bearer, buildApp, FakePasswordAuthority, FakeTurnstile, type ErrorJson } from './helpers';

const fixture = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../../packages/db/seed/raipur-demo.json', import.meta.url)), 'utf8'),
) as DemoFixture;
const HUMAN = 'turnstile-ok-0000000000';
const PASSWORD = 'Raipur@2026';
const nowSeconds = () => Math.floor(Date.now() / 1000);

/** Cloudflare, and how often it was asked. */
class CountedTurnstile extends FakeTurnstile {
  asked = 0;
  override verifyFor(input: { token?: string | undefined }): Promise<boolean> {
    if (input.token) this.asked += 1;
    return super.verifyFor(input);
  }
}

let ctx: Awaited<ReturnType<typeof buildApp>>;
let auth: FakePasswordAuthority;
let turnstile: CountedTurnstile;

beforeAll(async () => {
  auth = new FakePasswordAuthority();
  turnstile = new CountedTurnstile([HUMAN]);
  ctx = await buildApp({ passwordAuth: auth, turnstile });
  await seedRaipurDemo(ctx.db, fixture);
});

/** Someone at the last step of sign-up: the code made the profile row, the password was linked a moment ago. */
async function newCustomer(n: string) {
  const firebaseUid = `pp-${n}`;
  const phone = `+9197777777${n}`;
  const email = `pp-${n}@example.com`;
  const user = await ensureUser(ctx.db, { firebaseUid, phone, email: null, emailVerified: false });
  auth.add(email, firebaseUid, PASSWORD);
  return { user, firebaseUid, phone, email };
}
type Someone = Awaited<ReturnType<typeof newCustomer>>;

/**
 * The token of the SMS-code session. `revoked` (the default) is what Firebase makes of it: linking a password moves the
 * account's `tokensValidAfterTime`, so the token fails a revocation check from then on (seen on the Auth Emulator, 2026-12-24).
 */
function codeSession(a: Someone, over: Partial<VerifiedToken> & { id?: string; revoked?: boolean } = {}) {
  const { id = 'a', revoked = true, ...identity } = over;
  const token = ctx.verifier.add(`${a.firebaseUid}-phone-session-token-${id}`, {
    firebaseUid: a.firebaseUid,
    phone: a.phone,
    staff2fa: false,
    ...identity,
  });
  if (revoked) ctx.verifier.revoked.set(token, 'TOKEN_REVOKED');
  return bearer(token);
}

const finish = (app: typeof ctx.app, body: Record<string, unknown>, headers: Record<string, string> = {}) =>
  app.request('/v1/auth/password', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ password: PASSWORD, ...body }),
  });
const post = (body: Record<string, unknown>, headers?: Record<string, string>) =>
  finish(ctx.app, body, headers);
const codeOf = async (r: Response) => ((await r.json()) as ErrorJson).error.code;

/** Refused as a failed bot check, before Firebase was asked about the password. */
async function expectNeedsCloudflare(r: Response, checksBefore: number) {
  expect(r.status).toBe(400);
  expect(await codeOf(r)).toBe('TURNSTILE_FAILED');
  expect(auth.checks.length).toBe(checksBefore);
}

describe('a confirmed SMS code stands in for Cloudflare', () => {
  it('a new customer is signed in with the code session alone, and Cloudflare is not asked', async () => {
    const a = await newCustomer('01');
    const r = await post({ identifier: a.phone }, codeSession(a));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({
      status: 'signed_in',
      customToken: 'ct:pp-01:{}',
      resumeKey: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) as string,
      me: expect.objectContaining({ phone: a.phone }) as unknown,
    });
    expect(turnstile.asked).toBe(0);
    // An ordinary sign-in in every other respect: it stands in the device list.
    const devices = await ctx.db.select().from(s.userSessions);
    expect(devices.filter((d) => d.userId === a.user.id)).toHaveLength(1);
  });

  it('works to the last second of the ten minutes, and for the end of a password reset by phone', async () => {
    const a = await newCustomer('02');
    const almostOld = { authTime: nowSeconds() - PHONE_PROOF_MAX_AGE_SECONDS + 5 };
    expect((await post({ identifier: a.phone }, codeSession(a, almostOld))).status).toBe(200);
  });

  it('shop and workshop people are let in too: only staff have a second step to keep', async () => {
    const a = await newCustomer('03');
    const [shop] = await ctx.db.select().from(s.shops).limit(1);
    await grantRole(ctx.db, {
      userId: a.user.id,
      role: 'seller_owner',
      shopId: shop?.id ?? '',
      grantedBy: null,
    });
    expect((await post({ identifier: a.phone }, codeSession(a))).status).toBe(200);
  });
});

describe('Cloudflare is needed as before', () => {
  const refused: [string, (a: Someone) => Promise<Record<string, string>> | Record<string, string>][] = [
    ['no token', () => ({})],
    [
      'a password session (the one the browser holds after the link)',
      (a) => codeSession(a, { signInProvider: 'password' }),
    ],
    ['one of our own sessions', (a) => codeSession(a, { signInProvider: 'custom', revoked: false })],
    ['a code older than ten minutes', (a) => codeSession(a, { authTime: nowSeconds() - 601 })],
    ['a session without a number', (a) => codeSession(a, { phone: null })],
    [
      'the code session of another account',
      async () => codeSession(await newCustomer(String(80 + Math.floor(Math.random() * 19)))),
    ],
    ['the right number in a token of another account', (a) => codeSession(a, { firebaseUid: 'pp-stranger' })],
    ['a tampered token', (a) => ({ Authorization: `${codeSession(a).Authorization}x` })],
    [
      'an expired token',
      (a) => {
        const headers = codeSession(a, { id: 'expired' });
        ctx.verifier.tokens.set(headers.Authorization.slice(7), new TokenError('TOKEN_EXPIRED'));
        return headers;
      },
    ],
  ];
  it.each(refused.map(([name, headers], i) => [name, headers, String(10 + i)] as const))(
    '%s',
    async (_, headers, n) => {
      const a = await newCustomer(n);
      const sent = await headers(a);
      const before = auth.checks.length;
      await expectNeedsCloudflare(await post({ identifier: a.phone }, sent), before);
      // With Cloudflare's token the same request is what it always was.
      expect((await post({ identifier: a.phone, turnstileToken: HUMAN }, sent)).status).toBe(200);
    },
  );

  it('the code session of an account whose email is typed: it vouches for the number only', async () => {
    const a = await newCustomer('30');
    await ensureUser(ctx.db, { ...a, emailVerified: true });
    await expectNeedsCloudflare(await post({ identifier: a.email }, codeSession(a)), auth.checks.length);
  });

  it('staff: refused with the same token that signs a customer in, and the second step stays', async () => {
    const a = await newCustomer('31');
    await grantRole(ctx.db, { userId: a.user.id, role: 'support_agent', grantedBy: null });
    const fresh = codeSession(a, { revoked: false });
    await expectNeedsCloudflare(await post({ identifier: a.phone }, fresh), auth.checks.length);
    const first = await post({ identifier: a.phone, turnstileToken: HUMAN });
    expect(((await first.json()) as { status: string }).status).toBe('staff_code');
  });

  it('a Cloudflare token that was sent decides, also beside a good code session', async () => {
    const a = await newCustomer('32');
    const before = auth.checks.length;
    await expectNeedsCloudflare(
      await post({ identifier: a.phone, turnstileToken: 'robot' }, codeSession(a)),
      before,
    );
  });
});

describe('one code session cannot be used to guess a password', () => {
  const guess = (a: Someone, headers: Record<string, string>, i: number) =>
    post({ identifier: a.phone, password: `guess-${String(i)}` }, headers);

  it('the waits hold: after the free misses the next try is told to wait, right password or not', async () => {
    const a = await newCustomer('40');
    const headers = codeSession(a);
    const before = auth.checks.length;
    for (let i = 0; i < SIGNIN_FREE_MISSES; i++) expect((await guess(a, headers, i)).status).toBe(401);
    const held = await post({ identifier: a.phone }, headers);
    expect(held.status).toBe(429);
    expect(await codeOf(held)).toBe('ACCOUNT_LOCKED');
    // A new code (another session) starts no new count: it belongs to the account.
    const again = codeSession(a, { id: 'b', authTime: nowSeconds() - 1 });
    expect((await post({ identifier: a.phone }, again)).status).toBe(429);
    expect(auth.checks.length - before).toBe(SIGNIN_FREE_MISSES);
  });

  it('a code session vouches for a few calls, then Cloudflare is asked again', async () => {
    const a = await newCustomer('41');
    const headers = codeSession(a);
    for (let i = 0; i < PHONE_PROOF_PER_SESSION.limit; i++)
      expect((await post({ identifier: a.phone }, headers)).status).toBe(200);
    await expectNeedsCloudflare(await post({ identifier: a.phone }, headers), auth.checks.length);
    expect((await post({ identifier: a.phone, turnstileToken: HUMAN }, headers)).status).toBe(200);
  });

  it('twenty guesses at once: the free misses and the owner’s few daily escapes, never more', async () => {
    const a = await newCustomer('42');
    // Not revoked (an attacker who holds the phone session and has set no password): the wait escape of Q-SEC-3 is open to them,
    // as it was before.
    const headers = codeSession(a, { revoked: false });
    const before = auth.checks.length;
    const all = await Promise.all(Array.from({ length: 20 }, async (_, i) => guess(a, headers, i)));
    expect(all.every((r) => [400, 401, 429].includes(r.status))).toBe(true);
    expect(auth.checks.length - before).toBeLessThanOrEqual(
      Math.min(PHONE_PROOF_PER_SESSION.limit, SIGNIN_FREE_MISSES + SIGNIN_ESCAPE_PER_ACCOUNT.limit),
    );
  });

  it('the store of the counts does not answer: sign-in is unavailable, never open', async () => {
    const a = await newCustomer('43');
    class Down extends MemoryRateLimiter {
      override hit(...args: Parameters<MemoryRateLimiter['hit']>) {
        return args[0].name === PHONE_PROOF_PER_SESSION.name
          ? Promise.reject(new RateLimitUnavailable())
          : super.hit(...args);
      }
    }
    const down = await buildApp({ passwordAuth: auth, turnstile, rateLimiter: new Down() });
    const token = down.verifier.add('pp-43-phone-session-token-down', {
      firebaseUid: a.firebaseUid,
      phone: a.phone,
      staff2fa: false,
    });
    const r = await finish(down.app, { identifier: a.phone }, bearer(token));
    expect(r.status).toBe(503);
    expect(await codeOf(r)).toBe('AUTH_UNAVAILABLE');
  });
});
