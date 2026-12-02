/**
 * Phone search (founder 2026-12-02, replaces the inline field of 2026-11-27): under 1024 px the header's search icon
 * opens the same palette as a full-screen sheet with the field on top and the safe areas kept; from 1024 px it is the
 * centred palette. One native modal `<dialog>` for both (top layer: above the privacy banner and the chat sheet;
 * Esc, Back and the close button close it, focus returns to the opener).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = (f: string) => readFileSync(join(__dirname, '..', 'src', 'components', 'site', f), 'utf8');

describe('phone search: icon in the top bar, full-screen sheet', () => {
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
    expect(s).not.toContain('inline={');
  });

  it('the palette is a native modal dialog: full screen under 1024 px, centred from 1024 px', () => {
    const p = src('header-search.tsx');
    expect(p).toContain('<dialog');
    expect(p).toContain('showModal()');
    expect(p).toContain('onCancel=');
    expect(p).toContain("e.key === 'Escape'");
    expect(p).toContain('id={INLINE_PANEL_ID}');
    // Phone: the whole viewport (dynamic height for the keyboard), safe areas kept; desktop: 640 px, 78vh.
    expect(p).toMatch(/h-dvh/);
    expect(p).toMatch(/pt-\[env\(safe-area-inset-top\)\]/);
    expect(p).toMatch(/safe-area-inset-bottom/);
    expect(p).toMatch(/nav:w-\[min\(640px,100%\)\]/);
    // The page behind does not scroll while it is open.
    expect(p).toMatch(/document\.body\.style\.overflow = 'hidden'/);
  });

  it('footer key hints show from 1024 px only', () => {
    expect(src('header-search.tsx')).toMatch(/hidden shrink-0 items-center gap-4 border-t[^"]*nav:flex/);
  });
});

describe('search field and close button share one height (paired-align, founder 2026-12-01)', () => {
  const file = src('header-search.tsx');
  it('48 px on phones, 44 px from 1024 px, for both', () => {
    expect(file).toMatch(/className="h-12 min-w-0 flex-1[^"]*nav:h-11/);
    expect(file).toMatch(/grid size-12 shrink-0[^"]*nav:size-11/);
  });
});

describe('rows: one height, a clear selected state, 44 px+ targets', () => {
  const file = src('header-search.tsx');
  it('every option is at least 48 px high and the selected one has the accent bar', () => {
    expect(file).toMatch(/relative flex min-h-12 cursor-pointer items-center/);
    expect(file).toContain('before:bg-accent');
  });
  it('section headers label their groups and are not options', () => {
    expect(file).toMatch(/role="group"\s+aria-labelledby=/);
    expect(file).toMatch(
      /role="presentation"[\s\S]{0,240}g\.id === 'recent'\s*\?\s*`\$\{headerClass\} flex min-h-12/,
    );
    // The listbox exists only when it has options (no empty listbox for axe or screen readers).
    expect(file).toContain('{rows.length > 0 ? (');
  });
});
