import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { NETWORK_TAB } from '@/lib/nav';

/**
 * Founder 2026-12-01: "for mechanics at the bottom bar … remove one of the 4 … and then add mechanic network down
 * there for easy accessibility". Network members (approved mechanics; workshops no longer since 2026-12-06; `html[data-partner]`
 * from the pre-paint hint) see "Network" in place of "Workshops" (finding a workshop is for vehicle owners); everyone else
 * keeps today's bar. CSS-only swap, so the static page needs no session read and nothing shifts.
 */
const src = (rel: string) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8');

describe('network tab for Mechanic Network members', () => {
  it('opens the Mechanic Network and replaces the Workshops tab', () => {
    expect(NETWORK_TAB).toMatchObject({ key: 'mechanics', href: '/ustaad', replaces: 'workshops' });
  });

  it('the layout adds it to the dock with member-only / guest-only classes', () => {
    const layout = src('app/[locale]/layout.tsx');
    expect(layout).toMatch(/NETWORK_TAB/);
    expect(layout).toMatch(/tab-member-only/);
    expect(layout).toMatch(/tab-guest-only/);
  });

  it('CSS swaps them before first paint for Mechanic Network members only, never for a workshop (2026-12-06)', () => {
    const css = src('app/[locale]/globals.css');
    expect(css).toMatch(/html\[data-partner~='mechanic'\] \.tab-guest-only/);
    expect(css).toMatch(/html:not\(\[data-partner~='mechanic'\]\) \.tab-member-only \{/);
    // Founder 2026-12-06: "We won't give Mechanic Network access to workshop owners".
    expect(css).not.toMatch(/data-partner~='workshop'\] \.tab-guest-only/);
    expect(css).not.toMatch(/data-partner~='workshop'\]\) \.tab-member-only/);
  });

  it('the dock counts only the tabs one person can see (five columns stay five)', () => {
    expect(src('components/site/mobile-tab-bar.tsx')).toMatch(/tab-member-only/);
  });

  it('label in English and Devanagari', () => {
    expect(en.tabs.network).toBe('Network');
    expect(hi.tabs.network).toMatch(/[ऀ-ॿ]/);
  });

  it('the header and footer Mechanic Network links hide for a workshop account that is not a member (2026-12-06)', () => {
    const css = src('app/[locale]/globals.css');
    expect(css).toMatch(
      /html\[data-partner~='workshop'\]:not\(\[data-partner~='mechanic'\]\) \.net-hide-workshop \{\s*display: none;/,
    );
    expect(src('app/[locale]/layout.tsx')).toMatch(
      /key: MECHANICS_NAV\.key,[\s\S]{0,250}className: 'net-hide-workshop'/,
    );
    expect(src('components/site/footer.tsx')).toMatch(
      /href: '\/mechanics',[\s\S]{0,120}className: 'net-hide-workshop'/,
    );
    expect(src('components/site/nav-links.tsx')).toMatch(
      /<li key=\{item\.key\} className=\{item\.className\}>/,
    );
  });

  it('the workshop portal no longer links to the Mechanic Network', () => {
    expect(src('app/[locale]/partner/workshop/page.tsx')).not.toMatch(/WorkshopNetworkCard|\/mechanics/);
  });
});
