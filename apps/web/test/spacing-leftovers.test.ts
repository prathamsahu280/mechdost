/**
 * Two small spacing leftovers (lead 2026-12-17). Source checks: the wishlist row sits flush with its heading (no 6 px side
 * padding inside `.wl-slot > div`), and Save and Add to cart on the product page are at least 8 px apart (`mt-1` is 4 px).
 * The measured check at 390 and 1440, light and dark, is `e2e/spacing-leftovers.spec.ts`.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

describe('wishlist rows are flush with their heading', () => {
  const src = read('components/account/wishlist-section-api.tsx');
  it('the row wrapper pads only top and bottom (room for the shadow), never the sides', () => {
    expect(src).not.toMatch(/<div className="p-1\.5">/u);
    expect(src).toMatch(/<div className="py-1\.5">/u);
  });
});

describe('Save and Add to cart are not 4 px apart', () => {
  it.each(['app/[locale]/shop/[slug]/page.tsx', 'components/catalogue/size-buy-box.tsx'])(
    '%s puts at least 8 px between the extras and the main action',
    (file) => {
      const src = read(file);
      const at = src.lastIndexOf('{extras}');
      expect(at).toBeGreaterThan(-1);
      const after = src.slice(at, at + 200);
      expect(after).not.toMatch(/className="mt-1"/u);
      expect(after).toMatch(/className="mt-(?:2|3|4)"/u);
    },
  );
});
