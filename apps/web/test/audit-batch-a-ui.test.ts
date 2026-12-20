import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';

const read = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const devanagari = /[ऀ-ॿ]/;

// Audit batch A (2026-12-02): UI findings, each guarded where a unit test can see it; geometry is in the state audit.
describe('workshops: empty result has one next action, no sort line, equal paired buttons', () => {
  const finder = read('components/workshops/workshop-finder-api.tsx');
  it('the empty card carries one button (book at a workshop / let MechDost choose)', () => {
    // 2026-12-21: the workshop case has a title + line with the workshop tile ("joining soon"); still one button.
    expect(finder).toMatch(/\{noneFound \? \(\s*<div[^>]*>\s*\{home \? \(\s*<p[^>]*>\{h\('homeNone'\)\}/);
    expect(finder).toContain("{w('api_noneTitle')}");
    expect(finder).toContain("{w('api_noneNearby')}");
    expect(finder).toContain("{home ? h('bookAtWorkshop') : w('api_chooseSubmit')}");
    // The "Let MechDost choose" opener below is not repeated while the empty card offers it.
    expect(finder).toContain(') : noneFound ? null : (');
    expect(en.homeService.bookAtWorkshop).toBe('Book at a workshop');
    expect(hi.homeService.bookAtWorkshop).toMatch(devanagari);
  });
  it('no "Sorted by distance" over an empty result', () => {
    expect(finder).toContain('origin && list.length > 0 ?');
    expect(read('components/workshops/workshop-finder.tsx')).toContain('origin && results.length > 0 ?');
  });
  it('"At the workshop" and "At my home" are an equal-width pair', () => {
    const fields = read('components/workshops/home-mode-fields.tsx');
    expect(fields).toContain('grid max-w-md grid-cols-2 gap-2');
    expect(fields).toMatch(/const radio = [^;]*justify-center/);
  });
});

describe('shop: category chips', () => {
  const shop = read('components/catalogue/shop-browser.tsx');
  it('the row fades at its edges and keeps the chosen chip in view; fields clear the sticky header', () => {
    expect(shop).toContain('scroll-fade-x');
    // CSS only (JS budget): the chosen chip is its row's initial scroll target.
    expect(read('app/[locale]/globals.css')).toMatch(
      /\.scroll-fade-x \[aria-current='page'\] \{\s*scroll-initial-target: nearest;/,
    );
    expect(shop).not.toContain('row.scrollLeft =');
    expect(read('app/[locale]/globals.css')).toMatch(
      /form\[role='search'\] :is\(input, select\) \{\s*scroll-margin-top/,
    );
    const css = read('app/[locale]/globals.css');
    expect(css).toMatch(/\.scroll-fade-x \{\s*mask-image/);
    expect(css).toContain('animation-timeline: scroll(self inline)');
  });
});

describe('tap targets of 24 px (WCAG 2.5.8)', () => {
  it('breadcrumb and back links are at least 24 px tall', () => {
    const product = read('app/[locale]/shop/[slug]/page.tsx');
    expect(product).toMatch(/<LocalLink\s+href="\/shop"\s+className="inline-flex min-h-6 items-center/);
    expect(product).toMatch(
      /query=\{\{ category: product\.category\.slug \}\}\s*className="inline-flex min-h-6/,
    );
    for (const page of [
      'app/[locale]/quotes/new/page.tsx',
      'app/[locale]/workshops/[slug]/page.tsx',
      'app/[locale]/support/guest/page.tsx',
    ])
      expect(read(page), page).toMatch(
        /className="inline-flex min-h-6 items-center text-sm font-bold text-ink hover:underline"/,
      );
  });
  it('the policy and reCAPTCHA links sit on a 24 px line as 24 px inline blocks', () => {
    expect(read('app/[locale]/shop/[slug]/page.tsx')).toContain(
      'className="inline-block min-h-6 font-bold text-ink underline',
    );
    expect(read('components/commerce/checkout-form.tsx')).toContain(
      'inline-block min-h-6 font-bold underline',
    );
    const notice = read('components/auth/recaptcha-notice.tsx');
    expect(notice).toContain("'inline-block min-h-6 font-bold");
    expect(notice).toContain('text-xs leading-6');
  });
  it('the seller form uses the sign-up "+91" prefix and the standard 24 px checkbox', () => {
    const seller = read('components/partners/seller-application-form.tsx');
    expect(seller).toContain('{invite ? null : <PhonePrefix />}');
    expect(seller).toContain('mt-0.5 size-6 shrink-0 accent-[var(--color-accent-button)]');
    expect(read('components/auth/login-flow.tsx')).toContain('<PhonePrefix className="h-12" />');
  });
});

describe('product page LCP picture', () => {
  it('the first gallery picture loads at high priority with the column width as sizes', () => {
    expect(read('components/catalogue/product-photo.tsx')).toContain(
      "...(priority ? { fetchPriority: 'high' as const } : {})",
    );
    // The column width lives in the one sizes table (lib/product-photo-sizes.ts, 2026-12-03); the page uses it.
    const page = read('app/[locale]/shop/[slug]/page.tsx');
    expect(page).toMatch(/priority=\{i === 0\}[\s\S]{0,160}sizes=\{PHOTO_SIZES\.hero\}/);
    expect(read('lib/product-photo-sizes.ts')).toContain(
      "hero: '(min-width: 1024px) 620px, (min-width: 768px) 45vw, 90vw'",
    );
  });
});

describe('sign-up heading follows the mode (en + hi)', () => {
  it('the page h1 swaps by CSS on data-auth-flow', () => {
    expect(read('app/[locale]/login/page.tsx')).toContain(
      '<span className="auth-h1-signup">{t(\'signupPageTitle\')}</span>',
    );
    expect(read('components/auth/login-flow.tsx')).toContain(
      "data-auth-flow={step.startsWith('signup') ? 'signup' : 'signin'}",
    );
    const css = read('app/[locale]/globals.css');
    expect(css).toMatch(
      /\.auth-page:has\(\[data-auth-flow='signup'\]\) \.auth-h1-signin \{\s*display: none;/,
    );
    expect(en.auth.signupPageTitle).toBe('Join MechDost');
    expect(hi.auth.signupPageTitle).toMatch(devanagari);
  });
});

describe('copy fixes (founder 2026-11-27 and 2026-12-02)', () => {
  it('admin chatbot topic says Mechanic Network', () => {
    expect(en.adminChatbot.topic_mechanic_network).toBe('Mechanic Network');
    // Hindi name since 2026-12-08: उस्ताद अड्डा (decisions).
    expect(hi.adminChatbot.topic_mechanic_network).toBe('उस्ताद अड्डा');
  });
  it('the order route no longer promises cash on delivery to everyone; the shop says Chhattisgarh', () => {
    expect(en.home.route.step1Body).toContain('approved accounts');
    expect(hi.home.route.step1Body).toContain('मंज़ूर');
    expect(en.pages.shop.titleLine2).toBe('Across Chhattisgarh.');
    expect(hi.pages.shop.titleLine2).toContain('छत्तीसगढ़');
  });
});

describe('launcher clear spot at rest (founder 2026-12-03, Q-LAUNCH-1 B)', () => {
  it('the audit judges the launcher at the top and at the end of the page only', () => {
    const geo = readFileSync(new URL('../e2e/state-audit/geometry.ts', import.meta.url), 'utf8');
    expect(geo).toMatch(/has\('launcher'\) &&\s*launcherAt &&/);
    expect(geo).toContain('for (const y of [0, document.documentElement.scrollHeight - vh])');
  });
  it('desktop: map controls top-left from 1024 px, the shop listing shows the round button', () => {
    const map = read('components/workshops/workshop-map.tsx');
    expect(map).toContain(
      "const side = window.matchMedia('(min-width: 1024px)').matches ? 'top-left' : 'top-right';",
    );
    expect(map).not.toMatch(/addControl\([^;]*'top-right'\)/);
    expect(read('app/[locale]/shop/page.tsx')).toContain('<div data-launcher-compact hidden />');
    // Product pages too (founder 2026-12-03: the pill sat on the buy box at 1024 x 768).
    expect(read('app/[locale]/shop/[slug]/page.tsx')).toContain('<div data-launcher-compact hidden />');
    expect(read('app/[locale]/globals.css')).toMatch(
      /html:has\(\[data-launcher-compact\]\) \.assistant-launcher \{\s*width: 3rem;/,
    );
  });
  it('phone first views keep controls out of the button lane', () => {
    expect(read('components/catalogue/shop-browser.tsx')).toContain(
      // UI review round 2 (2026-12-13) normalised the button padding; staying out of the lane is justify-self-start.
      'max-tab:justify-self-start',
    );
    expect(read('components/home/hero.tsx')).toContain('max-sm:mr-[60px]');
    for (const f of [
      'components/workshops/workshop-finder-api.tsx',
      'components/workshops/workshop-finder.tsx',
    ])
      expect(read(f)).toContain('max-tab:pr-[60px]');
  });
});
