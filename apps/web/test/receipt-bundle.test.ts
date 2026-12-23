/**
 * JS budget guard for the order-placed receipt (decision 2026-12-04, spec 16): the motion and sound engine is only
 * ever `import()`ed (never in a page's first load), the checkout's submit path carries only the tiny arm, and the paid-online
 * receipt is its own chunk. A static import found here would put the engine on every order and checkout page.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const staticImports = (code: string) =>
  [...code.matchAll(/^import\s+(?!type\b)[^;]*?from\s+'([^']+)'/gms)].map((m) => m[1] ?? '');

describe('receipt bundle split', () => {
  it.each([
    'components/commerce/receipt-card.tsx',
    'components/commerce/order-view.tsx',
    'components/commerce/order-view-api.tsx',
    'components/commerce/checkout-form.tsx',
    'components/commerce/paid-receipt.tsx',
  ])('%s never imports the engine statically', (file) => {
    expect(staticImports(src(file)).filter((p) => p.includes('receipt-engine'))).toEqual([]);
  });

  it('the card loads the engine on demand', () => {
    expect(src('components/commerce/receipt-card.tsx')).toContain("import('./receipt-engine')");
  });

  it('the arm travels with the submit path, the checkout loads the paid receipt lazily', () => {
    const checkout = src('components/commerce/checkout-form.tsx');
    const imports = staticImports(checkout);
    // Armed inside the tap by the submit path, which is warmed when the form opens (first-load JS, 2026-12-24).
    expect(staticImports(src('components/commerce/checkout-submit.ts'))).toContain('@/lib/receipt/arm');
    expect(imports).not.toContain('@/lib/receipt/arm');
    expect(imports.filter((p) => /receipt-card|paid-receipt|receipt\/model/.test(p))).toEqual([]);
    expect(checkout).toContain("lazy(() => import('./paid-receipt'))");
  });

  it('the arm has no imports at all (it runs inside the tap)', () => {
    expect(staticImports(src('lib/receipt/arm.ts'))).toEqual([]);
  });
});
