import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { USTAAD_CLIENT_EVENT_SCHEMAS } from '@mechdost/shared/ustaad/analytics';
import { gateContent, memberGateView } from '../src/lib/ustaad/standing-view';

const src = (rel: string) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8');
const DEVANAGARI = /[ऀ-ॿ]/;

/**
 * Founder 2026-12-03 (phone video, live, signed in as super admin): "It shows me join button but I'm admin", the join
 * card repeated down the Home, no clear way back to MechDost, and customers or signed-out visitors cannot easily reach
 * the Mechanic Network preview.
 */
describe('who sees what on a network page (one rule per viewer kind)', () => {
  const ok = (member: { status: string; restrictedMode?: string } | null, staffPreview: boolean) => ({
    state: 'ok' as const,
    data: { member, staffPreview },
  });
  const err = (status: number, code: string) => ({ state: 'error' as const, status, code });

  // Signed out: the server draws the static preview before any of this runs (guardUstaadPage → 'preview').
  const viewers = {
    customerNonMember: err(403, 'USTAAD_NOT_ELIGIBLE'),
    applicantInReview: err(403, 'USTAAD_NOT_ELIGIBLE'),
    eligibleNotJoined: err(404, 'USTAAD_NOT_MEMBER'),
    member: ok({ status: 'active' }, false),
    restricted: ok({ status: 'restricted' }, false),
    banned: ok({ status: 'banned' }, false),
    bannedByApi: err(403, 'USTAAD_BANNED'),
    staff: ok(null, true),
  } as const;

  it('maps each viewer kind to one gate view', () => {
    expect(memberGateView(viewers.customerNonMember)).toBe('not_eligible');
    expect(memberGateView(viewers.applicantInReview)).toBe('not_eligible');
    expect(memberGateView(viewers.eligibleNotJoined)).toBe('join');
    expect(memberGateView(viewers.member)).toBe('member');
    expect(memberGateView(viewers.restricted)).toBe('limited');
    expect(memberGateView(viewers.banned)).toBe('banned');
    expect(memberGateView(viewers.bannedByApi)).toBe('banned');
    expect(memberGateView(viewers.staff)).toBe('staff');
  });

  it('staff and members never get a join prompt, on a page or in a section', () => {
    for (const place of ['page', 'section'] as const) {
      expect(gateContent(memberGateView(viewers.staff), place)).not.toBe('join');
      expect(gateContent(memberGateView(viewers.member), place)).toBe('children');
    }
    expect(gateContent('staff', 'page')).toBe('staff');
  });

  it('a restricted member gets the limited banner once per page, never once per section', () => {
    expect(gateContent(memberGateView(viewers.restricted), 'page')).toBe('limited');
    expect(gateContent(memberGateView(viewers.restricted), 'section')).toBe('children');
    // The Home's page-level gate draws it above the page.
    const common = src('components/ustaad/common.tsx');
    const banned = common.slice(
      common.indexOf('export function BannedGate('),
      common.indexOf('function NonMemberCard('),
    );
    expect(banned).toMatch(/view === 'limited'/);
    expect(banned).toMatch(/<LimitedBanner \/>/);
  });

  it('a section of a page (the Home trending tags and feed) draws nothing for non-members: the page shows one card', () => {
    for (const view of ['join', 'staff', 'not_eligible', 'banned', 'staff_2fa'] as const)
      expect(gateContent(view, 'section')).toBe('nothing');
    expect(gateContent('join', 'page')).toBe('join');
    expect(gateContent('not_eligible', 'page')).toBe('not_eligible');
  });

  it('the Home decides once (BannedGate) and its inner gates are sections', () => {
    const home = src('app/[locale]/ustaad/page.tsx');
    const inner = home.match(/<MemberGate\b[^>]*>/g) ?? [];
    expect(inner.length).toBeGreaterThan(0);
    for (const tag of inner) expect(tag).toContain('section');
    const common = src('components/ustaad/common.tsx');
    // The join card is drawn in one place; the staff card has one action, to the community console.
    expect(common.match(/t\('joinCta'\)/g)).toHaveLength(1);
    expect(common).toMatch(/view === 'staff'/);
    expect(common).toContain("localePath('/admin/ustaad', locale)");
    expect(common).toContain('data-track="ustaad_staff_console"');
  });

  it('the "moderation tools in ⋯" note steps aside for the staff card (it would promise posts staff cannot see)', () => {
    expect(src('components/ustaad/common.tsx')).toMatch(/data-staff-card=\{staff \? '' : undefined\}/);
    expect(src('app/[locale]/ustaad/layout.tsx')).toMatch(/className="u-content /);
    expect(src('app/[locale]/ustaad/ustaad.css')).toMatch(
      /\.u-content:has\(\[data-staff-card\]\) \[data-staff-view\] \{\s*display: none;/,
    );
  });

  it('staff card and back link copy exist in English and Hindi', () => {
    for (const key of ['staffCardTitle', 'staffCardBody', 'staffCardAction', 'backToSite'] as const) {
      expect(en.ustaad.shell[key]).toBeTruthy();
      expect(hi.ustaad.shell[key]).toMatch(DEVANAGARI);
    }
  });
});

describe('Back to MechDost from the network (founder 2026-12-03)', () => {
  const layout = src('app/[locale]/ustaad/layout.tsx');
  const nav = src('components/ustaad/shell/ustaad-nav.tsx');
  const me = src('app/[locale]/ustaad/me/page.tsx');

  it('the header logo is an explicit back link: chevron, label, tooltip, 48 px, client navigation', () => {
    const link = /<Link\s+href=\{localePath\('\/', locale\)\}([\s\S]*?)>/.exec(layout);
    expect(link?.[1]).toContain("aria-label={t('backToSite')}");
    expect(link?.[1]).toContain("title={t('backToSite')}");
    expect(link?.[1]).toContain('data-track="ustaad_back_to_site"');
    expect(link?.[1]).toContain('min-h-12');
    expect(layout).toMatch(/<UstaadIcon name="chevronLeft"/);
  });

  it('the desktop rail and the Me page also carry it', () => {
    expect(nav).toContain('data-track="ustaad_back_to_site"');
    expect(layout).toMatch(/back=\{\{/);
    expect(me).toContain('data-track="ustaad_back_to_site"');
    expect(me).toContain("localePath('/', locale)");
  });

  it('the click is in the typed analytics catalogue', () => {
    expect(Object.keys(USTAAD_CLIENT_EVENT_SCHEMAS)).toContain('ustaad_back_to_site');
  });
});

describe('Easy way into the Mechanic Network preview (founder 2026-12-03)', () => {
  const band = src('components/home/mechanics-band.tsx');
  const mechanics = src('app/[locale]/mechanics/page.tsx');
  const css = src('app/[locale]/globals.css');

  it('home band: the signed-out pitch links to the network preview, beside the one primary action', () => {
    expect(band).toContain('href="/ustaad"');
    expect(band).toContain('data-track="home_mechanics_network"');
    expect(band.match(/ bg-accent-button /g)).toHaveLength(1);
  });

  it('the audience band\'s "Mechanic Network" card (shown signed in and out) opens the preview itself', () => {
    // One card, no second teaser under it: a signed-in customer reaches the preview in one tap from the home page.
    const audience = src('components/home/audience-band.tsx');
    expect(audience).toMatch(/network \? '\/ustaad' : '\/mechanics'/);
    expect(src('app/[locale]/page.tsx')).toMatch(/audiences: <AudienceBand network=\{network\} \/>/);
    expect(band).not.toContain('mn-teaser');
    expect(css).not.toContain('mn-teaser');
  });

  it('home band, audience card and /mechanics never link to the network when it is off (it 404s then)', () => {
    expect(band).toMatch(/access !== 'off'/);
    expect(mechanics).toMatch(/access !== 'off'/);
    expect(src('app/[locale]/page.tsx')).toMatch(
      /const network = \(await publishedUstaadAccess\(\)\) !== 'off'/,
    );
  });

  it('/mechanics: "See the Mechanic Network" near the top, server-rendered', () => {
    expect(mechanics).toContain('data-track="mechanics_see_network"');
    expect(mechanics).toMatch(/localePath\('\/ustaad', locale\)/);
  });

  it('copy in English and Hindi', () => {
    for (const key of ['seeNetwork'] as const) {
      expect(en.home.mechanicsBand[key]).toBeTruthy();
      expect(hi.home.mechanicsBand[key]).toMatch(DEVANAGARI);
    }
    expect(en.pages.mechanics.seeNetwork).toBeTruthy();
    expect(hi.pages.mechanics.seeNetwork).toMatch(DEVANAGARI);
  });
});
