import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The light/dark switch is on the screens that have no site footer (founder 2026-12-01). */
const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
interface Messages {
  ustaad: { shell: { themeDark: string }; media: { themeDark: string; themeHint: string } };
  garage: { g_theme: string };
}
const en = JSON.parse(read('../../packages/shared/src/i18n/en.json')) as Messages;
const hi = JSON.parse(read('../../packages/shared/src/i18n/hi.json')) as Messages;

describe('theme switch placement', () => {
  it('Me > My choices renders the labelled theme row', () => {
    const src = read('src/components/ustaad/card/my-choices.tsx');
    expect(src).toContain('<ThemeRow');
    expect(src).toContain('ustaad_theme_toggle');
  });

  it('the network header shows the icon button from 768 px only (below it the name, Izzat chip and buttons fill the header)', () => {
    const src = read('src/app/[locale]/ustaad/layout.tsx');
    expect(src).toContain('<ThemeIconButton');
    expect(src).toContain('hidden min-[768px]:inline-flex');
  });

  it('the garage top bar renders the icon button with its click id', () => {
    const src = read('src/components/garage/g-top.tsx');
    expect(src).toContain('<ThemeIconButton');
    expect(src).toContain('garage_theme_toggle');
  });

  it('the garage top bar leaves the title room at 320-480 px (back and language words appear from 480 px)', () => {
    const src = read('src/components/garage/g-top.tsx');
    expect(src).toContain('hidden min-[480px]:inline');
    expect(src).toContain('max-[479px]:sr-only');
  });

  it('the network Me theme case has the same mocks as the Me card', () => {
    const src = read('e2e/state-audit/api-mode/fixtures.ts');
    expect(src).toMatch(/case 'API-USTAAD-THEME':\s*return ustaadMeMocks\(\)/);
  });

  it('the network name is words-for-screen-readers from 480 to 639 px (it overlapped the Izzat chip there)', () => {
    const src = read('src/app/[locale]/ustaad/layout.tsx');
    // Since the name became a link (founder 2026-12-01): the link shows from 360 to 479 px and from 640 px; between,
    // a plain screen-reader line keeps the name without an invisible tab stop.
    expect(src).toContain('sr-only min-[360px]:hidden min-[480px]:block min-[640px]:hidden');
    expect(src).toContain('min-[360px]:block min-[480px]:hidden min-[640px]:block');
  });

  it('the garage add-vehicle audit row opens its sheet (the hook only runs for a case with `open`)', () => {
    const src = read('e2e/state-audit/model.ts');
    const row = src.slice(src.indexOf("code: 'ACC-MYGARAGE-ADD'"), src.indexOf("code: 'WS-FINDER'"));
    expect(row).toContain("{ name: 'open', values: ['first'] }");
  });

  it('reuses the footer toggle logic (no second theme system) and keeps 44 px targets', () => {
    const src = read('src/components/site/theme-switch.tsx');
    expect(src).toContain("from '@/lib/theme-client'");
    expect(src).toContain('toggleTheme');
    expect(src).toContain('aria-pressed');
    expect(read('src/app/[locale]/garage/garage.css')).toMatch(
      /\.g-icon-btn \{[^}]*min-width: 44px;[^}]*height: 44px/,
    );
  });

  it('has English and Hindi labels', () => {
    for (const m of [en, hi]) {
      expect(m.ustaad.shell.themeDark).toBeTruthy();
      expect(m.ustaad.media.themeDark).toBeTruthy();
      expect(m.ustaad.media.themeHint).toBeTruthy();
      expect(m.garage.g_theme).toBeTruthy();
    }
    expect(hi.garage.g_theme).not.toBe(en.garage.g_theme);
  });
});
