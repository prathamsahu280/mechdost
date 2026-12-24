/** Every failed sign-in step keeps its reason (incident 2026-12-24: Google's code was thrown away). */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CLIENT_EVENT_SCHEMAS } from '@mechdost/shared/analytics';

const track = vi.fn();
const reportClientError = vi.fn();
vi.mock('@/lib/analytics', () => ({ track }));
vi.mock('@/lib/error-reporting', () => ({ reportClientError }));
const { apiFailCode, authFailCode, authFailed } = await import('../src/lib/auth/auth-failure');

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('window', { location: { pathname: '/login' } });
});

describe('authFailCode', () => {
  it('keeps the Google code, and says when it was really the browser that could not save', () => {
    expect(authFailCode({ code: 'auth/network-request-failed' })).toBe('auth/network-request-failed');
    expect(authFailCode({ code: 'auth/internal-error' })).toBe('auth/internal-error');
    const save = (message: string, name = 'Error') => ({
      code: 'auth/internal-error',
      customData: { originalError: Object.assign(new Error(message), { name }) },
    });
    expect(authFailCode(save('DB_TIMEOUT'))).toBe('store/timeout');
    expect(authFailCode(save('full', 'QuotaExceededError'))).toBe('store/quota');
    expect(authFailCode(save('boom'))).toBe('store/other');
    expect(authFailCode(new Error('DB_TIMEOUT'))).toBe('store/timeout');
  });
  it('never carries anything else', () => {
    for (const odd of [new Error('+919876543210'), { code: '+919876543210' }, null, 'x'])
      expect(authFailCode(odd)).toBe('unknown');
  });
});

describe('apiFailCode', () => {
  it('names our own answer, else the status, else the lost connection', () => {
    expect(apiFailCode({ status: 401 }, 'PROVIDER_NOT_ALLOWED')).toBe('api/PROVIDER_NOT_ALLOWED');
    expect(apiFailCode({ status: 502 }, undefined)).toBe('http/502');
    expect(apiFailCode({ status: 400 }, 'no spaces, please')).toBe('http/400');
    expect(apiFailCode(null, undefined)).toBe('net/lost');
  });
});

describe('authFailed', () => {
  const reported = () => (reportClientError.mock.calls as [Error][]).map(([e]) => [e.name, e.message]);
  it('stores the event and tells us, with codes only', () => {
    authFailed('exchange', 'store/timeout');
    expect(track).toHaveBeenCalledWith('auth_code_failed', {
      stage: 'exchange',
      code: 'store/timeout',
      path: '/login',
    });
    expect(reported()).toEqual([
      ['SignInStepFailed exchange store/timeout', 'Sign-in step failed: exchange (store/timeout)'],
    ]);
  });
  it('a wrong code or a wait is the person, not a fault: no error report', () => {
    for (const code of [
      'auth/invalid-verification-code',
      'auth/code-expired',
      'auth/invalid-phone-number',
      'auth/too-many-requests',
      'auth/email-already-in-use',
      'api/INVALID_CREDENTIALS',
      'api/ACCOUNT_LOCKED',
      'api/ACCOUNT_BLOCKED',
    ])
      authFailed('confirm', code);
    expect(track).toHaveBeenCalledTimes(8);
    expect(reportClientError).not.toHaveBeenCalled();
  });
  it('the event catalogue takes every stage and code, and nothing personal', () => {
    const event = CLIENT_EVENT_SCHEMAS.auth_code_failed;
    for (const stage of ['send', 'confirm', 'link', 'password', 'exchange', 'profile', 'save'])
      for (const code of [
        'auth/x-1',
        'store/timeout',
        'api/TURNSTILE_FAILED',
        'http/503',
        'net/lost',
        'unknown',
      ])
        expect(event.safeParse({ stage, code, path: '/login' }).success).toBe(true);
    for (const code of ['+919876543210', 'a@b.co', 'api/a b'])
      expect(event.safeParse({ stage: 'send', code, path: '/login' }).success).toBe(false);
    const timing = {
      flow: 'signup',
      outcome: 'error',
      totalMs: 9000,
      challengeShown: false,
      botCheckSkipped: false,
      path: '/login',
      failCode: 'store/timeout',
    };
    expect(CLIENT_EVENT_SCHEMAS.auth_timing.safeParse(timing).success).toBe(true);
  });
});
