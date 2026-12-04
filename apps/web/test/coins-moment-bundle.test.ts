/**
 * JS budget guard for the Coins moment (decision 2026-12-04, spec 16): the motion and sound engine is only ever
 * `import()`ed (never in the order page's first load); the order views carry only the card and the tiny arm.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CLIENT_EVENT_SCHEMAS } from '@mechdost/shared/analytics';

const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const staticImports = (code: string) =>
  [...code.matchAll(/^import\s+(?!type\b)[^;]*?from\s+'([^']+)'/gms)].map((m) => m[1] ?? '');

describe('coins moment bundle split', () => {
  it.each([
    'components/commerce/coins-earned-card.tsx',
    'components/commerce/order-view.tsx',
    'components/commerce/order-view-api.tsx',
  ])('%s never imports the engine statically', (file) => {
    expect(staticImports(src(file)).filter((p) => p.includes('coins-engine'))).toEqual([]);
  });

  it.each(['components/commerce/order-view.tsx', 'components/commerce/order-view-api.tsx'])(
    '%s loads the card itself as its own chunk',
    (file) => {
      const code = src(file);
      expect(staticImports(code).filter((p) => p.includes('coins-earned-card'))).toEqual([]);
      expect(code).toContain("import('./coins-earned-card')");
    },
  );

  it('the card loads the engine on demand', () => {
    expect(src('components/commerce/coins-earned-card.tsx')).toContain("import('./coins-engine')");
  });

  it('the arm imports only the receipt arm (no imports of its own)', () => {
    expect(staticImports(src('lib/coins-moment/arm.ts'))).toEqual(['@/lib/receipt/arm']);
  });

  it('coins are never money on the card: no ₹ and no price formatting', () => {
    const card = src('components/commerce/coins-earned-card.tsx');
    expect(card).not.toContain('formatPrice');
    expect(card).not.toContain('₹');
  });
});

describe('coins moment analytics (spec 12)', () => {
  it('shown carries counts and flags only; the Sound switch its state', () => {
    const shown = CLIENT_EVENT_SCHEMAS.coins_moment_shown;
    expect(
      shown.safeParse({ code: 'MD-RPR-2026-AAAAAA', coins: 40, animated: true, sound: false }).success,
    ).toBe(true);
    expect(
      shown.safeParse({ code: 'MD-RPR-2026-AAAAAA', coins: 40, animated: true, sound: false, balance: 200 })
        .success,
    ).toBe(false);
    expect(CLIENT_EVENT_SCHEMAS.coins_moment_sound_toggled.safeParse({ on: true }).success).toBe(true);
  });
});
