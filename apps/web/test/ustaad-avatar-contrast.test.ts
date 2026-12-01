import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * UI state audit 2026-12-01 (API-USTAAD-MY-REACTIONS, dark): white initials on `bg-success` failed axe contrast. In the
 * dark theme `success` and `ink` turn light (packages/ui/src/tokens.css), so white text on them is unreadable. Every
 * avatar tint carries its own text colour and only theme-safe pairs are used.
 */
const src = readFileSync(new URL('../src/components/ustaad/feed/social-common.tsx', import.meta.url), 'utf8');

describe('initials avatar tints', () => {
  it('never puts white text on a background that turns light in dark mode', () => {
    const tints = /const AVATAR_TINTS = \[([^\]]*)\]/.exec(src)?.[1] ?? '';
    expect(tints).not.toMatch(/'bg-success'|'bg-ink'|"bg-success"|"bg-ink"/);
    expect(tints).toMatch(/bg-success-bg text-success/);
  });

  it('the avatar does not force white text on every tint', () => {
    expect(src).not.toMatch(/font-extrabold text-white \$\{tint\}/);
  });
});
