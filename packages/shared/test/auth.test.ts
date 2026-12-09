import { describe, expect, it } from 'vitest';
import {
  isStaffGrant,
  SIGNIN_DISABLE_AFTER_MISSES,
  parseSignInIdentifier,
  SIGNIN_FREE_MISSES,
  SIGNIN_SUGGEST_RESET_MISSES,
  signInWaitSeconds,
  staffSessionStatus,
} from '../src/auth';
import { customerGrant } from '../src/rbac';

describe('sign-in identifiers (spec 01 password sign-in)', () => {
  it('reads an Indian mobile number however it is typed, as E.164', () => {
    for (const typed of ['9876543210', '+91 98765 43210', '091-9876543210', '09876543210', '(98765) 43210'])
      expect(parseSignInIdentifier(typed)).toEqual({ kind: 'phone', value: '+919876543210' });
  });

  it('reads an email in lower case', () => {
    expect(parseSignInIdentifier('  Ravi.Sahu@Example.COM ')).toEqual({
      kind: 'email',
      value: 'ravi.sahu@example.com',
    });
  });

  it('refuses anything else', () => {
    for (const typed of [
      '',
      '12345',
      '5876543210',
      '98765432101',
      'ravi@',
      'ravi sahu@example.com',
      'x'.repeat(300),
    ])
      expect(parseSignInIdentifier(typed)).toBeNull();
  });

  // Security review 2026-11-14 (Unicode look-alikes, the 2013 Spotify case): an email that only looks like another
  // one (Cyrillic "а", fullwidth letters, a dotless "ı" that lower-cases oddly) is refused, not normalised.
  it.each([
    'rаvi@example.com',
    'ｒａｖｉ@example.com',
    'ravı@example.com',
    'ravi@exämple.com',
    `ra${String.fromCharCode(0x200b)}vi@example.com`, // a zero-width space (kept out of the source, hygiene test)
  ])('refuses a look-alike email %s', (typed) => {
    expect(parseSignInIdentifier(typed)).toBeNull();
  });
});

describe('staff grants', () => {
  it('a platform or city grant is staff; customer, shop and workshop grants are not', () => {
    const base = { permissions: [], cityId: null, shopId: null, workshopId: null };
    expect(isStaffGrant({ ...base, role: 'ops_manager' })).toBe(true);
    expect(isStaffGrant({ ...base, role: 'city_manager', cityId: 'c1' })).toBe(true);
    expect(isStaffGrant({ ...base, role: 'custom_role_made_by_admin' })).toBe(true);
    expect(isStaffGrant(customerGrant())).toBe(false);
    expect(isStaffGrant({ ...base, role: 'seller_owner', shopId: 's1' })).toBe(false);
    expect(isStaffGrant({ ...base, role: 'workshop_owner', workshopId: 'w1' })).toBe(false);
  });
});

describe('sign-in growing delays (Q-SEC-3, decision 2026-12-03)', () => {
  it('the first misses are free, then each further miss waits longer, capped at 5 minutes', () => {
    expect(SIGNIN_FREE_MISSES).toBe(3);
    const waits = Array.from({ length: 12 }, (_, i) => signInWaitSeconds(i + 1));
    expect(waits).toEqual([0, 0, 2, 5, 15, 30, 60, 120, 300, 300, 300, 300]);
    expect(signInWaitSeconds(0)).toBe(0);
    expect(signInWaitSeconds(SIGNIN_DISABLE_AFTER_MISSES - 1)).toBe(300);
  });

  it('never decreases, suggests a reset from the cap, and stops the password after 100 misses (NIST)', () => {
    for (let n = 1; n < 200; n++)
      expect(signInWaitSeconds(n + 1)).toBeGreaterThanOrEqual(signInWaitSeconds(n));
    expect(signInWaitSeconds(SIGNIN_SUGGEST_RESET_MISSES)).toBe(300);
    for (let n = 1; n < SIGNIN_DISABLE_AFTER_MISSES; n++)
      expect(signInWaitSeconds(n)).toBeLessThanOrEqual(300);
    expect(SIGNIN_DISABLE_AFTER_MISSES).toBe(100);
    expect(signInWaitSeconds(100)).toBe(86_400);
    expect(signInWaitSeconds(150)).toBe(86_400);
  });
});

describe('staffSessionStatus (decision 2026-12-09: 7 days idle, 30 days absolute)', () => {
  const DAY = 86_400;
  const t0 = 1_900_000_000; // sign-in, seconds
  const limits = { idleSeconds: 7 * DAY, maxSeconds: 30 * DAY };
  const at = (secondsAfter: number) => (t0 + secondsAfter) * 1000;

  it('stays active past 12 hours while the person keeps using the site', () => {
    expect(
      staffSessionStatus({ nowMs: at(13 * 3600), authTimeSec: t0, lastActiveAtMs: at(12 * 3600), ...limits }),
    ).toBe('active');
  });

  it('ends after more than the idle time without activity', () => {
    expect(
      staffSessionStatus({ nowMs: at(8 * DAY), authTimeSec: t0, lastActiveAtMs: at(DAY / 2), ...limits }),
    ).toBe('idle_expired');
  });

  it('is still active exactly at the idle boundary and ends one second after', () => {
    const last = at(DAY);
    const edge = last + 7 * DAY * 1000;
    expect(staffSessionStatus({ nowMs: edge, authTimeSec: t0, lastActiveAtMs: last, ...limits })).toBe(
      'active',
    );
    expect(staffSessionStatus({ nowMs: edge + 1000, authTimeSec: t0, lastActiveAtMs: last, ...limits })).toBe(
      'idle_expired',
    );
  });

  it('holds the absolute cap even for a person who is always active', () => {
    expect(
      staffSessionStatus({
        nowMs: at(30 * DAY + 1),
        authTimeSec: t0,
        lastActiveAtMs: at(30 * DAY),
        ...limits,
      }),
    ).toBe('max_age_expired');
    expect(
      staffSessionStatus({ nowMs: at(29 * DAY), authTimeSec: t0, lastActiveAtMs: at(29 * DAY), ...limits }),
    ).toBe('active');
  });

  it('the cap is never shorter than the idle time', () => {
    expect(
      staffSessionStatus({
        nowMs: at(5 * DAY),
        authTimeSec: t0,
        lastActiveAtMs: at(5 * DAY),
        idleSeconds: 7 * DAY,
        maxSeconds: 2 * DAY,
      }),
    ).toBe('active');
  });

  it('a session with no activity record keeps the old 12-hour limit (fails closed)', () => {
    expect(
      staffSessionStatus({ nowMs: at(11 * 3600), authTimeSec: t0, lastActiveAtMs: null, ...limits }),
    ).toBe('active');
    expect(
      staffSessionStatus({ nowMs: at(13 * 3600), authTimeSec: t0, lastActiveAtMs: null, ...limits }),
    ).toBe('max_age_expired');
  });
});
