import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import {
  applicationStatus,
  partnerHintCookie,
  partnerKindsFromRoles,
  partnerKindsOf,
  partnerSpace,
  PARTNER_PORTAL,
  PARTNER_SPACE_KEYS,
  partnerSpaceCopy,
} from '@/lib/partner-space';
import { SIGNED_IN_INIT_SCRIPT } from '@/lib/signed-in-hint';

const src = (rel: string) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8');

/** Runs the pre-paint script against a stand-in document; returns the attributes it set on `<html>`. */
function prepaint(cookie: string): Map<string, string> {
  const attrs = new Map<string, string>();
  const document = {
    cookie,
    documentElement: { setAttribute: (n: string, v: string) => attrs.set(n, v) },
  };
  runInNewContext(SIGNED_IN_INIT_SCRIPT, { document });
  return attrs;
}

const grant = (role: string, shopId: string | null = null, workshopId: string | null = null) => ({
  role,
  shopId,
  workshopId,
});

// Founder 2026-12-01: partners who are already signed in should not be asked to "Become a partner" again.
describe('partner space variant', () => {
  it('waits for the session before choosing (no flash of the wrong block)', () => {
    expect(partnerSpace({ hydrated: false, kinds: ['shop'] })).toEqual({ variant: 'checking' });
  });

  it("guest and plain customer keep today's pitch", () => {
    expect(partnerSpace({ hydrated: true, kinds: partnerKindsOf(null) }).variant).toBe('pitch');
    expect(
      partnerSpace({ hydrated: true, kinds: partnerKindsOf({ role: 'customer', partnerKinds: [] }) }).variant,
    ).toBe('pitch');
    expect(partnerSpace({ hydrated: true, kinds: partnerKindsOf({ role: 'customer' }) }).variant).toBe(
      'pitch',
    );
  });

  it("staff keep today's pages even with a partner grant", () => {
    expect(partnerKindsOf({ role: 'admin', partnerKinds: ['shop'] })).toEqual([]);
  });

  it.each([
    ['shop', ['garage', 'mechanic', 'delivery_agent']],
    ['workshop', ['seller', 'delivery_agent']],
    ['delivery_agent', ['seller', 'garage', 'mechanic']],
    ['mechanic', ['seller', 'garage', 'delivery_agent']],
  ] as const)('a %s partner gets their space and quiet links only for other kinds', (kind, also) => {
    const s = partnerSpace({
      hydrated: true,
      kinds: partnerKindsOf({ role: 'customer', partnerKinds: [kind] }),
    });
    expect(s).toEqual({ variant: 'space', kinds: [kind], pending: [], alsoApply: also });
  });

  it('demo accounts without stored kinds use their landing role', () => {
    expect(partnerKindsOf({ role: 'shop' })).toEqual(['shop']);
    expect(partnerKindsOf({ role: 'workshop' })).toEqual(['workshop']);
    expect(partnerKindsOf({ role: 'delivery_agent' })).toEqual(['delivery_agent']);
  });

  it('multi-role: one dashboard per kind, the main one first, no apply link for a held kind', () => {
    const s = partnerSpace({ hydrated: true, kinds: ['mechanic', 'workshop', 'shop'] });
    expect(s).toEqual({
      variant: 'space',
      kinds: ['shop', 'workshop', 'mechanic'],
      pending: [],
      alsoApply: ['delivery_agent'],
    });
  });

  it('a pending application shows its status instead of an apply link', () => {
    const s = partnerSpace({
      hydrated: true,
      kinds: ['shop'],
      applications: { mechanic: 'review', delivery_agent: 'approved' },
    });
    expect(s).toEqual({
      variant: 'space',
      kinds: ['shop'],
      pending: [
        { kind: 'mechanic', status: 'review' },
        { kind: 'delivery_agent', status: 'approved' },
      ],
      alsoApply: ['garage'],
    });
  });

  it('a status for a kind already held is ignored', () => {
    const s = partnerSpace({ hydrated: true, kinds: ['mechanic'], applications: { mechanic: 'review' } });
    expect(s.variant === 'space' && s.pending).toEqual([]);
  });

  it('maps API application states', () => {
    expect(applicationStatus('new')).toBe('review');
    expect(applicationStatus('in_review')).toBe('review');
    expect(applicationStatus('approved')).toBe('approved');
    expect(applicationStatus('rejected')).toBeNull();
    expect(applicationStatus(null)).toBeNull();
  });
});

describe('partner kinds from GET /v1/me grants', () => {
  it('reads shop, workshop, delivery agent and mechanic grants; ignores customer and staff-only roles', () => {
    expect(
      partnerKindsFromRoles([
        grant('customer'),
        grant('seller_staff', 's1'),
        grant('workshop_owner', null, 'w1'),
        grant('mechanic'),
        grant('delivery_agent'),
        grant('ops_manager'),
        grant('seller_owner', 's2'),
      ]),
    ).toEqual(['shop', 'workshop', 'delivery_agent', 'mechanic']);
    expect(partnerKindsFromRoles([grant('customer')])).toEqual([]);
  });

  it('every kind has a dashboard', () => {
    expect(PARTNER_PORTAL).toEqual({
      shop: '/partner/shop',
      workshop: '/partner/workshop',
      delivery_agent: '/partner/delivery',
      mechanic: '/ustaad',
    });
  });
});

describe('pre-paint partner hint', () => {
  it('marks <html data-partner> only while signed in, with a valid value', () => {
    expect(prepaint('md-signed-in=1; md-partner=shop.mechanic').get('data-partner')).toBe('shop mechanic');
    expect(prepaint('md-partner=shop').has('data-partner')).toBe(false);
    expect(prepaint('md-signed-in=1').has('data-partner')).toBe(false);
    expect(prepaint('md-signed-in=1; md-partner=x"><script').has('data-partner')).toBe(false);
    expect(prepaint('md-signed-in=1').has('data-signed-in')).toBe(true);
  });

  it('cookie carries the kinds only (no identity) and clears when there are none', () => {
    expect(partnerHintCookie(['mechanic', 'shop'])).toMatch(
      /^md-partner=shop\.mechanic; path=\/; max-age=31536000/,
    );
    expect(partnerHintCookie([])).toMatch(/^md-partner=; path=\/; max-age=0/);
  });

  it('sign-in writes the hint, sign-out clears it, real sign-in stores every kind', () => {
    const session = src('demo/session.ts');
    expect(session).toMatch(/partnerKinds: partnerKindsFromRoles\(me\.roles\)/);
    expect(session).toMatch(/writePartnerHint\(\[\]\)/);
    expect(src('demo/session-state.ts')).toMatch(/syncPartnerHint\(partnerKindsOf\(value\)\)/);
  });
});

describe('surfaces', () => {
  it('home teaser and /partners hide the pitch for partners and show the space slot', () => {
    expect(src('components/home/partner-teaser.tsx')).toMatch(/className="pp-out pt-16"/);
    expect(src('components/home/partner-teaser.tsx')).toMatch(/<PartnerSpaceSlot surface="home"/);
    const page = src('app/[locale]/partners/page.tsx');
    expect(page).toMatch(/<PartnerSpaceSlot surface="partners" heading="h1" \/>/);
    expect(page).toMatch(/<div className="pp-out">/);
    const css = src('app/[locale]/globals.css');
    expect(css).toMatch(/html\[data-partner\] \.pp-out,\s*html:not\(\[data-partner\]\) \.pp-in/);
  });

  it("footer swaps each held kind's apply link for its dashboard", () => {
    const footer = src('components/site/footer.tsx');
    // Mechanic mode (2026-12-08) appends ` mx-hide` to the seller and workshop rows.
    expect(footer).toMatch(/className=\{`pp-hide-\$\{link\.kind\}/);
    expect(footer).toMatch(/className=\{`pp-show-\$\{link\.kind\}`\}/);
    expect(footer).toMatch(/data-track=\{`footer_partner_dashboard_\$\{link\.kind\}`\}/);
  });

  it('dashboard buttons carry click ids', () => {
    const island = src('components/partners/partner-space.tsx');
    expect(island).toMatch(/data-track=\{`\$\{surface\}_partner_space_open_\$\{kind\}`\}/);
    expect(island).toMatch(/data-track=\{`\$\{surface\}_partner_space_apply_\$\{kind\}`\}/);
  });

  it('copy exists in English and Devanagari', () => {
    const e = en.home.partnerSpace as Record<string, string>;
    const h = hi.home.partnerSpace as Record<string, string>;
    for (const k of [
      ...PARTNER_SPACE_KEYS,
      'dash_shop',
      'dash_workshop',
      'dash_delivery_agent',
      'dash_mechanic',
    ]) {
      expect(e[k], k).toBeTruthy();
      expect(h[k], k).toMatch(/[ऀ-ॿ]/);
    }
    expect(e.title).toContain('{name}');
    expect(h.title).toContain('{name}');
  });
});

/**
 * Live 2026-12-01 09:40 IST: every signed-in partner got the error page on the home page ("N(...).replace is not a
 * function"). next-intl precompiles messages (next.config.ts `precompile: true`), so the raw `getMessages()` group
 * handed `title` ("Welcome back, {name}", the only one with an argument) to the island as compiled data, not text.
 */
describe('partner space copy reaches the island as plain text', () => {
  it('is built with the translator, the {name} slot kept for the island', () => {
    const calls: [string, Record<string, string> | undefined][] = [];
    const t = (key: string, values?: Record<string, string>) => {
      calls.push([key, values]);
      const raw = (en.home.partnerSpace as Record<string, string>)[key] ?? key;
      return values ? raw.replace('{name}', values.name ?? '') : raw;
    };
    const copy = partnerSpaceCopy(t);
    expect(Object.keys(copy).sort()).toEqual([...PARTNER_SPACE_KEYS].sort());
    expect(Object.values(copy).every((v) => typeof v === 'string')).toBe(true);
    expect(copy.title).toBe('Welcome back, {name}');
  });

  it('the slot never passes raw messages (precompiled ones are not strings)', () => {
    const slot = src('components/partners/partner-space-slot.tsx');
    expect(slot).not.toMatch(/getMessages\(/);
    expect(slot).toMatch(/partnerSpaceCopy\(/);
  });

  it('the island survives a non-string value instead of crashing the page', () => {
    expect(src('components/partners/partner-space.tsx')).toMatch(/typeof v === 'string'/);
  });
});
