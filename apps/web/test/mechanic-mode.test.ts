import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { readMechanicMode, readMechanicVariant } from '@mechdost/shared/mechanic-mode';
import { CLIENT_EVENT_SCHEMAS } from '@mechdost/shared/analytics';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { afterSignInPath, landingKind } from '@/lib/auth/landing';
import { demoMechanicCookies, mechanicModeAttrs, mechanicModeFor } from '@/lib/mechanic-mode';
import { partnerKindsOf } from '@/lib/partner-space';
import { SIGNED_IN_INIT_SCRIPT } from '@/lib/signed-in-hint';
import { payRange } from '@/lib/mechanic-counter';
import { SEEDED_ACCOUNTS } from '@/demo/session-state';

/**
 * Mechanic mode (founder 2026-12-08, PROPOSED; spec 23 § 4c): "make mechanic login be more prominent … we dont need to
 * show them workshops and for business page". Pure rules, the pre-paint script, the CSS gate and the role matrix in the
 * markup sources. The e2e spec `e2e/mechanic-mode.spec.ts` checks the same in a browser.
 */
const src = (rel: string) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8');

/** Runs the pre-paint script against a stand-in `<html>`; returns its attributes afterwards. */
function prepaint(cookie: string, start: Record<string, string>): Map<string, string> {
  const attrs = new Map(Object.entries(start));
  const documentElement = {
    hasAttribute: (n: string) => attrs.has(n),
    setAttribute: (n: string, v: string) => attrs.set(n, v),
    removeAttribute: (n: string) => attrs.delete(n),
  };
  runInNewContext(SIGNED_IN_INIT_SCRIPT, { document: { cookie, documentElement } });
  return attrs;
}

describe('mechanic mode: who gets it', () => {
  it('only a viewer with the mechanic kind, only while the switch is on', () => {
    expect(mechanicModeFor(['mechanic'], 'b')).toBe(true);
    expect(mechanicModeFor(['workshop', 'mechanic'], 'a')).toBe(true);
    expect(mechanicModeFor(['mechanic'], null)).toBe(false);
    for (const kinds of [[], ['shop'], ['workshop'], ['delivery_agent']])
      expect(mechanicModeFor(kinds, 'c')).toBe(false);
  });

  it('staff never (their kinds are empty), customers and signed-out visitors never', () => {
    expect(partnerKindsOf({ role: 'admin', partnerKinds: ['mechanic'] })).toEqual([]);
    expect(partnerKindsOf(null)).toEqual([]);
    expect(partnerKindsOf({ role: 'customer', partnerKinds: [] })).toEqual([]);
  });

  it('the demo mechanic login is a member customer (docs/runbooks/demo.md)', () => {
    const m = SEEDED_ACCOUNTS.find((a) => a.id === 'demo-mechanic');
    expect(m?.phone).toBe('9000000008');
    expect(m?.role).toBe('customer');
    expect(partnerKindsOf(m ?? null)).toEqual(['mechanic']);
  });
});

describe('mechanic mode: settings and attributes', () => {
  it('a malformed or missing answer is off (today’s site)', () => {
    expect(readMechanicMode(null)).toEqual({ enabled: false, landing: 'network' });
    expect(readMechanicMode({ enabled: 'yes' })).toEqual({ enabled: false, landing: 'network' });
    expect(readMechanicMode({ enabled: true, landing: 'home' })).toEqual({ enabled: true, landing: 'home' });
    expect(readMechanicVariant('c')).toBe('c');
    expect(readMechanicVariant('z')).toBe('b');
  });

  it('writes data-mx only when on; data-mx-demo only in demo builds', () => {
    expect(mechanicModeAttrs({ enabled: false, landing: 'network' }, 'b', false)).toEqual({
      'data-mx-landing': 'network',
    });
    expect(mechanicModeAttrs({ enabled: true, landing: 'home' }, 'c', true)).toEqual({
      'data-mx': 'c',
      'data-mx-landing': 'home',
      'data-mx-demo': '',
    });
  });

  it('demo route cookies: only known values', () => {
    expect(demoMechanicCookies('b', null)?.[0]).toMatch(/^md-mxv=b; path=\//);
    expect(demoMechanicCookies('off', 'home')).toHaveLength(2);
    expect(demoMechanicCookies('x', 'nowhere')).toBeNull();
    expect(demoMechanicCookies(null, null)).toBeNull();
  });

  it('the pre-paint script honours the demo cookies only in demo builds', () => {
    const cookie = 'md-mxv=c; md-mxl=home';
    const demo = prepaint(cookie, { 'data-mx': 'b', 'data-mx-landing': 'network', 'data-mx-demo': '' });
    expect(demo.get('data-mx')).toBe('c');
    expect(demo.get('data-mx-landing')).toBe('home');
    const prod = prepaint(cookie, { 'data-mx': 'b', 'data-mx-landing': 'network' });
    expect(prod.get('data-mx')).toBe('b');
    expect(prod.get('data-mx-landing')).toBe('network');
    expect(prepaint('md-mxv=off', { 'data-mx': 'b', 'data-mx-demo': '' }).has('data-mx')).toBe(false);
    // A forged value never reaches the attribute.
    expect(prepaint('md-mxv=b%22', { 'data-mx': 'a', 'data-mx-demo': '' }).get('data-mx')).toBe('a');
  });

  it('the pre-paint script still marks partners (signed in) alongside', () => {
    const out = prepaint('md-signed-in=1; md-partner=mechanic', {});
    expect(out.get('data-partner')).toBe('mechanic');
  });
});

describe('mechanic mode: landing after sign-in', () => {
  it('a mechanic customer lands on the network (or home, per the admin setting); a return path wins', () => {
    expect(afterSignInPath({ next: null, role: 'customer', locale: 'en', mechanic: 'network' })).toBe(
      '/ustaad',
    );
    expect(afterSignInPath({ next: null, role: 'customer', locale: 'hi', mechanic: 'network' })).toBe(
      '/hi/ustaad',
    );
    expect(afterSignInPath({ next: null, role: 'customer', locale: 'en', mechanic: 'home' })).toBe('/');
    expect(afterSignInPath({ next: '/checkout', role: 'customer', locale: 'en', mechanic: 'network' })).toBe(
      '/checkout',
    );
  });

  it('everyone else is unchanged; a workshop owner who is also a mechanic keeps the portal', () => {
    expect(afterSignInPath({ next: null, role: 'customer', locale: 'en' })).toBe('/');
    expect(afterSignInPath({ next: null, role: 'customer', locale: 'en', mechanic: null })).toBe('/');
    expect(afterSignInPath({ next: null, role: 'workshop', locale: 'en', mechanic: 'network' })).toBe(
      '/partner/workshop',
    );
    expect(afterSignInPath({ next: null, role: 'admin', locale: 'en', mechanic: 'network' })).toMatch(
      /^\/admin/,
    );
  });

  it('names the landing for analytics', () => {
    expect(landingKind('/ustaad', null)).toBe('network');
    expect(landingKind('/hi', null)).toBe('home');
    expect(landingKind('/checkout', '/checkout')).toBe('next');
    expect(landingKind('/partner/shop', null)).toBe('portal');
    expect(
      CLIENT_EVENT_SCHEMAS.signin_landing.safeParse({ dest: 'network', mechanic: true, path: '/login' })
        .success,
    ).toBe(true);
    expect(
      CLIENT_EVENT_SCHEMAS.mechanic_mode_viewed.safeParse({ variant: 'b', state: 'member', path: '/' })
        .success,
    ).toBe(true);
  });
});

describe('mechanic mode: what hides and what shows (markup)', () => {
  const css = src('app/[locale]/globals.css');
  const layout = src('app/[locale]/layout.tsx');
  const home = src('app/[locale]/page.tsx');

  it('CSS keys every rule on the switch AND the mechanic kind (nobody else changes)', () => {
    expect(css).toContain("html[data-mx][data-partner~='mechanic'] .mx-hide");
    expect(css).toContain('html:not([data-mx]) .mx-only');
    expect(css).toContain("html:not([data-partner~='mechanic']) .mx-only");
    expect(css).toContain("html:not([data-partner~='mechanic']) .mx-only-b");
    expect(css).toContain("html:not([data-partner~='mechanic']) .mx-only-c");
    expect(css).toContain("html[data-mx='c'][data-partner~='mechanic'] .mx-hide-c");
  });

  it('header and dock: Workshops, Vehicles, For business, Roadside and /mechanics hide; network, jobs, orders show', () => {
    expect(layout).toContain(
      "item.key === 'workshops' || item.key === 'vehicles' ? { className: 'mx-hide' }",
    );
    expect(layout).toContain("className: 'net-hide-workshop mx-hide'");
    expect(layout.match(/className: 'mx-hide'/g)?.length).toBeGreaterThanOrEqual(4);
    expect(layout).toContain('...MX_NAV.map');
    expect(src('lib/nav.ts')).toMatch(/key: 'network', href: '\/ustaad'/);
  });

  it('home: customer-only bands hide, the counter shows in its variant, hidden pages stay linked elsewhere', () => {
    for (const band of ['roadside', 'audiences', 'service', 'workshops'])
      expect(home).toMatch(new RegExp(`${band}: 'mx-hide'`));
    expect(home).toContain('<MechanicCounter slot="top" />');
    expect(home).toContain('<MechanicCounter slot="below-hero" />');
    const footer = src('components/site/footer.tsx');
    expect(footer).toContain("href: '/workshops'");
    expect(footer).toContain("href: '/roadside'");
  });
});

describe('mechanic mode: copy', () => {
  const get = (o: unknown, path: string): unknown =>
    path.split('.').reduce<unknown>((n, k) => (n as Record<string, unknown> | undefined)?.[k], o);
  const keys = [
    'tabs.networkFull',
    'tabs.jobs',
    'tabs.orders',
    'home.hero.openNetwork',
    'chrome.menuMyCard',
    'chrome.menuJobs',
    'chrome.mxChip',
    'chrome.mxChipLabel',
    'chrome.mxChipJoin',
    'footer.colNetwork',
    'home.mechanicCounter.eyebrow',
    'home.mechanicCounter.joinTitle',
    'portal.api_set_site_mechanic_mode',
    'adminSettings.help_site_mechanic_mode',
  ];
  it('every new string exists in English and Hindi, and the Hindi is not English', () => {
    for (const k of keys) {
      expect(typeof get(en, k), k).toBe('string');
      expect(typeof get(hi, k), k).toBe('string');
      expect(get(hi, k), k).not.toBe(get(en, k));
    }
    expect(get(hi, 'tabs.networkFull')).toBe('उस्ताद अड्डा');
  });

  it('pay ranges from integer paise', () => {
    expect(payRange(1_400_000, 1_800_000, 'en')).toBe('₹14,000–₹18,000');
    expect(payRange(1_500_000, 1_500_000, 'en')).toBe('₹15,000');
  });
});
