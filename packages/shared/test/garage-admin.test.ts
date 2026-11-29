/**
 * Admin → My Garage shapes and permissions (2026-11-29): who may edit the catalogue and who may review flags, the
 * lead-day order rule, and strict bodies.
 */
import { describe, expect, it } from 'vitest';
import { AdminFlagResolveInput, AdminGaragePartInput, AdminPaperRuleInput } from '../src/garage';
import { ROLES } from '../src/rbac';

const has = (role: keyof typeof ROLES, p: 'garage:manage' | 'garage:review') =>
  (ROLES[role].permissions as readonly string[]).includes(p);

describe('My Garage admin permissions', () => {
  it('splits catalogue editing from review, and keeps both off city managers, finance and customers', () => {
    expect(has('super_admin', 'garage:manage') && has('super_admin', 'garage:review')).toBe(true);
    expect(has('catalogue_manager', 'garage:manage')).toBe(true);
    expect(has('catalogue_manager', 'garage:review')).toBe(false);
    for (const r of ['ops_manager', 'support_agent'] as const) {
      expect(has(r, 'garage:review'), r).toBe(true);
      expect(has(r, 'garage:manage'), r).toBe(false);
    }
    for (const r of ['city_manager', 'finance', 'customer', 'marketing'] as const) {
      expect(has(r, 'garage:review'), r).toBe(false);
      expect(has(r, 'garage:manage'), r).toBe(false);
    }
  });
});

describe('My Garage admin bodies', () => {
  it('lead days: one to four different whole numbers, largest first', () => {
    const ok = (leadDays: number[]) =>
      AdminPaperRuleInput.safeParse({ leadDays, commercialOnly: false, expectedVersion: 1 }).success;
    expect(ok([30, 7, 1])).toBe(true);
    expect(ok([30])).toBe(true);
    expect(ok([])).toBe(false);
    expect(ok([1, 7])).toBe(false);
    expect(ok([7, 7])).toBe(false);
    expect(ok([5, 4, 3, 2, 1])).toBe(false);
    expect(ok([366])).toBe(false);
  });

  it('refuses unknown fields (no mass assignment) and an unknown reason', () => {
    const part = {
      nameEn: 'Brake pads',
      nameHi: 'ब्रेक पैड',
      kmInterval: 15000,
      monthInterval: null,
      severeFactorPct: 70,
      newX100: null,
      limitX100: null,
      warnX100: null,
      safetyCritical: true,
      confidence: 'verified',
      active: true,
      expectedVersion: 1,
    };
    expect(AdminGaragePartInput.safeParse(part).success).toBe(true);
    expect(AdminGaragePartInput.safeParse({ ...part, unit: 'mm' }).success).toBe(false);
    expect(AdminGaragePartInput.safeParse({ ...part, severeFactorPct: 5 }).success).toBe(false);
    expect(
      AdminFlagResolveInput.safeParse({ action: 'void', reason: 'free text', expectedVersion: 1 }).success,
    ).toBe(false);
  });
});
