/**
 * Staff code step speed (2026-12-03, branch perf/signin-confirm). Founder video: "Checking…" stayed up for more than
 * 3.5 s after the code was filled. The chain code -> Firebase confirm -> API -> token exchange is strictly sequential
 * (each needs the one before), so the cuts are around it: the admin frame starts from the profile the sign-in answer
 * already carried (no blocking `/v1/me` after landing), and `auth_timing` now splits the Google calls inside the
 * confirm and the exchange, and the wait for the SMS send.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CLIENT_EVENT_SCHEMAS } from '@mechdost/shared/analytics';
import { startTiming } from '../src/lib/auth/auth-timing';
import { googleSplit } from '../src/lib/auth/google-split';
import {
  ACCESS_LOADING,
  ACCESS_UNKNOWN,
  accessAfterRefresh,
  initialAccess,
} from '../src/lib/admin-nav-permissions';
import { clearSignInMe, peekSignInMe, seedSignInMe, SIGN_IN_ME_TTL_MS } from '../src/lib/auth/signin-me';

const src = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

describe('sign-in profile hand-over to the admin frame', () => {
  afterEach(() => {
    clearSignInMe();
  });

  it('hands the sign-in answer to the next page for a short while only', () => {
    const me = { permissions: ['orders:route'], allCitiesPermissions: [] };
    seedSignInMe(me, 1_000);
    expect(peekSignInMe(1_000 + SIGN_IN_ME_TTL_MS)).toEqual(me);
    expect(peekSignInMe(1_001 + SIGN_IN_ME_TTL_MS)).toBeNull();
  });

  it('is forgotten on sign-out and replaced by a newer sign-in', () => {
    seedSignInMe({ permissions: ['a'] }, 0);
    seedSignInMe({ permissions: ['b'] }, 10);
    expect(peekSignInMe(20)).toEqual({ permissions: ['b'] });
    clearSignInMe();
    expect(peekSignInMe(20)).toBeNull();
  });

  it('keeps only the access lists, never the name, phone or email', () => {
    seedSignInMe(
      { name: 'A', phone: '+919999999999', email: 'a@b.c', permissions: ['x'], allCitiesPermissions: [] },
      0,
    );
    expect(peekSignInMe(0)).toEqual({ permissions: ['x'], allCitiesPermissions: [] });
  });

  it('nothing seeded: the frame loads /v1/me as before', () => {
    expect(peekSignInMe(0)).toBeNull();
  });

  it('wiring: the sign-in seeds it, the admin frame starts from it and still refreshes, sign-out clears it', () => {
    expect(src('src/components/auth/login-flow.tsx')).toMatch(/seedSignInMe\(/);
    const access = src('src/lib/use-admin-permissions.ts');
    expect(access).toMatch(/peekSignInMe\(/);
    expect(access).toMatch(/adminApi\(locale, '\/me'/); // the live answer still replaces the seed
    expect(src('src/lib/auth/sign-out.ts')).toMatch(/clearSignInMe\(/);
  });

  it('wiring: the staff step prefetches the admin landing as soon as it opens', () => {
    const flow = src('src/components/auth/login-flow.tsx');
    const open = flow.indexOf('attempt.note({ codeStepMs: attempt.elapsed() });');
    const prefetch = flow.indexOf("router.prefetch(afterSignInPath({ next, role: 'admin', locale }), {");
    expect(open).toBeGreaterThan(0);
    expect(prefetch).toBeGreaterThan(open);
    expect(prefetch - open).toBeLessThan(800);
    // The console renders per request and only with the staff hint (founder 2026-12-22): the hint is written first and
    // the whole page is asked for, or the prefetch would fetch the 404 (or nothing).
    expect(flow.slice(open, prefetch)).toContain('writeStaffHint(true);');
    expect(flow.slice(prefetch, prefetch + 140)).toContain('PrefetchKind.FULL');
  });

  it('wiring: the code check never navigates before the token exchange (session-ended race)', () => {
    const flow = src('src/components/auth/login-flow.tsx');
    // The real-mode part of the code check (the demo branch above it has no exchange).
    const submit = flow.slice(flow.indexOf("const attempt = startTiming('staff_code');"));
    const exchange = submit.indexOf('signInChecked(');
    const finish = submit.indexOf('finishReal(');
    expect(exchange).toBeGreaterThan(0);
    expect(finish).toBeGreaterThan(exchange);
    expect(submit.slice(0, exchange)).not.toMatch(/router\.push|done\(/);
  });
});

describe('Google calls inside a sign-in stage (Resource Timing)', () => {
  const e = (name: string, startTime: number, duration: number) => ({ name, startTime, duration });
  const base = 'https://identitytoolkit.googleapis.com/v1/accounts:';

  it('sums each Firebase endpoint inside the window, ignores the rest', () => {
    const split = googleSplit(
      [
        e(`${base}signInWithPhoneNumber?key=x`, 100, 420.4),
        e(`${base}lookup?key=x`, 530, 310),
        e('https://api.mechdost.in/v1/auth/password', 900, 800),
        e(`${base}signInWithCustomToken?key=x`, 1710, 380),
        e(`${base}lookup?key=x`, 2100, 290),
        e(`${base}lookup?key=x`, 10, 999), // before the window
        e(`${base}sendVerificationCode?key=x`, 50, 5000), // the send, not this stage
      ],
      100,
    );
    expect(split).toEqual({ fbVerifyMs: 420, fbLookupMs: 600, fbTokenMs: 380 });
  });

  it('works with the emulator URL and leaves absent calls out', () => {
    const split = googleSplit(
      [
        e(
          'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPhoneNumber?key=x',
          5,
          30,
        ),
      ],
      0,
    );
    expect(split).toEqual({ fbVerifyMs: 30 });
  });

  it('the new parts fit the shared auth_timing schema', async () => {
    let t = 0;
    const timing = startTiming('staff_code', () => t);
    await timing.stage('sendWaitMs', () => {
      t += 40;
      return Promise.resolve();
    });
    timing.note({ fbVerifyMs: 420, fbLookupMs: 600, fbTokenMs: 380 });
    const props = timing.done('ok');
    expect(props).toMatchObject({ sendWaitMs: 40, fbVerifyMs: 420, fbLookupMs: 600, fbTokenMs: 380 });
    expect(CLIENT_EVENT_SCHEMAS.auth_timing.safeParse({ ...props, path: '/login' }).success).toBe(true);
  });
});

describe('admin frame access: seeded start and refresh', () => {
  const me = { permissions: ['orders:route'], allCitiesPermissions: ['orders:route'] };
  const view = { permissions: ['orders:route'], allCities: ['orders:route'] };

  it('starts ready from the sign-in answer, loading without one, unknown in the demo', () => {
    expect(initialAccess(true, me)).toEqual({ status: 'ready', view });
    expect(initialAccess(true, null)).toBe(ACCESS_LOADING);
    expect(initialAccess(true, { name: 'no permissions field' })).toBe(ACCESS_LOADING);
    expect(initialAccess(false, me)).toBe(ACCESS_UNKNOWN);
  });

  it('the live /v1/me answer replaces the seed; a failed refresh keeps it instead of listing everything', () => {
    const seeded = initialAccess(true, me);
    const live = { permissions: ['support:read'], allCities: [] };
    expect(accessAfterRefresh(seeded, live)).toEqual({ status: 'ready', view: live });
    expect(accessAfterRefresh(seeded, null)).toBe(seeded);
    expect(accessAfterRefresh(ACCESS_LOADING, null)).toBe(ACCESS_UNKNOWN);
  });
  it('a refused refresh (401/403) drops the gated menus, even after a seeded sign-in (security review L4)', () => {
    const seeded = { status: 'ready' as const, view: { permissions: ['orders:read'], allCities: [] } };
    expect(accessAfterRefresh(seeded, null, true)).toBe(ACCESS_LOADING);
    expect(accessAfterRefresh(ACCESS_UNKNOWN, null, true)).toBe(ACCESS_LOADING);
  });
});
