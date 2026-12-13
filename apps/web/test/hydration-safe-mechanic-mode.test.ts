import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Founder 2026-12-13: "the header changes after the page loads" = React error #418 on mechdost.com. Cause:
 * `mechanicRoadsideOn()` read `document.documentElement` while the Mechanic counter rendered, so the server HTML (no
 * document) lacked the "Roadside jobs" row that the first client render had (the attribute is on once roadside mechanics
 * are switched on). Rule: nothing that reads `document`, `window`, cookies or storage may run in a component body; use
 * `useSyncExternalStore` with a server snapshot (or an effect).
 */
const SRC = join(__dirname, '..', 'src');
const files = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? files(p) : n.endsWith('.tsx') ? [p] : [];
  });

describe('mechanic mode is hydration safe', () => {
  it('no component calls the document readers directly while rendering', () => {
    const offenders = files(SRC).flatMap((p) =>
      readFileSync(p, 'utf8')
        .split('\n')
        .filter(
          (l) => /\{\s*mechanicRoadsideOn\(\)/.test(l) || /^\s*const \w+ = mechanicRoadsideOn\(\)/.test(l),
        )
        .map((l) => `${p}: ${l.trim()}`),
    );
    expect(offenders).toEqual([]);
  }, 60_000);

  it('the render hook has a server snapshot of false', () => {
    const src = readFileSync(join(SRC, 'lib', 'use-mechanic-roadside.ts'), 'utf8');
    expect(src).toMatch(/useSyncExternalStore\(noSubscription, mechanicRoadsideOn, \(\) => false\)/);
  });

  it('both components that show the Roadside jobs row use the hook', () => {
    for (const f of [
      'components/auth/account-menu-panel.tsx',
      'components/home/mechanic-counter-island.tsx',
    ]) {
      const src = readFileSync(join(SRC, f), 'utf8');
      expect(src, f).toContain('useMechanicRoadsideOn()');
      expect(src, f).not.toMatch(/[^e]mechanicRoadsideOn\(\)/);
    }
  });
});
