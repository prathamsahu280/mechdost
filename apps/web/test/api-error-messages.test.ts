import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { agentApplyErrorKey } from '@/lib/delivery/apply-error';
import { checkoutErrorKey } from '@/lib/checkout-error';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';

const get = (o: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((a, k) => (a as Record<string, unknown> | undefined)?.[k], o);

describe('actionable API errors are shown, not hidden behind a generic line (audit 2026-12-09, M4/M5)', () => {
  it('delivery agent form: each known code has its own message in both languages', () => {
    expect(agentApplyErrorKey(429, 'RATE_LIMITED')).toBe('errLimit');
    expect(agentApplyErrorKey(409, 'PHONE_NOT_VERIFIED')).toBe('errPhoneNotVerified');
    expect(agentApplyErrorKey(422, 'PHONE_NOT_VERIFIED')).toBe('errPhoneNotVerified');
    expect(agentApplyErrorKey(409, 'ALREADY_AGENT')).toBe('errAlreadyAgent');
    expect(agentApplyErrorKey(400, 'VALIDATION')).toBe('errCheckFields');
    expect(agentApplyErrorKey(500, 'INTERNAL')).toBe('errSend');
    for (const k of ['errPhoneNotVerified', 'errAlreadyAgent', 'errCheckFields']) {
      expect(get(en, `deliveryApply.${k}`)).toBeTruthy();
      expect(get(hi, `deliveryApply.${k}`)).toBeTruthy();
    }
  });

  it('checkout: rate limit, invalid details and an unserved PIN each get a message in both languages', () => {
    expect(checkoutErrorKey('RATE_LIMITED')).toBe('err_rate_limited');
    expect(checkoutErrorKey('VALIDATION')).toBe('err_invalid');
    expect(checkoutErrorKey('INVALID_INPUT')).toBe('err_invalid');
    expect(checkoutErrorKey('PINCODE_NOT_SERVICEABLE')).toBe('err_pin_not_served');
    expect(checkoutErrorKey('ONLINE_TOTAL_TOO_LOW')).toBe('err_online_total_low');
    expect(checkoutErrorKey('SOMETHING_ELSE')).toBeNull();
    for (const k of ['err_rate_limited', 'err_invalid', 'err_pin_not_served', 'err_online_total_low']) {
      expect(get(en, `checkout.${k}`)).toBeTruthy();
      expect(get(hi, `checkout.${k}`)).toBeTruthy();
    }
  });

  it('checkout contact name allows what the API allows (80), not 100', () => {
    const src = readFileSync('src/components/commerce/checkout-form.tsx', 'utf8');
    expect(src).not.toMatch(/autoComplete="name"\s+maxLength=\{100\}/);
    expect(src).toMatch(/autoComplete="name"\s+maxLength=\{80\}/);
  });
});
