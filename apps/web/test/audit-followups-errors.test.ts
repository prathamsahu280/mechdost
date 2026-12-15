import { describe, expect, it } from 'vitest';
import { commonErrorKey } from '@/lib/api-error-key';
import { apiErrorKey } from '@/lib/order-views';
import { agentCityFrom } from '@/lib/delivery/apply-error';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';

const get = (o: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((a, k) => (a as Record<string, unknown> | undefined)?.[k], o);
const both = (path: string) => {
  expect(get(en, path), `en ${path}`).toBeTruthy();
  expect(get(hi, path), `hi ${path}`).toBeTruthy();
};

describe('Q-AUDIT-1 item 1: actionable codes are not hidden behind the generic line', () => {
  it('commonErrorKey maps RETRY, UNIQUE_VIOLATION, INVITE_* and STATUS_TRANSITION', () => {
    expect(commonErrorKey('RETRY')).toBe('api_common_err_stale');
    expect(commonErrorKey('STALE_MEMBER')).toBe('api_common_err_stale');
    expect(commonErrorKey('UNIQUE_VIOLATION')).toBe('api_common_err_duplicate');
    expect(commonErrorKey('INVITE_OPEN')).toBe('api_common_err_invite_open');
    for (const c of ['INVITE_USED', 'INVITE_EXPIRED', 'INVITE_REVOKED', 'INVITE_CLOSED', 'INVITE_NOT_OPEN'])
      expect(commonErrorKey(c)).toBe('api_common_err_invite_closed');
    expect(commonErrorKey('STATUS_TRANSITION')).toBe('api_common_err_status');
    for (const k of ['duplicate', 'invite_open', 'invite_closed', 'status'])
      both(`portal.api_common_err_${k}`);
  });

  it('shop portal maps every code its API routes return', () => {
    for (const c of [
      'EMPTY_PATCH',
      'LEAD_DAYS_INVALID',
      'OWNER_ONLY',
      'REASON_CODE',
      'SHOP_NOT_ACTIVE',
      'DECLINE_REASON',
      'PRICE_INVALID',
      'STOCK_INVALID',
      'PRICE_NEEDS_APPROVAL',
      'LISTING_BLOCKED',
      'ALREADY_LISTED',
    ]) {
      const key = apiErrorKey(c);
      expect(key, c).not.toBe('api_err_generic');
      both(`portal.${key}`);
    }
    expect(apiErrorKey('STALE_VERSION')).toBe('api_err_STALE_OFFER');
    expect(apiErrorKey('STALE_REQUEST')).toBe('api_err_STALE_OFFER');
    expect(apiErrorKey('STATUS_TRANSITION')).toBe('api_err_WRONG_STEP');
  });

  it('delivery agent city is an explicit choice, never a silent default to Raipur', () => {
    expect(agentCityFrom('')).toBeNull();
    expect(agentCityFrom('XYZ')).toBeNull();
    expect(agentCityFrom('RPR')).toBe('RPR');
    both('deliveryApply.errCity');
    both('deliveryApply.chooseCity');
  });
});

import { choicesSaveErrorKey } from '@/lib/ustaad/choices-error';
describe('Q-AUDIT-1 item 1: Ustaad STALE_MEMBER', () => {
  it('a changed membership says so instead of "did not save"', () => {
    expect(choicesSaveErrorKey('STALE_MEMBER')).toBe('choicesStale');
    expect(choicesSaveErrorKey('INTERNAL')).toBe('voiceConsentFailed');
    both('ustaad.media.choicesStale');
  });
});

import { optInProblem } from '@/lib/roadside';
describe('Q-AUDIT-1 item 3: roadside opt-in needs at least one vehicle and one problem type', () => {
  const ok = { radiusKm: 10, vehicleTypes: ['2W'], problemTypes: ['unknown'] } as const;
  it('names the empty list before anything is sent', () => {
    expect(optInProblem(ok)).toBeNull();
    expect(optInProblem({ ...ok, vehicleTypes: [] })).toBe('err_optInVehicles');
    expect(optInProblem({ ...ok, problemTypes: [] })).toBe('err_optInProblems');
    expect(optInProblem({ ...ok, radiusKm: 0 })).toBe('err_optInRadius');
    expect(optInProblem({ ...ok, radiusKm: 51 })).toBe('err_optInRadius');
    for (const k of ['optInVehicles', 'optInProblems', 'optInRadius', 'VALIDATION'])
      both(`roadside.err_${k}`);
  });
});

import { adminErrorKey } from '@/lib/coupon-view';
describe('Q-AUDIT-1 item 6: coupon limit below the used count', () => {
  it('has its own message in both languages', () => {
    expect(adminErrorKey('COUPON_LIMIT_BELOW_USED')).toBe('a_err_limit_used');
    both('coupons.a_err_limit_used');
  });
});
