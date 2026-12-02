/**
 * Header search, design A (founder 2026-12-03: first B, then "we can go ahead with the first one"; mock-up
 * `a-spotlight.html`): from 1024 px a centred palette with a big field, the grouped list and a live preview of the
 * highlighted row; under 1024 px a full-height sheet with a back button, the field on top and the list only. One native
 * modal `<dialog>` (top layer; Esc, Back and the close buttons close it; focus returns to the opener).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = (f: string) => readFileSync(join(__dirname, '..', 'src', 'components', 'site', f), 'utf8');
const css = readFileSync(join(__dirname, '..', 'src', 'app', '[locale]', 'globals.css'), 'utf8');

describe('phone: icon in the top bar, full-screen sheet', () => {
  it('the phone trigger sits inside the top bar', () => {
    const h = src('header.tsx');
    const phone = h.indexOf('variant="phone"');
    expect(phone).toBeGreaterThan(-1);
    expect(phone).toBeLessThan(h.indexOf('</header>'));
  });

  it('the icon is a 48 px named button that says whether the palette is open and what it controls', () => {
    const s = src('search-trigger.tsx');
    expect(s).toContain('aria-controls={isBar ? undefined : INLINE_PANEL_ID}');
    expect(s).toMatch(/aria-expanded=\{isBar \? open : phoneOpen\}/);
    expect(s).toContain('aria-label={label}');
    expect(s).toMatch(/size-12[^']*nav:hidden/);
  });

  it('one native modal dialog: full height with safe areas on phones, a centred 880 px palette from 1024 px', () => {
    const p = src('header-search.tsx');
    expect(p).toContain('<dialog');
    expect(p).toContain('showModal()');
    expect(p).toContain('onCancel=');
    expect(p).toContain("e.key === 'Escape'");
    expect(p).toContain('id={INLINE_PANEL_ID}');
    expect(p).toMatch(/h-dvh/);
    expect(p).toContain('safe-area-inset-top');
    expect(p).toContain('safe-area-inset-bottom');
    expect(p).toContain('nav:w-[min(880px,calc(100%-32px))]');
    expect(p).toMatch(/document\.body\.style\.overflow = 'hidden'/);
  });
});

describe('design A layout (Spotlight with live preview)', () => {
  const p = src('header-search.tsx');
  it('a centred 880 px palette from 1024 px with a 76 px field row; the list and a 320 px preview side by side', () => {
    expect(p).toContain('nav:w-[min(880px,calc(100%-32px))]');
    expect(p).toContain('nav:h-[76px]');
    expect(p).toMatch(/<aside\s+aria-hidden="true"\s+className="hidden w-\[320px\]/);
    expect(p).toContain('const previewRow = rows[active] ?? rows[0];');
  });
  it('the preview button is never in the Tab order (the list is the keyboard path)', () => {
    expect(p).toContain('tabIndex={-1}');
  });
  it('phones: a back button and the field on top, the list only', () => {
    expect(p).toMatch(/ArrowLeft[\s\S]{0,80}size-\[22px\]/);
    expect(p).toMatch(/hidden w-\[320px\][^"]*nav:flex/);
  });
  it('the field and the buttons beside it share one height (paired-align: 48 px phones, 44 px from 1024 px)', () => {
    expect(p).toMatch(/className="h-12 min-w-0 flex-1[^"]*nav:h-11/);
    expect(p).toMatch(
      /grid size-12 shrink-0 place-items-center rounded-xl text-ink hover:bg-pill nav:hidden/,
    );
    expect(p).toMatch(/hidden size-11 shrink-0 place-items-center/);
  });
  it('every option is a 48 px+ target with a clear selected state (pill background and the accent bar)', () => {
    expect(p).toMatch(/relative flex min-h-14 cursor-pointer items-center/);
    expect(p).toContain('before:bg-accent');
    expect(p).toMatch(/flex min-h-11 cursor-pointer flex-col items-center/);
  });
  it('section headers label their groups and are not options; the listbox exists only with options', () => {
    expect(p).toMatch(/role="group"\s+aria-labelledby=\{headId\}/);
    expect(p).toMatch(/id=\{headId\}\s+role="presentation"/);
    expect(p).toContain('{rows.length > 0 ? (');
  });
  it('motion only from 1024 px and never under reduced motion', () => {
    expect(css).toMatch(
      /@media \(min-width: 1024px\) and \(prefers-reduced-motion: no-preference\)\s*\{\s*\.search-pop/,
    );
  });
  it('key hints show from 1024 px only', () => {
    expect(p).toMatch(/hidden h-12 shrink-0 items-center gap-5 border-t[^"]*nav:flex/);
  });
});
