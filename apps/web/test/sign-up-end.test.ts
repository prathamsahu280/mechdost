/**
 * The last step of sign-up (incident 2026-12-24): once the account and its password exist, the person ends signed in or at
 * "Sign in" with their number filled in; what they typed is saved before anything that can fail.
 */
import { describe, expect, it, vi } from 'vitest';
import { EXCHANGE_WAITS_MS, exchangeAgain, retryWithWaits } from '../src/lib/auth/sign-in-retry';
import { endSignUp, type SignUpClient } from '../src/lib/auth/sign-up-end';
import type { ApiMe, PasswordResult } from '../src/lib/auth/firebase-client';

const me = (over: Partial<ApiMe> = {}): ApiMe => ({
  name: null,
  phone: '+919876500000',
  email: null,
  emailVerified: false,
  language: 'en',
  roles: [],
  version: 1,
  authUid: 'u1',
  ...over,
});
const typed = { name: 'Naya Grahak', email: 'naya@example.com', language: 'en' as const, offersOptIn: true };
const ok = (profile?: ApiMe): PasswordResult => ({
  ok: true,
  status: 'signed_in',
  timing: { exchangeMs: 1, server: {} },
  ...(profile ? { me: profile } : {}),
});
type Failed = Extract<PasswordResult, { ok: false }>;
const failed = (reason: Failed['reason']): PasswordResult => ({ ok: false, reason, code: 'unknown' });

/** The browser's Firebase + API, in memory; `calls` is the order things were asked in. */
function client(over: Partial<SignUpClient> = {}) {
  const calls: string[] = [];
  let profile = me();
  const c: SignUpClient = {
    hasSession: () => true,
    sessionHasPassword: () => false,
    loadMe: () => {
      calls.push('me');
      return Promise.resolve(profile);
    },
    saveProfile: (_, patch) => {
      calls.push(`save:${patch.name}:${String(patch.offersOptIn)}`);
      profile = me({ ...profile, name: patch.name, version: profile.version + 1 });
      return Promise.resolve(profile);
    },
    linkEmailPassword: () => {
      calls.push('link');
      return Promise.resolve({ ok: true });
    },
    ...over,
  };
  return { c, calls };
}
const run = (c: SignUpClient, session: PasswordResult | null) =>
  endSignUp(c, typed, () => Promise.resolve(session));

describe('endSignUp', () => {
  it('saves name, language and offers before the password is linked, and ends signed in', async () => {
    const { c, calls } = client();
    const end = await run(c, ok());
    expect(end).toMatchObject({ kind: 'signed_in', me: { name: 'Naya Grahak' } });
    expect(calls).toEqual(['me', 'save:Naya Grahak:true', 'link', 'me']);
  });
  it('the account exists but this browser could not finish: go to sign in, whatever the reason was', async () => {
    for (const reason of ['unfinished', 'network', 'unavailable', 'locked', 'invalid'] as const) {
      const { c, calls } = client();
      expect(await run(c, failed(reason)), reason).toEqual({ kind: 'account_ready' });
      expect(calls).toContain('save:Naya Grahak:true');
    }
  });
  it('a blocked account and a failed bot check keep their own message', async () => {
    expect(await run(client().c, failed('blocked'))).toEqual({ kind: 'blocked' });
    expect(await run(client().c, failed('turnstile'))).toEqual({ kind: 'stay', message: 'errBotCheck' });
    expect(await run(client().c, null)).toEqual({ kind: 'stay', message: null }); // already on screen
  });
  it('a name that could not be saved first is saved after the sign-in', async () => {
    let tries = 0;
    const { c } = client({
      saveProfile: (m, patch) => {
        tries += 1;
        return Promise.resolve(tries === 1 ? null : { ...m, name: patch.name });
      },
    });
    expect(await run(c, ok())).toMatchObject({ kind: 'signed_in', me: { name: 'Naya Grahak' } });
    expect(tries).toBe(2);
  });
  it('signed in, but the profile does not load: the one that came with the sign-in is used', async () => {
    let asked = 0;
    const { c } = client({ loadMe: () => Promise.resolve((asked += 1) === 1 ? me() : null) });
    expect(await run(c, ok(me({ name: 'Naya Grahak' })))).toMatchObject({ kind: 'signed_in' });
    asked = 0;
    expect(await run(c, ok())).toEqual({ kind: 'account_ready' });
  });
  it('a second press after the password was linked goes straight to the sign-in', async () => {
    const { c, calls } = client({ sessionHasPassword: () => true });
    expect(await run(c, ok())).toMatchObject({ kind: 'signed_in' });
    expect(calls.slice(0, 2)).toEqual(['link', 'me']);
  });
  it('an email of someone else, a weak password: said at the field', async () => {
    for (const reason of ['email_in_use', 'weak_password'] as const) {
      const { c } = client({ linkEmailPassword: () => Promise.resolve({ ok: false, reason }) });
      expect(await run(c, ok())).toEqual({ kind: reason });
    }
  });
  it('what Google said about the email and password decides the message', async () => {
    for (const [reason, end] of [
      ['network', { kind: 'stay', message: 'errNetwork' }],
      ['unavailable', { kind: 'stay', message: 'errUnavailable' }],
      ['bad_email', { kind: 'bad_email' }],
      ['account_ready', { kind: 'account_ready' }],
    ] as const) {
      const { c } = client({ linkEmailPassword: () => Promise.resolve({ ok: false, reason }) });
      expect(await run(c, ok()), reason).toEqual(end);
    }
  });
  it('the confirmed number ran out: confirm it again, never a press that cannot work', async () => {
    expect(await run(client({ hasSession: () => false }).c, ok())).toEqual({ kind: 'confirm_again' });
    const { c } = client({
      linkEmailPassword: () => Promise.resolve({ ok: false, reason: 'confirm_again' }),
    });
    expect(await run(c, ok())).toEqual({ kind: 'confirm_again' });
  });
  it('no profile before the account exists: the same button works again, and only a lost connection is called one', async () => {
    for (const [code, message] of [
      ['net/lost', 'errNetwork'],
      ['auth/network-request-failed', 'errNetwork'],
      ['http/503', 'errUnavailable'],
      ['http/429', 'errUnavailable'],
      ['api/IDENTITY_IN_USE', 'errUnavailable'],
    ] as const) {
      const { c, calls } = client({
        loadMe: (failed) => {
          failed?.(code);
          return Promise.resolve(null);
        },
      });
      expect(await run(c, ok()), code).toEqual({ kind: 'stay', message });
      expect(calls).toEqual([]);
    }
    expect(await run(client({ loadMe: () => Promise.resolve('blocked') }).c, ok())).toEqual({
      kind: 'blocked',
    });
  });
});

describe('the token exchange is tried for about ten seconds', () => {
  const sleep = vi.fn(() => Promise.resolve());
  /** `takesMs`: how long each try lasts (a dead connection holds one for up to a minute). */
  const tries = async (codes: (string | null)[], takesMs = 0) => {
    let n = 0;
    let at = 0;
    const result = await retryWithWaits(
      () => {
        at += takesMs;
        return Promise.resolve(codes[Math.min(n++, codes.length - 1)] ?? null);
      },
      exchangeAgain,
      EXCHANGE_WAITS_MS,
      { sleep, now: () => at },
    );
    return { n, result };
  };
  it('once is enough when it works', async () => {
    expect(await tries([null])).toEqual({ n: 1, result: null });
  });
  it('fails once, fails twice: heals by itself, on any code', async () => {
    expect(await tries(['auth/internal-error', null])).toEqual({ n: 2, result: null });
    expect(await tries(['auth/network-request-failed', 'unknown', null])).toEqual({ n: 3, result: null });
  });
  it('fails always: stops after the waits, with the last code', async () => {
    const total = EXCHANGE_WAITS_MS.reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThanOrEqual(8000);
    expect(total).toBeLessThanOrEqual(12_000);
    expect(await tries(['auth/internal-error'])).toEqual({
      n: EXCHANGE_WAITS_MS.length + 1,
      result: 'auth/internal-error',
    });
  });
  it('a connection that hangs is not waited for five times', async () => {
    expect((await tries(['auth/network-request-failed'], 60_000)).n).toBe(1);
    expect((await tries(['auth/network-request-failed'], 5000)).n).toBe(3);
  });
  it('a refusal that cannot change is not repeated', async () => {
    for (const code of [
      'auth/user-disabled',
      'auth/invalid-custom-token',
      'auth/custom-token-mismatch',
      'auth/too-many-requests',
      'auth/quota-exceeded',
    ])
      expect((await tries([code])).n).toBe(1);
  });
});
