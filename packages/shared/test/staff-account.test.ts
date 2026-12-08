/** Admin → My account (founder 2026-12-08): the browser's staff role list and the answer schema. */
import { describe, expect, it } from 'vitest';
import { ROLES } from '../src/rbac';
import { isStaffRoleKey, MyAccessDto, STAFF_ROLE_KEYS } from '../src/staff-account';

describe('STAFF_ROLE_KEYS', () => {
  it('is exactly the staff roles of the RBAC table, in its order', () => {
    const staff = Object.entries(ROLES)
      .filter(([, r]) => r.staff)
      .map(([k]) => k);
    expect([...STAFF_ROLE_KEYS]).toEqual(staff);
  });

  it('names partner and member roles as not staff', () => {
    expect(isStaffRoleKey('super_admin')).toBe(true);
    for (const k of ['customer', 'mechanic', 'seller_owner', 'workshop_staff', 'delivery_agent', ''])
      expect(isStaffRoleKey(k)).toBe(false);
  });
});

describe('MyAccessDto', () => {
  const ok = {
    grants: [
      {
        role: 'city_manager',
        city: { code: 'RPR', name: 'Raipur', nameHi: 'रायपुर' },
        grantedAt: '2026-12-01T04:30:00.000Z',
      },
    ],
    lastSignInAt: '2026-12-08T04:30:00.000Z',
    previousSignInAt: null,
  };

  it('accepts the API answer', () => {
    expect(MyAccessDto.safeParse(ok).success).toBe(true);
  });

  it('refuses extra keys (strict), so nothing else of the person can slip through', () => {
    expect(MyAccessDto.safeParse({ ...ok, userId: 'x' }).success).toBe(false);
    expect(
      MyAccessDto.safeParse({ ...ok, grants: [{ ...ok.grants[0], permissions: ['staff:manage'] }] }).success,
    ).toBe(false);
  });
});
