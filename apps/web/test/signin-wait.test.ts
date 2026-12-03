/**
 * Sign-in growing waits on the web (Q-SEC-3, decision 2026-12-03): the seconds come from the API answer (body first,
 * then Retry-After), the message says how long in words that fit the length, the form refuses to send during the
 * wait, and the throttled event carries no account data.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CLIENT_EVENT_SCHEMAS } from '@mechdost/shared/analytics';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { waitSecondsOf } from '../src/lib/auth/firebase-client';
import { waitMessage, waitRemaining } from '../src/lib/auth/signin-wait';

const flow = readFileSync(new URL('../src/components/auth/login-flow.tsx', import.meta.url), 'utf8');
const headers = (h: Record<string, string>) => ({ headers: new Headers(h) });

describe('waitSecondsOf', () => {
  it('prefers the seconds in the body, then the header, else a minute (never the old 15-minute guess)', () => {
    expect(waitSecondsOf({ retryAfterSeconds: 5 }, headers({ 'retry-after': '900' }))).toBe(5);
    expect(waitSecondsOf(undefined, headers({ 'retry-after': '15' }))).toBe(15);
    expect(waitSecondsOf({ retryAfterSeconds: 'x' }, headers({}))).toBe(60);
    expect(waitSecondsOf({ retryAfterSeconds: 1.2 }, headers({}))).toBe(2);
  });
});

describe('waitMessage', () => {
  it('seconds under a minute, minutes under the cap, the reset hint from the cap, reset only at the day stop', () => {
    expect(waitMessage(2)).toEqual({ key: 'waitSeconds', values: { seconds: 2 } });
    expect(waitMessage(59)).toEqual({ key: 'waitSeconds', values: { seconds: 59 } });
    expect(waitMessage(60)).toEqual({ key: 'waitMinutes', values: { minutes: 1 } });
    expect(waitMessage(121)).toEqual({ key: 'waitMinutes', values: { minutes: 3 } });
    expect(waitMessage(300)).toEqual({ key: 'locked', values: { minutes: 5 } });
    expect(waitMessage(3_599)).toEqual({ key: 'locked', values: { minutes: 60 } });
    expect(waitMessage(86_400)).toEqual({ key: 'waitReset', values: {} });
  });

  it('every key exists in English and Hindi with the same placeholders', () => {
    const auth = (m: unknown) => (m as { auth: Record<string, string> }).auth;
    for (const key of ['waitSeconds', 'waitMinutes', 'locked', 'waitReset', 'waitOver']) {
      const e = auth(en)[key];
      const h = auth(hi)[key];
      expect(e, key).toBeTruthy();
      expect(h, key).toBeTruthy();
      const vars = (s: string) => [...s.matchAll(/\{(\w+)/g)].map((m) => m[1]).sort();
      expect(vars(h ?? ''), key).toEqual(vars(e ?? ''));
    }
  });
});

describe('waitRemaining', () => {
  it('counts down in whole seconds and stops at zero', () => {
    expect(waitRemaining(10_000, 0)).toBe(10);
    expect(waitRemaining(10_000, 9_001)).toBe(1);
    expect(waitRemaining(10_000, 10_000)).toBe(0);
    expect(waitRemaining(null, 5)).toBe(0);
  });
});

describe('the sign-in form during a wait', () => {
  it('refuses to send, keeps the button aria-disabled, and tracks auth_signin_throttled without account data', () => {
    expect(flow).toMatch(/waitLeft > 0/);
    expect(flow).toMatch(/aria-disabled=\{busy \|\| waiting \|\| undefined\}/);
    // Only the password steps are held (a11y review: reset and sign-up stay open during the wait).
    expect(flow.split("t('verifying'), waitShown)}")).toHaveLength(3);
    expect(flow).toContain("submit(t('sendOtp'), t('sendingCode'))}");
    // Both password submits refuse to send during the wait.
    expect(flow.match(/if \(waitLeft > 0\) \{\n\s+failWait\(waitLeft\);/g)).toHaveLength(2);
    expect(flow).toContain("track('auth_signin_throttled'");
    const schema = CLIENT_EVENT_SCHEMAS.auth_signin_throttled;
    expect(schema.safeParse({ waitSeconds: 5, flow: 'password', path: '/login' }).success).toBe(true);
    expect(schema.safeParse({ waitSeconds: 5, flow: 'password', path: '/login', phone: '+91' }).success).toBe(
      false,
    );
  });
});

describe('ways out for an owner held by strangers (review 2026-12-03, M2)', () => {
  it('offers the phone-code reset inline after 5 wrong-password answers in a row (en + hi)', () => {
    expect(flow).toMatch(/missStreak >= 5 \?/);
    expect(flow).toContain("t('stuckReset')");
    expect(flow).toContain("goTo('forgot')");
    expect(flow).toContain('setMissStreak(0)'); // a new identifier starts again
    const auth = (m: unknown) => (m as { auth: Record<string, string> }).auth;
    expect(auth(en).stuckReset).toBeTruthy();
    expect(auth(hi).stuckReset).toBeTruthy();
  });

  it('retries once with a fresh Firebase session, after a reset or a phone code (escape)', () => {
    // After a reset any refusal retries (a just-set password cannot be a typo); otherwise only a visible wait does.
    expect(flow).toMatch(/flow === 'reset' && \(res\.reason === 'locked' \|\| res\.reason === 'invalid'\)/);
    expect(flow).toMatch(
      /flow !== 'reset' && res\.reason === 'locked' && r\.hasFreshFirebaseSession\(locale\)/,
    );
  });
});

describe('demo sign-in (browser only) follows the same schedule', () => {
  it('three free tries: the 3rd miss makes the next try wait 2 s', async () => {
    const data = new Map<string, string>();
    Object.assign(globalThis, {
      window: {
        localStorage: {
          getItem: (k: string) => data.get(k) ?? null,
          setItem: (k: string, v: string) => {
            data.set(k, v);
          },
          removeItem: (k: string) => {
            data.delete(k);
          },
        },
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
    });
    const { lockedUntil, recordFailure } = await import('../src/demo/passwords');
    const t0 = 1_000_000_000;
    for (let i = 0; i < 2; i++) {
      recordFailure('k', t0);
      expect(lockedUntil('k', t0)).toBeNull();
    }
    recordFailure('k', t0);
    expect(lockedUntil('k', t0)).toBe(t0 + 2000);
    expect(lockedUntil('k', t0 + 2000)).toBeNull();
  });
});
