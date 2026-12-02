/** Phone-code send: refused reCAPTCHA tokens are retried once with a new verifier (2026-12-01). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { CLIENT_EVENT_SCHEMAS } from '@mechdost/shared/analytics';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { phoneSendFailFor } from '../src/lib/auth/auth-errors';
import {
  captchaTimeoutError,
  sendWithCaptchaRetry,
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

describe('sendWithCaptchaRetry', () => {
  it('retries once with a fresh verifier and reports the first code', async () => {
    const attempt = vi.fn((retry: boolean) =>
      retry ? Promise.resolve('sent') : Promise.reject(fail('auth/invalid-recaptcha-token')),
    );
    const onRetry = vi.fn();
    await expect(sendWithCaptchaRetry(attempt, onRetry)).resolves.toBe('sent');
    expect(attempt.mock.calls).toEqual([[false], [true]]);
    expect(onRetry).toHaveBeenCalledWith('auth/invalid-recaptcha-token');
  });
  it('never retries more than once', async () => {
    const attempt = vi.fn(() => Promise.reject(fail('auth/captcha-check-failed')));
    await expect(sendWithCaptchaRetry(attempt, vi.fn())).rejects.toMatchObject({
      code: 'auth/captcha-check-failed',
    });
    expect(attempt).toHaveBeenCalledTimes(2);
  });
  it('does not retry a timeout or other codes', async () => {
    for (const err of [captchaTimeoutError(), fail('auth/too-many-requests'), new Error('x')]) {
      const attempt = vi.fn(() => Promise.reject(err));
      const onRetry = vi.fn();
      await expect(sendWithCaptchaRetry(attempt, onRetry)).rejects.toBe(err);
      expect(attempt).toHaveBeenCalledTimes(1);
      expect(onRetry).not.toHaveBeenCalled();
    }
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

describe('wiring and event', () => {
  it('sendPhoneCode uses the retry and the age rule, and never reuses the warm verifier on retry', () => {
    const src = readFileSync(join(__dirname, '..', 'src', 'lib', 'auth', 'firebase-client.ts'), 'utf8');
    expect(src).toContain('sendWithCaptchaRetry(');
    expect(src).toContain('!retry && ready?.host.isConnected && warmVerifierUsable(');
    expect(src).toContain("track('auth_code_retry'");
  });
  it('accepts auth_code_retry with a code only', () => {
    const s = CLIENT_EVENT_SCHEMAS.auth_code_retry;
    expect(s.safeParse({ code: 'auth/invalid-recaptcha-token', path: '/login' }).success).toBe(true);
    expect(s.safeParse({ code: 'auth/x', path: '/login', phone: '+91' }).success).toBe(false);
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
