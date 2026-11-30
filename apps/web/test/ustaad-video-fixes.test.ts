import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// Founder video 2026-11-30 (live /ustaad on a phone, account 09).
describe('post action bar: one consistent row', () => {
  const card = read('../src/components/ustaad/feed/post-card.tsx');
  const bar = card.slice(card.indexOf('onClick={() => void like()}'), card.indexOf('<p role="status"'));

  // Redesign approved 2026-11-30: one tool strip, icon and count on one line, the word in each button's name.
  const css = read('../src/app/[locale]/ustaad/ustaad.css');

  it('puts every count on the icon line, never stacked with a word', () => {
    expect(card).toContain('<div className="u-tools">');
    expect(bar.match(/className="u-tool[ "]/g)?.length ?? 0).toBeGreaterThanOrEqual(4);
    expect(css).toMatch(/\.u-tool \{[^}]*display: inline-flex;[^}]*align-items: center;/);
    expect(css).not.toMatch(/\.u-tool \{[^}]*flex-direction: column/);
  });

  it('WhatsApp looks like the other actions (no green box), only its colour marks it', () => {
    expect(bar).not.toContain('bg-whatsapp-bg');
    expect(css).toMatch(/\.u-tool-share \{[^}]*color: var\(--color-whatsapp-text\)/);
    expect(css).not.toMatch(/\.u-tool-share \{[^}]*background/);
  });

  it('every action keeps a 44 px+ target and the same height', () => {
    expect(css).toMatch(/\.u-tool \{[^}]*min-height: 46px;[^}]*min-width: 44px;/);
  });
});

describe('profile actions: one tidy grid', () => {
  const profile = read('../src/components/ustaad/feed/profile-screen.tsx');

  it('Follow spans the top, then Connect · Message · more share one row', () => {
    expect(profile).toContain('grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2');
    expect(profile).toMatch(/btnPrimary\} col-span-3/);
    expect(profile).not.toContain('<div className="flex flex-wrap gap-2">');
  });

  it('Connect and Message may wrap their words inside the button instead of overflowing', () => {
    expect(profile).toContain("btnQuiet.replace(' px-4 ', ' px-2.5 ')} text-center leading-tight");
  });
});
