import { describe, expect, it } from 'vitest';
import { isStaffGrant } from '../src/auth';
import { can, customerGrant, ROLES, type Grant, type Permission } from '../src/rbac';
import { USTAAD_PERMISSIONS } from '../src/ustaad/codes';

const grant = (role: keyof typeof ROLES, extra: Partial<Grant> = {}): Grant => ({
  role,
  permissions: ROLES[role].permissions,
  cityId: null,
  shopId: null,
  workshopId: null,
  ...extra,
});

describe('Ustaad permissions and roles (spec 23 § 3)', () => {
  it('every Ustaad permission exists in the catalogue', () => {
    const all: readonly string[] = ROLES.super_admin.permissions;
    for (const p of USTAAD_PERMISSIONS) expect(all).toContain(p);
  });

  it('a member (mechanic) can use, answer, vouch and post jobs, and nothing staff-like', () => {
    const m: readonly Permission[] = ROLES.mechanic.permissions;
    for (const p of ['ustaad:use', 'ustaad:answer', 'ustaad:vouch', 'ustaad:jobs_post'] as const)
      expect(m).toContain(p);
    for (const p of ['ustaad:read', 'ustaad:moderate', 'ustaad:settings', 'customers:read'] as const)
      expect(m).not.toContain(p);
  });

  it('community_manager is staff, city scoped, moderates and verifies, never reads PII or exports (SR-38)', () => {
    const cm = ROLES.community_manager;
    expect(cm.staff).toBe(true);
    expect(cm.scope).toBe('city');
    const perms: readonly Permission[] = cm.permissions;
    for (const p of [
      'ustaad:read',
      'ustaad:moderate',
      'ustaad:verify',
      'ustaad:location_exact',
      'ustaad:takedown',
    ] as const)
      expect(perms).toContain(p);
    expect(perms).not.toContain('customers:read_pii');
    expect(perms).not.toContain('exports:run');
    expect(perms).not.toContain('ustaad:settings');
    expect(perms).not.toContain('ustaad:use');
  });

  it('a city-A community manager does not cover city B', () => {
    const g = grant('community_manager', { cityId: 'A' });
    expect(can([g], 'ustaad:moderate', { cityId: 'A' })).toBe(true);
    expect(can([g], 'ustaad:moderate', { cityId: 'B' })).toBe(false);
  });

  it('ops and support moderate, marketing runs promotions and reads analytics, only super admin edits settings (founder 2026-12-02)', () => {
    const ops: readonly Permission[] = ROLES.ops_manager.permissions;
    for (const p of ['ustaad:read', 'ustaad:moderate', 'ustaad:analytics'] as const) expect(ops).toContain(p);
    expect(ops).not.toContain('ustaad:takedown');
    const sup: readonly Permission[] = ROLES.support_agent.permissions;
    for (const p of ['ustaad:read', 'ustaad:moderate'] as const) expect(sup).toContain(p);
    for (const p of ['ustaad:takedown', 'ustaad:verify', 'ustaad:location_exact'] as const)
      expect(sup).not.toContain(p);
    const mk: readonly Permission[] = ROLES.marketing.permissions;
    expect(mk).toContain('ustaad:promotions');
    expect(mk).toContain('ustaad:analytics');
    // Marketing reads counts only, never network content.
    expect(mk).not.toContain('ustaad:read');
    expect(mk).not.toContain('ustaad:moderate');
    for (const role of Object.keys(ROLES) as (keyof typeof ROLES)[]) {
      const perms: readonly Permission[] = ROLES[role].permissions;
      if (role !== 'super_admin') expect(perms).not.toContain('ustaad:settings');
    }
    // A city manager reads the network and its analytics for the assigned city, never moderates.
    const city: readonly Permission[] = ROLES.city_manager.permissions;
    expect(city).toContain('ustaad:read');
    expect(city).toContain('ustaad:analytics');
    expect(city).not.toContain('ustaad:moderate');
    const g = grant('city_manager', { cityId: 'A' });
    expect(can([g], 'ustaad:analytics', { cityId: 'A' })).toBe(true);
    expect(can([g], 'ustaad:analytics', { cityId: 'B' })).toBe(false);
    expect(ROLES.community_manager.permissions).toContain('ustaad:analytics');
    // Finance and catalogue hold no network permission.
    for (const role of ['finance', 'catalogue_manager'] as const)
      expect(ROLES[role].permissions.filter((p) => p.startsWith('ustaad:'))).toEqual([]);
  });

  it('customers, shops and workshops hold no Ustaad permission', () => {
    for (const role of [
      'customer',
      'seller_owner',
      'seller_staff',
      'workshop_owner',
      'workshop_staff',
    ] as const) {
      const perms: readonly string[] = ROLES[role].permissions;
      expect(perms.filter((p) => p.startsWith('ustaad:'))).toEqual([]);
    }
  });
});

describe('isStaffGrant with the mechanic grant (Ustaad A, bug found by the advisor)', () => {
  it('a mechanic grant (scope self, no shop or workshop) is not a staff grant', () => {
    expect(isStaffGrant(grant('mechanic'))).toBe(false);
  });
  it('known staff roles still are, and custom roles keep the heuristic', () => {
    expect(isStaffGrant(grant('community_manager', { cityId: 'c1' }))).toBe(true);
    expect(isStaffGrant({ ...grant('ops_manager'), role: 'custom_made_by_admin' })).toBe(true);
    expect(isStaffGrant(customerGrant())).toBe(false);
  });
});
