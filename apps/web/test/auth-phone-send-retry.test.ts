/**
 * Phone-code send: tried once more, by itself and with a new verifier, when the failure is neither the person's doing nor a
 * limit (refused reCAPTCHA tokens since 2026-12-01; lost connections and Google's own faults since 2026-12-25).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { CLIENT_EVENT_SCHEMAS } from '@mechdost/shared/analytics';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { phoneSendFailFor } from '../src/lib/auth/auth-errors';
import {
  BothTriesFailed,
  captchaTimeoutError,
  SEND_LIMIT_MS,
  sendWithOneRetry,
  warmVerifierUsable,
  WARM_MAX_AGE_MS,
} from '../src/lib/auth/phone-send';

const fail = (code: string) => Object.assign(new Error(code), { code });

describe('captcha error mapping', () => {
  it('maps every refused-token code to the captcha reason', () => {
    for (const c of [
      'auth/invalid-recaptcha-token',
      'auth/missing-recaptcha-token',
      'auth/recaptcha-not-enabled',
      'auth/captcha-check-failed',
    ])
      expect(phoneSendFailFor(c)).toBe('captcha');
  });
  it('has actionable copy in both languages', () => {
    expect(en.auth.errBotCheck).toMatch(/robot/);
    expect(hi.auth.errBotCheck.length).toBeGreaterThan(10);
    expect(hi.auth.errBotCheck).not.toBe(en.auth.errBotCheck);
  });
});

const noPause = () => Promise.resolve();

describe('sendWithOneRetry', () => {
  it.each([
    // The check refused the reCAPTCHA token: a new verifier gets a new one.
    ['auth/invalid-recaptcha-token'],
    ['auth/captcha-check-failed'],
    ['auth/invalid-app-credential'],
    // No answer, or Google's own fault.
    ['auth/network-request-failed'],
    ['auth/internal-error'],
    // The SDK makes a code of its own out of an answer it has no name for: these are Google's general texts for a fault.
    ['auth/internal-error-encountered.'],
    ['auth/the-service-is-currently-unavailable.'],
  ])('tries %s once more, with a new verifier, and says why', async (code) => {
    const attempt = vi.fn((retry: boolean) => (retry ? Promise.resolve('sent') : Promise.reject(fail(code))));
    const onRetry = vi.fn();
    await expect(sendWithOneRetry(attempt, onRetry, { pause: noPause })).resolves.toBe('sent');
    expect(attempt.mock.calls.map(([retry]) => retry)).toEqual([false, true]);
    expect(onRetry).toHaveBeenCalledExactlyOnceWith(code);
  });

  const nameless: [string, Error | undefined][] = [
    ['an error without a code', new Error('x')],
    ['an empty code', fail('')],
    ['a rejection with nothing in it, as Google’s script gives', undefined],
  ];
  it.each(nameless)('tries %s once more', async (_, err) => {
    const attempt = vi.fn((retry: boolean) =>
      retry
        ? Promise.resolve('sent')
        : // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- outside scripts do that
          Promise.reject(err),
    );
    const onRetry = vi.fn();
    await expect(sendWithOneRetry(attempt, onRetry, { pause: noPause })).resolves.toBe('sent');
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('never more than once: when both fail, both reasons are kept', async () => {
    const first = fail('auth/network-request-failed');
    const last = fail('auth/too-many-requests');
    const attempt = vi.fn((retry: boolean) => Promise.reject(retry ? last : first));
    const failed: unknown = await sendWithOneRetry(attempt, vi.fn(), { pause: noPause }).catch(
      (e: unknown) => e,
    );
    expect(failed).toBeInstanceOf(BothTriesFailed);
    expect(failed).toMatchObject({ first, last });
    expect(attempt).toHaveBeenCalledTimes(2);
  });

  describe('both tries share the time of one', () => {
    /** The first try fails after `firstTook`; what the second one may take, or null when there is none. */
    async function secondLimit(firstTook: number) {
      let clock = 1_000;
      const limits: number[] = [];
      const attempt = vi.fn((retry: boolean, limitMs: number) => {
        limits.push(limitMs);
        if (retry) return Promise.resolve('sent');
        clock += firstTook;
        return Promise.reject(fail('auth/network-request-failed'));
      });
      const pause = () => {
        clock += 700;
        return Promise.resolve();
      };
      await sendWithOneRetry(attempt, vi.fn(), { pause, now: () => clock }).catch(() => undefined);
      expect(limits[0]).toBe(SEND_LIMIT_MS);
      return limits[1] ?? null;
    }
    it('the second gets what is left: a dead connection is told after a minute, not two', async () => {
      expect(await secondLimit(0)).toBe(60_000);
      expect(await secondLimit(30_000)).toBe(30_000); // the SDK gives up on a request after 30 s
    });
    it('no second try when there is no time for a real one', async () => {
      expect(await secondLimit(50_000)).toBe(10_000);
      expect(await secondLimit(50_001)).toBeNull();
    });
  });

  const never: [string, Error][] = [
    ['a closed or timed-out check', captchaTimeoutError()],
    ...[
      // A limit.
      'auth/too-many-requests',
      'auth/quota-exceeded',
      // "Error code: 39" is too many tries with one number; also seen for carriers and regions switched off.
      // No number says what it means, so none is tried again.
      'auth/error-code:-39',
      'auth/error-code:39',
      'auth/error-code:-7',
      // This number, this region or this project is refused.
      'auth/invalid-phone-number',
      'auth/missing-phone-number',
      'auth/operation-not-allowed',
      'auth/user-disabled',
      'auth/admin-restricted-operation',
      'auth/app-not-authorized',
      'auth/billing-not-enabled',
      'auth/web-storage-unsupported',
      'auth/recaptcha-not-enabled',
      // Texts of a refusal the SDK has no name for.
      'auth/sms-region:not-allowed',
      'auth/requests-from-referer-https://example.com-are-blocked.',
      'auth/quota.exceeded',
      'auth/api-key-not-valid.-please-pass-a-valid-api-key.',
      // Any other code of the SDK: when unsure, no second try.
      'auth/argument-error',
      'auth/something-new',
    ].map((code): [string, Error] => [code, fail(code)]),
  ];
  it.each(never)('does not try again: %s', async (_, err) => {
    const attempt = vi.fn(() => Promise.reject(err));
    const onRetry = vi.fn();
    const pause = vi.fn(noPause);
    await expect(sendWithOneRetry(attempt, onRetry, { pause })).rejects.toBe(err);
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(onRetry).not.toHaveBeenCalled();
    expect(pause).not.toHaveBeenCalled();
  });

  it('waits before the second try', async () => {
    let go: () => void = () => undefined;
    const pause = () =>
      new Promise<void>((resolve) => {
        go = resolve;
      });
    const attempt = vi.fn((retry: boolean) =>
      retry ? Promise.resolve('sent') : Promise.reject(fail('auth/internal-error')),
    );
    const done = sendWithOneRetry(attempt, vi.fn(), { pause });
    await new Promise((r) => setTimeout(r, 0));
    expect(attempt).toHaveBeenCalledTimes(1);
    go();
    await done;
    expect(attempt).toHaveBeenCalledTimes(2);
  });
});

describe('warm verifier age', () => {
  it('is usable under 90 s and dropped after', () => {
    expect(WARM_MAX_AGE_MS).toBe(90_000);
    expect(warmVerifierUsable(1000, 1000 + 89_999)).toBe(true);
    expect(warmVerifierUsable(1000, 1000 + 90_000)).toBe(false);
    expect(warmVerifierUsable(5000, 1000)).toBe(false);
  });
});

describe('the event', () => {
  it('accepts auth_code_retry with a code only', () => {
    const s = CLIENT_EVENT_SCHEMAS.auth_code_retry;
    expect(s.safeParse({ code: 'auth/invalid-recaptcha-token', path: '/login' }).success).toBe(true);
    expect(s.safeParse({ code: 'auth/x', path: '/login', phone: '+91' }).success).toBe(false);
  });
});

describe('a wrong code when more than one was sent', () => {
  // The first try may have reached Google although its answer was lost; then two codes arrive and only the last fits. The
  // same holds after "Resend code".
  it('points to the latest code, on the sign-in and the partner page, in both languages', () => {
    expect(en.auth.errOtp).toMatch(/latest code/);
    expect(en.shopTier2.statusErr_otp).toMatch(/latest code/);
    expect(hi.auth.errOtp).toMatch(/सबसे नया कोड/);
    expect(hi.shopTier2.statusErr_otp).toMatch(/सबसे नया कोड/);
  });
});

describe('+91 prefix box and number field share one height (founder 2026-12-01)', () => {
  const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
  it('both are an explicit h-12 border box, and the audit measures them', () => {
    const src = read('src/components/auth/login-flow.tsx');
    const form = src.slice(src.indexOf('const phoneForm'), src.indexOf('const codeField'));
    // The box is the shared `PhonePrefix` (also on the seller form, audit 2026-12-02): border box, h-12 here.
    expect(form).toContain('<PhonePrefix className="h-12" />');
    expect(read('src/components/ui/phone-prefix.tsx')).toMatch(
      /data-phone-prefix\s+className=\{`box-border /,
    );
    // `mt-0` lost to `mt-1` in the stylesheet order (iPhone and WebKit audit: input 4 px lower than the box): no margin at all.
    expect(form).toContain('${authInputBase} box-border h-12 min-h-0');
    expect(read('e2e/state-audit/geometry.ts')).toContain("rule: 'phone-prefix'");
    expect(read('e2e/state-audit/model.ts')).toContain("code: 'LOGIN-SIGNUP-PHONE'");
  });
});
