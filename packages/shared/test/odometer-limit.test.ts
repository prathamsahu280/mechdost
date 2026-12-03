import { describe, expect, it } from 'vitest';
import { ODOMETER_MAX_KM as ACCOUNT_MAX } from '../src/account';
import { ODOMETER_LOG_MAX_KM } from '../src/garage/codes';
import { ODOMETER_MAX_KM } from '../src/service-limits';

// One odometer limit everywhere (founder 2026-12-03, Q-ADM-B3). account.ts keeps its own literal for the JS budget.
describe('odometer limit', () => {
  it('is the same 999,999 km in every module', () => {
    expect(ODOMETER_MAX_KM).toBe(999_999);
    expect(ACCOUNT_MAX).toBe(ODOMETER_MAX_KM);
    expect(ODOMETER_LOG_MAX_KM).toBe(ODOMETER_MAX_KM);
  });
});
