import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Staff and partner pages on phones (founder 2026-11-30, visual review): a slim footer instead of the shop footer with
 * its WhatsApp help card, no announcement bar, and the admin title in the sign-out row (two rows of chrome, not four).
 */
let segment: string | null = null;
vi.mock('next/navigation', () => ({ useSelectedLayoutSegment: () => segment }));
const { FooterGate, StaffPhoneHidden } = await import('../src/components/site/footer-gate');

const full = createElement('p', null, 'FULL');
const slim = createElement('p', null, 'SLIM');

describe('FooterGate', () => {
  beforeEach(() => {
    segment = null;
  });

  for (const s of [null, 'shop', 'garage', 'account']) {
    it(`shop pages (${String(s)}) keep only the full footer`, () => {
      segment = s;
      const html = renderToStaticMarkup(createElement(FooterGate, { full, slim }));
      expect(html).toBe('<p>FULL</p>');
    });
  }

  for (const s of ['admin', 'partner']) {
    it(`${s} pages show the slim footer on phones and the full one from 760 px`, () => {
      segment = s;
      const html = renderToStaticMarkup(createElement(FooterGate, { full, slim }));
      expect(html).toContain('<div class="tab:hidden"><p>SLIM</p></div>');
      expect(html).toContain('<div class="hidden tab:block"><p>FULL</p></div>');
    });
  }
});

describe('StaffPhoneHidden', () => {
  it('hides its children on phones on staff pages only', () => {
    segment = 'admin';
    expect(renderToStaticMarkup(createElement(StaffPhoneHidden, null, full))).toBe(
      '<div class="hidden tab:block"><p>FULL</p></div>',
    );
    segment = 'shop';
    expect(renderToStaticMarkup(createElement(StaffPhoneHidden, null, full))).toBe('<p>FULL</p>');
  });
});

describe('the slim footer keeps what the law and the person need', () => {
  const src = readFileSync(join(__dirname, '../src/components/site/footer.tsx'), 'utf8');
  const slimSrc = src.slice(src.indexOf('const slim = ('));
  it('privacy policy, privacy choices, copyright, language and theme; no WhatsApp card', () => {
    expect(slimSrc).toContain('/policies/privacy');
    expect(slimSrc).toContain('ConsentChoicesButton');
    expect(slimSrc).toContain('CompanyCopyright');
    expect(slimSrc).toContain('LanguageSwitcher');
    expect(slimSrc).toContain('ThemeToggle');
    expect(slimSrc).not.toContain('whatsapp');
  });
});

describe('the admin heading (CI 2026-11-30: the only h1 was hidden on phones)', () => {
  const layout = readFileSync(join(__dirname, '../src/app/[locale]/admin/layout.tsx'), 'utf8');
  it('has exactly one h1, never inside a phone-hidden wrapper, with Sign out beside it on phones', () => {
    expect(layout.match(/<h1\b/g)).toHaveLength(1);
    expect(layout).not.toMatch(/hidden tab:block[^>]*>\s*<PageIntro/);
    expect(layout).not.toMatch(/<h1[^>]*\bhidden\b/);
    expect(layout).toContain('<PortalSignOut className="tab:hidden" />');
  });
});
