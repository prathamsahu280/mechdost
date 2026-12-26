import { describe, expect, it } from 'vitest';
import { ADMIN_PANEL_ACCESS } from '@mechdost/shared/admin-access';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { ADMIN_QUOTE_VIEWS } from '@mechdost/shared/quote-api';
import { ADMIN_REFUND_VIEWS } from '@mechdost/shared/refunds-api';
import { REVIEW_STATES } from '@mechdost/shared/reviews';
import { allCitiesPermissionsOf, permissionsOf, ROLES, type RoleKey } from '@mechdost/shared/rbac';
import { ADMIN_PARTS } from '../e2e/state-audit/model-api.ts';
import {
  CHATBOT_TABS,
  GARAGE_TABS,
  NOTIFICATION_TABS,
  ORDER_PARTS,
  SERVICE_VIEWS,
  APPLICATION_TABS,
} from '../src/components/portal/admin-ia/section-parts';
import { tabFrom } from '../src/components/portal/admin-ia/sub-sections';
import { ANALYTICS_TABS } from '../src/lib/admin-analytics-view';
import { panelsFor } from '../src/lib/admin-nav-permissions';
import { ADMIN_SECTION_WORDS, ADMIN_TAB_PLACES } from '../src/lib/admin-search-places';
import { CONSOLE_SECTIONS, consoleSectionsFor } from '../src/lib/admin-ustaad-console';
import { USTAAD_ADMIN_SECTIONS } from '../src/lib/admin-ustaad-view';
import { ALL_ADMIN_SECTIONS } from '../src/lib/sections';

const tabsOf = (section: string) =>
  ADMIN_TAB_PLACES.filter((p) => p.section === section)
    .map((p) => p.tab)
    .sort();
const sorted = (list: readonly string[]) => [...list].sort();

describe('the search knows every tab of every admin screen', () => {
  it.each([
    ['orders', ORDER_PARTS],
    ['refunds', ADMIN_REFUND_VIEWS],
    ['services', [...SERVICE_VIEWS, 'types']],
    ['quotes', ADMIN_QUOTE_VIEWS],
    ['applications', APPLICATION_TABS],
    ['reviews', REVIEW_STATES],
    ['notifications', NOTIFICATION_TABS],
    ['chatbot', CHATBOT_TABS],
    ['garage', GARAGE_TABS],
    ['analytics', ANALYTICS_TABS],
    ['delivery', Object.keys(ADMIN_PANEL_ACCESS.delivery)],
    ['roadside', Object.keys(ADMIN_PANEL_ACCESS.roadside)],
    ['ustaad', [...CONSOLE_SECTIONS, ...USTAAD_ADMIN_SECTIONS.map((s) => `set_${s}`)]],
  ])('%s', (section, tabs) => {
    expect(tabsOf(section)).toEqual(sorted(tabs));
  });

  it('the screens whose parts stand in their own file are in the list the browser audit opens', () => {
    for (const p of ADMIN_TAB_PLACES)
      if (p.section !== 'ustaad') expect(ADMIN_PARTS).toContain(`${p.section}/${p.tab}`);
    const listed = new Set(ADMIN_TAB_PLACES.map((p) => `${p.section}/${p.tab}`));
    for (const part of ADMIN_PARTS) expect(listed.has(part), part).toBe(true);
  });

  it('every title is in both languages and every screen has words', () => {
    const at = (m: unknown, path: string) =>
      path.split('.').reduce<unknown>((n, k) => (n as Record<string, unknown> | undefined)?.[k], m);
    for (const p of ADMIN_TAB_PLACES)
      for (const m of [en, hi]) expect(typeof at(m, p.title), p.title).toBe('string');
    for (const s of ALL_ADMIN_SECTIONS) expect(ADMIN_SECTION_WORDS[s].length, s).toBeGreaterThan(0);
  });
});

describe('the tabs of the Mechanic Network console have one rule', () => {
  it.each((Object.keys(ROLES) as RoleKey[]).filter((r) => ROLES[r].staff))(
    '%s: the access table lists what the console shows',
    (role) => {
      const grant = {
        role,
        permissions: ROLES[role].permissions,
        cityId: ROLES[role].scope === 'city' ? 'c1' : null,
        shopId: null,
        workshopId: null,
      };
      const held = permissionsOf([grant]);
      const has = (p: string) => (held as ReadonlySet<string>).has(p);
      const caps = {
        read: has('ustaad:read') || has('ustaad:moderate'),
        moderate: has('ustaad:moderate'),
        verify: has('ustaad:verify'),
        takedown: has('ustaad:takedown'),
        settings: has('ustaad:settings'),
        analytics: has('ustaad:analytics'),
        recognition: has('ustaad:recognition'),
        cities: null,
      };
      const panels = panelsFor('ustaad', {
        status: 'ready',
        view: { permissions: [...held], allCities: [...allCitiesPermissionsOf([grant])] },
      });
      expect(sorted(panels.filter((p) => p !== 'settings'))).toEqual(
        sorted(consoleSectionsFor(caps).filter((s) => s !== 'audit')),
      );
      expect(panels.includes('settings')).toBe(caps.read || caps.settings);
    },
  );
});

describe('which tab an address opens', () => {
  const tabs = ['a', 'b', 'c'] as const;
  it('the one it names, else the preferred one, else the first; an unknown or forbidden one never', () => {
    expect(tabFrom(tabs, 'b')).toBe('b');
    expect(tabFrom(tabs, 'x')).toBe('a');
    expect(tabFrom(tabs, null, 'c')).toBe('c');
    expect(tabFrom(['b', 'c'], 'a')).toBe('b');
    expect(tabFrom([], 'a')).toBeNull();
  });
});
