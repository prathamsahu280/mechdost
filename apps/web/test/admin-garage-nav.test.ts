import { describe, expect, it } from 'vitest';
import { ROLES } from '@mechdost/shared/rbac';
import { ALL_ADMIN_SECTIONS } from '../src/lib/sections';
import { sectionsFor } from '../src/lib/admin-nav-permissions';

/** Admin → My Garage (2026-11-29): the side nav lists it for the roles that can use a tab of it, and only those. */
describe('admin My Garage nav', () => {
  const sees = (role: keyof typeof ROLES) =>
    sectionsFor(ALL_ADMIN_SECTIONS, ROLES[role].permissions).includes('garage');

  it('shows for the catalogue manager (parts, paper days) and the review roles', () => {
    for (const r of ['super_admin', 'catalogue_manager', 'ops_manager', 'support_agent'] as const)
      expect(sees(r), r).toBe(true);
  });

  it('does not show for finance, city managers or marketing', () => {
    for (const r of ['finance', 'city_manager', 'marketing'] as const) expect(sees(r), r).toBe(false);
  });
});
