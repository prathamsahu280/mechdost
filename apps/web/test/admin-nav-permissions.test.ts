import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ROLES, type RoleKey } from '@mechdost/shared/rbac';
import { ALL_ADMIN_SECTIONS } from '../src/lib/sections';
import {
  ACCESS_LOADING,
  ACCESS_UNKNOWN,
  SECTION_ACCESS,
  accessOf,
  canDo,
  panelsFor,
  sectionsFor,
  type AdminAccessState,
} from '../src/lib/admin-nav-permissions';

/**
 * SIM-B5 / DC-B1 (QA 2026-11-27) and audit batch B (2026-12-02): the side nav, the tabs and panels inside a section
 * and the buttons come from the shared access table (`@mechdost/shared/admin-access`), which
 * `apps/api/test/admin-access-matrix.test.ts` holds equal to the API guards. The API still checks every call.
 */
const as = (role: RoleKey): AdminAccessState => {
  const permissions = ROLES[role].permissions;
  return {
    status: 'ready',
    view: { permissions, allCities: ROLES[role].scope === 'city' ? [] : permissions },
  };
};

describe('admin nav by permission (SIM-B5, DC-B1, audit batch B)', () => {
  it('has a rule for every admin section', () => {
    for (const s of ALL_ADMIN_SECTIONS) expect(SECTION_ACCESS).toHaveProperty(s);
  });

  it('gives a community manager the overview, Ustaad and their own account only', () => {
    expect(sectionsFor(ALL_ADMIN_SECTIONS, as('community_manager'))).toEqual([
      'overview',
      'ustaad',
      'account',
    ]);
  });

  it('gives a super admin every section', () => {
    expect(sectionsFor(ALL_ADMIN_SECTIONS, as('super_admin'))).toEqual([...ALL_ADMIN_SECTIONS]);
  });

  it('role × section menu matrix (the audit findings)', () => {
    const cm = sectionsFor(ALL_ADMIN_SECTIONS, as('city_manager'));
    // Platform-wide screens need an all-cities grant: the API answers a city manager 404 / SCOPE_REQUIRED.
    for (const s of ['errors', 'usage'] as const) expect(cm, s).not.toContain(s);
    // Customers stays for the city's cash-on-delivery requests, without the customer accounts panel.
    expect(cm).toContain('customers');
    expect(panelsFor('customers', as('city_manager'))).toEqual(['cod']);
    expect(panelsFor('customers', as('ops_manager'))).toEqual(['accounts', 'cod', 'signups']);
    // Sign-ups that did not finish (founder 2026-12-24): whoever calls people, and nobody else.
    expect(panelsFor('customers', as('support_agent'))).toEqual(['accounts', 'signups']);
    expect(panelsFor('customers', as('finance'))).toEqual([]);
    // Finance: Delivery opens on Payouts only (Jobs, Applications, Agents, Requests, Settings are refused).
    expect(panelsFor('delivery', as('finance'))).toEqual(['payouts']);
    // Operations manager: no Delivery › Payouts.
    expect(panelsFor('delivery', as('ops_manager'))).not.toContain('payouts');
    // Partners tabs: invites need partners:write, price requests prices:approve, the agreement an all-cities publisher.
    expect(panelsFor('partners', as('finance'))).toEqual([
      'shops',
      'workshops',
      'mechanics',
      'workshop_changes',
      'payouts',
    ]);
    expect(panelsFor('partners', as('city_manager'))).not.toContain('agreement');
    // Only the super admin publishes the seller agreement (founder 2026-12-03, Q-ADM-B4).
    expect(panelsFor('partners', as('marketing'))).not.toContain('agreement');
    expect(panelsFor('partners', as('super_admin'))).toContain('agreement');
    expect(panelsFor('partners', as('city_manager'))).not.toContain('price_requests');
    // Roadside settings: super admin only.
    expect(panelsFor('notifications', as('marketing'))).toEqual(['messages']);
    expect(panelsFor('notifications', as('super_admin'))).toEqual(['messages', 'campaigns']);
    expect(panelsFor('roadside', as('ops_manager'))).toEqual(['queue']);
    expect(panelsFor('roadside', as('super_admin'))).toEqual(['queue', 'settings']);
    // Buttons.
    expect(canDo('usage_check', as('ops_manager'))).toBe(false);
    expect(canDo('usage_check', as('super_admin'))).toBe(true);
    expect(canDo('content_publish', as('city_manager'))).toBe(false);
    expect(canDo('layout_save', as('city_manager'))).toBe(false);
    expect(canDo('content_publish', as('marketing'))).toBe(true);
  });

  it('is wired into the admin frame (one provider, nav + a plain no-access panel)', () => {
    const src = readFileSync('src/components/portal/admin-console.tsx', 'utf8');
    expect(src).toContain('<AdminAccessProvider>');
    expect(src).toContain('sectionsFor(ADMIN_SECTIONS, access)');
    expect(src).toContain('<NoSectionAccess />');
  });

  it('shows everything when permissions are unknown (demo, failure; the API still refuses)', () => {
    expect(sectionsFor(ALL_ADMIN_SECTIONS, ACCESS_UNKNOWN)).toEqual([...ALL_ADMIN_SECTIONS]);
    expect(canDo('usage_check', ACCESS_UNKNOWN)).toBe(true);
  });

  it('shows only the ungated overview and My account, and no gated tab or button, while /v1/me loads', () => {
    expect(sectionsFor(ALL_ADMIN_SECTIONS, ACCESS_LOADING)).toEqual(['overview', 'account']);
    expect(panelsFor('delivery', ACCESS_LOADING)).toEqual([]);
    expect(canDo('usage_check', ACCESS_LOADING)).toBe(false);
  });

  it('reads /v1/me by hand; an answer without allCitiesPermissions treats all as all-cities', () => {
    expect(accessOf({ permissions: ['a'], allCitiesPermissions: [] })).toEqual({
      permissions: ['a'],
      allCities: [],
    });
    expect(accessOf({ permissions: ['a'] })).toEqual({ permissions: ['a'], allCities: ['a'] });
    expect(accessOf({ permissions: 'x' })).toBeNull();
    expect(accessOf(null)).toBeNull();
  });
});
