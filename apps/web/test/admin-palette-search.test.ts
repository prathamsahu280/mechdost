import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import {
  allCitiesPermissionsOf,
  permissionsOf,
  ROLES,
  type Grant,
  type RoleKey,
} from '@mechdost/shared/rbac';
import { sectionsFor, type AdminAccessState } from '../src/lib/admin-nav-permissions';
import { buildAdminPlaces, findPlaces, readAdminIndex } from '../src/lib/admin-palette-search';
import type { AdminPlace } from '../src/lib/admin-place';
import { adminSectionWords, buildAdminSubItems } from '../src/lib/admin-search-index';
import { ALL_ADMIN_SECTIONS } from '../src/lib/sections';

type Lang = 'en' | 'hi';
const CITY = '00000000-0000-7000-8000-0000000000c1';

/** The access of one staff role as `GET /v1/me` answers it: a city role holds its permissions for one city only. */
function accessOfRole(role: RoleKey): AdminAccessState {
  const grant: Grant = {
    role,
    permissions: ROLES[role].permissions,
    cityId: ROLES[role].scope === 'city' ? CITY : null,
    shopId: null,
    workshopId: null,
  };
  return {
    status: 'ready',
    view: { permissions: [...permissionsOf([grant])], allCities: [...allCitiesPermissionsOf([grant])] },
  };
}

/** What the index route answers, read back the way the browser does. */
function indexFor(lang: Lang) {
  const own = lang === 'hi' ? hi : en;
  const other = lang === 'hi' ? en : hi;
  const items = buildAdminSubItems(own, other, { apiSettings: true });
  const pages = ALL_ADMIN_SECTIONS.map((section) => ({
    id: section === 'overview' ? 'admin_console' : `admin_${section}`,
    title: own.portal[`nav_${section}`],
    ...(section === 'overview' ? {} : { section }),
    keywords: adminSectionWords(section, other),
  }));
  return readAdminIndex(JSON.parse(JSON.stringify({ items, pages })));
}

function placesFor(role: RoleKey, lang: Lang = 'en'): AdminPlace[] {
  const access = accessOfRole(role);
  const portal = (lang === 'hi' ? hi : en).portal;
  const screens = sectionsFor(ALL_ADMIN_SECTIONS, access).map((section): AdminPlace => ({
    id: section,
    section,
    kind: 'screen',
    title: portal[`nav_${section}`],
    parent: null,
    href: section === 'overview' ? '/admin' : `/admin/${section}`,
    keywords: [],
  }));
  return buildAdminPlaces(screens, indexFor(lang), access);
}

const OWNER = { en: placesFor('super_admin', 'en'), hi: placesFor('super_admin', 'hi') };
const first = (query: string, lang: Lang = 'en') => findPlaces(query, OWNER[lang])[0]?.id;

/** Query → the first result a super admin gets. The nine words the founder's old search found nothing for come first. */
const EXPECTED: readonly (readonly [query: string, place: string])[] = [
  ['mechanic', 'ustaad'],
  ['whatsapp', 'analytics.tab.whatsapp'],
  ['signup', 'customers.tab.signups'],
  ['payout', 'partners.tab.payouts'],
  ['invite', 'partners.tab.invites'],
  ['cod', 'customers.tab.cod'],
  ['brand', 'catalogue'],
  ['policy', 'content.tab.policies'],
  ['visitor', 'analytics'],
  // English
  ['home', 'overview'],
  ['orders', 'orders'],
  ['refund', 'refunds'],
  ['refund overdue', 'refunds.tab.overdue'],
  ['approve refund', 'refunds.tab.waiting'],
  ['ticket', 'support'],
  ['complaint', 'support'],
  ['rider', 'delivery.tab.agents'],
  ['rider payout', 'delivery.tab.payouts'],
  ['suspend shop', 'partners'],
  ['homepage', 'layout'],
  ['price request', 'partners.tab.prices'],
  ['cash on delivery', 'customers.tab.cod'],
  ['block customer', 'customers.tab.accounts'],
  ['utm', 'analytics.tab.links'],
  ['qr code', 'analytics.tab.links'],
  ['retention', 'analytics.tab.growth'],
  ['faq', 'chatbot.tab.answers'],
  ['odometer', 'garage.tab.odometer'],
  ['vehicle', 'garage'],
  ['synonyms', 'catalogue.tab.synonyms'],
  ['sponsored', 'catalogue.tab.boosts'],
  ['email template', 'notifications.tab.emails'],
  ['verify mechanic', 'ustaad.tab.verify'],
  ['appeals', 'ustaad.tab.appeals'],
  ['hunar points', 'ustaad.tab.set_levels'],
  ['who changed', 'audit'],
  ['csv', 'exports'],
  ['password', 'account'],
  ['staff', 'staff'],
  ['coupon', 'coupons'],
  ['bulk quote', 'quotes'],
  ['payments and refunds', 'settings.cat.payments'],
  ['service area', 'settings.cat.area'],
  // Half a word, a typing mistake
  ['refu', 'refunds'],
  ['analitics', 'analytics'],
  // Hinglish
  ['dukaan', 'partners'],
  ['grahak', 'customers'],
  ['paisa wapas', 'refunds'],
  ['shikayat', 'support'],
  ['naya order', 'orders'],
  ['mistri', 'ustaad'],
  ['gaadi', 'garage'],
  ['bikri', 'analytics'],
  // Review of 2026-12-25: our own company against a partner's, papers for the accountant, and words that found something odd.
  ['company details', 'settings.cat.store'],
  ['company gstin', 'settings.cat.store'],
  ['gstin', 'settings.cat.store'],
  ['store address', 'settings.cat.store'],
  ['support number', 'settings.cat.store'],
  ['phone number', 'settings.cat.store'],
  ['workshop gstin', 'partners.tab.changes'],
  ['invoice', 'exports'],
  ['tax', 'exports'],
  ['gst report', 'exports'],
  ['bill', 'exports'],
  ['hsn', 'catalogue'],
  ['revenue', 'analytics'],
  ['abandoned cart', 'analytics.tab.growth'],
  ['cart', 'analytics.tab.growth'],
  ['logo', 'content'],
  ['backup', 'usage'],
  // WhatsApp has two places: who got a message and who wrote (Analytics), and the texts we send (Notifications).
  ['whatsapp report', 'analytics.tab.whatsapp'],
  ['who wrote on whatsapp', 'analytics.tab.whatsapp'],
  ['whatsapp kisko gaya', 'analytics.tab.whatsapp'],
  ['whatsapp template', 'notifications.tab.whatsapp'],
  ['whatsapp budget', 'notifications.tab.whatsapp'],
  // Hindi
  ['मैकेनिक', 'ustaad'],
  ['ऑर्डर', 'orders'],
  ['रिफ़ंड', 'refunds'],
  ['शिकायत', 'support'],
  ['कूपन', 'coupons'],
  ['ग्राहक', 'customers'],
  ['दुकान का भुगतान', 'partners.tab.payouts'],
  ['साइन अप', 'customers.tab.signups'],
  ['व्हाट्सऐप', 'analytics.tab.whatsapp'],
  ['व्हाट्सऐप किसने लिखा', 'analytics.tab.whatsapp'],
  ['सेटिंग', 'settings'],
];

describe('the search of the admin finds the place (founder 2026-12-25)', () => {
  it('has at least forty rows in three ways of writing', () => {
    expect(EXPECTED.length).toBeGreaterThanOrEqual(40);
  });

  it.each(EXPECTED)('%s → %s, on the English screen', (query, place) => {
    expect(first(query, 'en')).toBe(place);
  });

  it.each(EXPECTED)('%s → %s, on the Hindi screen', (query, place) => {
    expect(first(query, 'hi')).toBe(place);
  });

  it('a payout is found for shops and for delivery agents', () => {
    const top = findPlaces('payout', OWNER.en)
      .slice(0, 3)
      .map((p) => p.id);
    expect(top).toEqual(expect.arrayContaining(['partners.tab.payouts', 'delivery.tab.payouts']));
  });

  it('whatsapp: the numbers first, the texts we send second, single settings and meters after them', () => {
    for (const [query, lang] of [
      ['whatsapp', 'en'],
      ['WhatsApp', 'hi'],
      ['व्हाट्सऐप', 'hi'],
    ] as const)
      expect(
        findPlaces(query, OWNER[lang])
          .slice(0, 2)
          .map((p) => p.id),
        query,
      ).toEqual(['analytics.tab.whatsapp', 'notifications.tab.whatsapp']);
    // Who may not read the numbers of every city goes to the texts at once, and the other way round.
    expect(findPlaces('whatsapp', placesFor('city_manager')).map((p) => p.id)).not.toContain(
      'analytics.tab.whatsapp',
    );
    expect(findPlaces('whatsapp', placesFor('finance'))[0]?.id).toBe('analytics.tab.whatsapp');
  });

  it('our own company stands before a workshop that changes its GSTIN', () => {
    for (const lang of ['en', 'hi'] as const)
      expect(
        findPlaces('gstin', OWNER[lang])
          .slice(0, 2)
          .map((p) => p.id),
        lang,
      ).toEqual(['settings.cat.store', 'partners.tab.changes']);
  });

  it('what the admin does not have finds nothing, not something that only looks alike', () => {
    for (const query of ['commission', 'referral', 'maintenance'])
      expect(
        findPlaces(query, OWNER.en).map((p) => p.id),
        query,
      ).toEqual([]);
  });

  it('a sure hit is not followed by words that only look alike', () => {
    const got = findPlaces('payout', OWNER.en).map((p) => p.section);
    expect(got).not.toContain('layout');
    // With no sure hit, the typing mistake still finds its place.
    expect(first('layuot')).toBe('layout');
  });

  it('no row says the same thing twice', () => {
    for (const lang of ['en', 'hi'] as const)
      for (const p of OWNER[lang]) expect(p.title, p.id).not.toBe(p.parent);
  });

  it('a screen is not crowded out by single settings', () => {
    for (const query of ['whatsapp', 'cod', 'roadside', 'orders'])
      expect(findPlaces(query, OWNER.en)[0]?.kind, query).not.toBe('item');
  });

  it('one single setting is still found by its name', () => {
    expect(first(en.portal.api_set_checkout_online_payment_minutes)).toBe(
      'settings.key.checkout.online_payment_minutes',
    );
  });

  it('letters inside a title still find it, and nonsense finds nothing', () => {
    expect(findPlaces('eleted', OWNER.en)).toEqual([]);
    expect(findPlaces('outing', OWNER.en).map((p) => p.id)).toContain('orders');
    expect(findPlaces('zzqx', OWNER.en)).toEqual([]);
    expect(findPlaces('   ', OWNER.en)).toEqual([]);
  });
});

describe('only what this person may open is offered', () => {
  const ids = (role: RoleKey) => new Set(placesFor(role).map((p) => p.id));

  it('finance: refunds and shop payouts, no Mechanic Network, no unfinished sign-ups, no staff list', () => {
    const got = ids('finance');
    for (const id of ['refunds', 'refunds.tab.overdue', 'partners.tab.payouts', 'delivery.tab.payouts'])
      expect(got, id).toContain(id);
    for (const id of ['ustaad', 'ustaad.tab.queue', 'customers.tab.signups', 'staff', 'delivery.tab.jobs'])
      expect(got, id).not.toContain(id);
    expect(findPlaces('mechanic network', placesFor('finance')).some((p) => p.section === 'ustaad')).toBe(
      false,
    );
  });

  it('a city manager: their city, but no tab whose numbers cover every city', () => {
    const got = ids('city_manager');
    expect(got).toContain('orders');
    for (const id of [
      'analytics.tab.links',
      'analytics.tab.growth',
      'customers.tab.accounts',
      'customers.tab.signups',
      'partners.tab.payouts',
      'usage',
      'errors',
    ])
      expect(got, id).not.toContain(id);
  });

  it('nobody is offered a tab of a screen that is not in their menu', () => {
    for (const role of (Object.keys(ROLES) as RoleKey[]).filter((r) => ROLES[r].staff)) {
      const access = accessOfRole(role);
      const menu = new Set<string>(sectionsFor(ALL_ADMIN_SECTIONS, access));
      for (const p of placesFor(role)) expect(menu.has(p.section), `${role}: ${p.id}`).toBe(true);
    }
  });
});

describe('the index as the browser reads it', () => {
  it('drops anything malformed', () => {
    expect(readAdminIndex(null)).toEqual({ words: new Map(), items: [] });
    const read = readAdminIndex({
      pages: [{ id: 'admin_orders', title: 'x', section: 'orders', keywords: [1, 'a'] }, 7],
    });
    expect(read.words.get('orders')).toEqual(['a']);
  });

  it('every link of an item stays inside its own screen', () => {
    for (const p of OWNER.en)
      expect(p.href.startsWith(p.section === 'overview' ? '/admin' : `/admin/${p.section}`), p.id).toBe(true);
  });
});

describe('text that is only a record (usability stage 3)', () => {
  // The first row is then a record, and an Enter waits for it: a screen that matched would be opened instead.
  it.each(['98765 00001', '9876500001', '7k3m9q', 'MD-RPR-2026-7K3M9Q'])('%s matches no screen', (query) => {
    expect(findPlaces(query, OWNER.en)).toEqual([]);
    expect(findPlaces(query, OWNER.hi)).toEqual([]);
  });
});
