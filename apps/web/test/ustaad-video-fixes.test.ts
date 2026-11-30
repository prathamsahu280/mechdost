import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// Founder video 2026-11-30 (live /ustaad on a phone, account 09).
describe('post action bar: one consistent row', () => {
  const card = read('../src/components/ustaad/feed/post-card.tsx');
  const bar = card.slice(card.indexOf('onClick={() => void like()}'), card.indexOf('<p role="status"'));

  it('puts every count on the icon line, never stacked with the word', () => {
    expect(card).toContain("const actionTop = 'inline-flex h-5 items-center gap-1 tabular-nums'");
    // Five actions, each with an icon line and a word line.
    expect(bar.match(/className=\{actionTop\}|className=\{`\$\{actionTop\}/g)?.length).toBe(5);
    expect(bar.match(/className=\{actionWord\}/g)?.length).toBe(5);
    expect(bar).not.toContain('inline-flex flex-wrap items-center justify-center gap-x-1 text-center');
  });

  it('WhatsApp looks like the other actions (no green box), only its icon keeps the colour', () => {
    expect(bar).not.toContain('bg-whatsapp-bg');
    expect(bar).toContain('${actionTop} text-whatsapp-text');
  });

  it('every action keeps a 44 px+ target and the same height', () => {
    expect(card).toMatch(/const actionBtn =[\s\S]*'press inline-flex min-h-14 min-w-0 flex-1 flex-col/);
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
