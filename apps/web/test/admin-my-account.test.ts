/**
 * Admin → My account (founder 2026-12-08): every staff role sees the section (no permission rule), it is real-sign-in
 * only, it sits with the home screens, the header menu offers it to staff with a live staff session, the "Your access"
 * view (roles, cities in the page language, IST dates) and its analytics stay counts-only, and the reused customer
 * cards keep the customer-only parts (account deletion request) out of the staff page.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADMIN_SECTION_ACCESS, adminSectionsFor } from '@mechdost/shared/admin-access';
import { CLIENT_EVENT_SCHEMAS } from '@mechdost/shared/analytics';
import type { MyAccess } from '@mechdost/shared/staff-account';
import { ADMIN_TREE } from '../src/components/portal/admin-ia/trees';
import { wantsSignOutOthers } from '../src/lib/auth/password-change';
import { accessRows, accessViewedProps, signInParts } from '../src/lib/my-access';
import { ALL_ADMIN_SECTIONS } from '../src/lib/sections';

const src = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');

const ACCESS: MyAccess = {
  grants: [
    { role: 'ops_manager', city: null, grantedAt: '2026-11-01T20:00:00.000Z' },
    {
      role: 'city_manager',
      city: { code: 'RPR', name: 'Raipur', nameHi: 'रायपुर' },
      grantedAt: '2026-12-01T04:30:00.000Z',
    },
    {
      role: 'night_auditor',
      city: { code: 'BSP', name: 'Bilaspur', nameHi: null },
      grantedAt: '2026-12-02T04:30:00.000Z',
    },
  ],
  lastSignInAt: '2026-12-08T04:30:00.000Z',
  previousSignInAt: null,
};

describe('the section', () => {
  it('is listed for every staff member, whatever their permissions', () => {
    expect(ALL_ADMIN_SECTIONS).toContain('account');
    expect(ADMIN_SECTION_ACCESS.account).toBeNull();
    expect(adminSectionsFor(['overview', 'account', 'staff'], { permissions: [], allCities: [] })).toEqual([
      'overview',
      'account',
    ]);
  });

  it('sits in the System workspace of the side tree', () => {
    expect(ADMIN_TREE.find((g) => g.id === 'b_system')?.sections).toContain('account');
  });

  it('is real-sign-in only (it reads the API) and renders the staff screen there', () => {
    expect(src('lib/sections.ts')).toMatch(/REAL_SIGN_IN_ONLY[\s\S]*'account',\n\];/);
    expect(src('components/portal/admin-console.tsx')).toMatch(
      /section === 'account' && AUTH_MODE === 'firebase' \? <AdminMyAccount \/>/,
    );
  });
});

describe('header account menu', () => {
  it('offers My account to staff with a live staff session, next to the console link', () => {
    const panel = src('components/auth/account-menu-panel.tsx');
    expect(panel).toMatch(/role === 'admin' && MY_ACCOUNT_AVAILABLE/);
    expect(panel).toMatch(/href=\{`\$\{prefix\}\/admin\/account`\}/);
    expect(panel).toMatch(/track="menu_my_account"/);
    expect(src('components/site/header.tsx')).toMatch(/myAccount: c\('menuMyAccount'\)/);
  });
});

describe('Your access view', () => {
  it('names known roles, all cities as null, cities in the page language, dates in IST', () => {
    const en = accessRows(ACCESS, 'en');
    expect(en.map((r) => r.role)).toEqual(['ops_manager', 'city_manager', null]);
    expect(en.map((r) => r.city)).toEqual([null, 'Raipur', 'Bilaspur']);
    // 20:00 UTC on 1 Nov is 01:30 IST on 2 Nov.
    expect(en[0]?.since).toMatch(/2/);
    expect(en[0]?.since).toMatch(/Nov/);
    const hi = accessRows(ACCESS, 'hi');
    expect(hi[1]?.city).toBe('रायपुर');
    // No Hindi name stored: the English name stays (a place name, allowed in Latin on /hi).
    expect(hi[2]?.city).toBe('Bilaspur');
    expect(new Set(en.map((r) => r.key)).size).toBe(3);
  });

  it('gives a sign-in as IST date and time, and null when none was recorded', () => {
    expect(signInParts(null, 'en')).toBeNull();
    const parts = signInParts('2026-12-08T04:30:00.000Z', 'en');
    expect(parts?.date).toMatch(/8/);
    expect(parts?.time).toMatch(/10:00/);
  });

  it('sends counts and flags only, matching the catalogue', () => {
    const props = accessViewedProps(ACCESS);
    expect(props).toEqual({ roles: 3, cityScoped: false, hasPrevious: false });
    expect(CLIENT_EVENT_SCHEMAS.admin_my_account_viewed.safeParse(props).success).toBe(true);
    expect(JSON.stringify(props)).not.toMatch(/Raipur|city_manager/);
  });
});

describe('reused customer cards on the staff page', () => {
  it('the staff profile hides the account deletion request and asks staff to sign in again after a password change', () => {
    const security = src('components/account/security-card.tsx');
    // The deletion request is a slot the customer page fills; the card itself never loads `privacy` or staff texts.
    expect(security).not.toMatch(/useTranslations\('privacy'\)|staffAccount|DeletionRequest/);
    expect(security).toMatch(/useStaffResignIn/);
    expect(src('components/account/customer-profile.tsx')).toMatch(/after=\{<DeletionRequest \/>\}/);
    const screen = src('components/portal/admin-my-account.tsx');
    expect(screen).toMatch(/staffResign=\{\{ changed: t\('pwChangedStaff'\), action: t\('pwResign'\) \}\}/);
    expect(screen).not.toMatch(/DeletionRequest/);
  });

  it('the staff screen loads the profile cards lazily and carries every namespace they use', () => {
    const screen = src('components/portal/admin-my-account.tsx');
    expect(screen).toMatch(/lazy\(/);
    const layout = src('app/[locale]/admin/layout.tsx');
    for (const ns of ['staffAccount', 'devices', 'accountApi', 'gstStates', 'account', 'auth', 'adminPeople'])
      expect(layout, ns).toContain(`'${ns}'`);
  });
});

describe('staff password change signs the other devices out (security review 2026-12-08)', () => {
  it('forced: always true, whatever the form says; customers: only when the box is ticked', () => {
    expect(wantsSignOutOthers(true, null)).toBe(true);
    expect(wantsSignOutOthers(true, 'off')).toBe(true);
    expect(wantsSignOutOthers(false, 'on')).toBe(true);
    expect(wantsSignOutOthers(false, null)).toBe(false);
  });

  it('the staff page forces it and the card hides the box then, with a note instead', () => {
    const security = src('components/account/security-card.tsx');
    expect(security).toMatch(
      /wantsSignOutOthers\(Boolean\(forceSignOutOthers\), data\.get\('signOutOthers'\)\)/,
    );
    expect(security).toMatch(/forceSignOutOthers \? \(/);
    const screen = src('components/portal/admin-my-account.tsx');
    expect(screen).toMatch(/forceSignOutOthers=\{\{ note: t\('pwOthersForced'\) \}\}/);
    // The customer page keeps the choice.
    expect(src('components/account/customer-profile.tsx')).not.toContain('forceSignOutOthers');
  });
});
