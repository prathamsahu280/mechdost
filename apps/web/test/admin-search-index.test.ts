/**
 * Header search finds items INSIDE admin pages (founder 2026-12-06: "under usage and limits there's 'Resend emails
 * this month' — if I search that it doesn't work"): the generated index, the permission filter of the item's section
 * (and tab), the Hindi titles on /hi, and the real matcher over the founder's exact words.
 */
import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { OPS_MONITOR_CODES } from '@mechdost/shared/ops-alerts';
import { ROLES } from '@mechdost/shared/rbac';
import { SETTING_KEYS } from '@mechdost/shared/settings';
import { matchDestinations } from '@mechdost/shared/site-nav';
import { EMPTY_SEARCH_NAV } from '@mechdost/shared/site-nav-overrides';
import { USAGE_METRIC_CODES } from '@mechdost/shared/usage';
import type { SearchPage } from '../src/components/site/search-data';
import { buildAdminSubItems } from '../src/lib/admin-search-index';
import { ADMIN_TAB_PLACES } from '../src/lib/admin-search-places';
import { SETTINGS_CATEGORY_IDS } from '../src/lib/admin-settings-registry';
import { ALL_ADMIN_SECTIONS } from '../src/lib/sections';
import { buildNavCandidates, buildSubCandidates, type NavViewer } from '../src/lib/site-nav-candidates';

const ANALYTICS_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/u;
const QUERY = 'Resend emails this month';

const pagesFor = (locale: 'en' | 'hi'): SearchPage[] => {
  const portal = (locale === 'hi' ? hi : en).portal as Record<string, string>;
  return ALL_ADMIN_SECTIONS.filter((s) => s !== 'overview').map((section) => ({
    id: `admin_${section}`,
    title: portal[`nav_${section}`] ?? section,
    section,
  }));
};

function search(locale: 'en' | 'hi', viewer: NavViewer, query = QUERY, overrides = EMPTY_SEARCH_NAV) {
  const items = buildAdminSubItems(locale === 'hi' ? hi : en, locale === 'hi' ? en : hi, {
    apiSettings: true,
  });
  const sections = buildNavCandidates(pagesFor(locale), overrides, locale, viewer);
  const subs = buildSubCandidates(items, sections, viewer);
  const byId = new Map(subs.map((s) => [s.id, s]));
  return matchDestinations(query, subs, 6).flatMap((m) => {
    const s = byId.get(m.id);
    return s ? [s] : [];
  });
}

const staff = (role: keyof typeof ROLES): NavViewer => ({
  role: 'admin',
  permissions: [...ROLES[role].permissions],
  allCities: ROLES[role].scope === 'city' ? [] : [...ROLES[role].permissions],
});

describe('admin sub-items in the header search', () => {
  it('"Resend emails this month" is found first for a super admin, under Usage & limits', () => {
    const [top] = search('en', staff('super_admin'));
    expect(top?.title).toBe('Resend emails this month');
    expect(top?.href).toBe('/admin/usage#ops-resend_emails_month_pct');
    expect(top?.parent).toBe(en.portal.nav_usage);
    expect(top?.dest).toBe('admin_usage');
    expect(top?.sub).toBe('usage.ops.resend_emails_month_pct');
  });

  it('is hidden from a role without the Usage section (support agent: no settings:read)', () => {
    expect(ROLES.support_agent.permissions).not.toContain('settings:read');
    expect(search('en', staff('support_agent')).filter((s) => s.dest === 'admin_usage')).toEqual([]);
    expect(search('en', staff('super_admin')).length).toBeGreaterThan(0);
  });

  it('is hidden from non-staff and while permissions are unknown', () => {
    expect(search('en', { role: 'customer', permissions: null })).toEqual([]);
    expect(search('en', { role: 'admin', permissions: null })).toEqual([]);
  });

  it('on /hi the title is the Hindi one, found by the Hindi words and by the English name', () => {
    const hiTitle = hi.opsHealth.m_resend_emails_month_pct;
    expect(hiTitle).not.toBe(en.opsHealth.m_resend_emails_month_pct);
    const [byHindi] = search('hi', staff('super_admin'), hiTitle);
    expect(byHindi?.title).toBe(hiTitle);
    expect(byHindi?.parent).toBe(hi.portal.nav_usage);
    const [byEnglish] = search('hi', staff('super_admin'));
    expect(byEnglish?.title).toBe(hiTitle);
  });

  it('a setting is found by its label and opens its category with its anchor', () => {
    const [top] = search('en', staff('super_admin'), en.portal.api_set_checkout_online_payment_minutes);
    expect(top?.href).toBe('/admin/settings?cat=payments#api-setting-checkout.online_payment_minutes');
  });

  it('the admin hiding a section hides its items too', () => {
    const hidden = { ...EMPTY_SEARCH_NAV, entries: { admin_usage: { hidden: true } } };
    const found = search('en', staff('super_admin'), QUERY, hidden);
    expect(found.filter((s) => s.dest === 'admin_usage')).toEqual([]);
  });

  it('a tab keeps its own rule: finance sees Delivery payouts, not the jobs queue', () => {
    const finance = staff('finance');
    const items = buildAdminSubItems(en, hi, { apiSettings: true });
    const sections = buildNavCandidates(pagesFor('en'), EMPTY_SEARCH_NAV, 'en', finance);
    const ids = buildSubCandidates(items, sections, finance).map((s) => s.sub);
    expect(ids).toContain('delivery.tab.payouts');
    expect(ids).not.toContain('delivery.tab.jobs');
  });

  it('WhatsApp campaigns are found by owners only', () => {
    const found = (role: keyof typeof ROLES) =>
      search('en', staff(role), en.adminCampaigns.tab).some((s) => s.sub === 'notifications.tab.campaigns');
    expect(found('super_admin')).toBe(true);
    // Marketing may edit the texts, not send to a list.
    expect(ROLES.marketing.permissions).toContain('notifications:manage');
    for (const role of ['marketing', 'ops_manager', 'support_agent'] as const)
      expect(found(role), role).toBe(false);
  });

  it('a city manager is offered no tab whose numbers cover every city: it would open on another tab', () => {
    const subs = (viewer: NavViewer) => {
      const items = buildAdminSubItems(en, hi, { apiSettings: true });
      const sections = buildNavCandidates(pagesFor('en'), EMPTY_SEARCH_NAV, 'en', viewer);
      return {
        sections: sections.map((s) => s.id),
        subs: buildSubCandidates(items, sections, viewer).map((s) => s.sub),
      };
    };
    const city = subs(staff('city_manager'));
    expect(city.subs).toContain('analytics.tab.overview');
    for (const sub of ['analytics.tab.whatsapp', 'analytics.tab.links', 'customers.tab.accounts'])
      expect(city.subs, sub).not.toContain(sub);
    // Whole screens obey the same rule: usage and errors are for staff of every city.
    expect(city.sections).not.toContain('admin_usage');
    expect(subs(staff('super_admin')).subs).toContain('analytics.tab.whatsapp');
    // An API that does not say which permissions cover every city yet: every one counts, and the API refuses.
    const { role, permissions } = staff('city_manager');
    expect(subs({ role, permissions }).subs).toContain('customers.tab.cod');
  });
});

describe('the generated index stays complete', () => {
  const enItems = buildAdminSubItems(en, hi, { apiSettings: true });
  const hiItems = buildAdminSubItems(hi, en, { apiSettings: true });

  it('every monitor, meter, settings category, setting and tab has a title in both languages', () => {
    const expected =
      OPS_MONITOR_CODES.length +
      USAGE_METRIC_CODES.length +
      SETTINGS_CATEGORY_IDS.length +
      SETTING_KEYS.length +
      // Two tabs are the screen itself (Partners, Home layout): their words lead there, no row says it twice.
      ADMIN_TAB_PLACES.filter((p) => !p.isScreen).length;
    expect(ADMIN_TAB_PLACES.filter((p) => p.isScreen).map((p) => p.section)).toEqual(['partners', 'layout']);
    expect(enItems).toHaveLength(expected);
    expect(hiItems).toHaveLength(expected);
  });

  it('ids are unique and valid analytics codes; hrefs open an admin section', () => {
    const ids = enItems.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of enItems) {
      expect(item.id).toMatch(ANALYTICS_ID);
      expect(item.id).not.toMatch(/\d{7,}/u);
      expect(item.href.startsWith(`/admin/${item.section}`)).toBe(true);
    }
  });

  it('the demo build lists no settings fields (its screen has other ids)', () => {
    const demo = buildAdminSubItems(en, hi, { apiSettings: false });
    expect(demo.some((i) => i.id.startsWith('settings.key.'))).toBe(false);
    expect(demo.some((i) => i.id.startsWith('settings.cat.'))).toBe(true);
    expect(new Set(demo.filter((i) => i.id.includes('.tab.')).map((i) => i.section))).toEqual(
      new Set(['delivery', 'roadside']),
    );
  });
});
