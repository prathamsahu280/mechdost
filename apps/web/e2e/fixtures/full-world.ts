/**
 * The "full" world of the state audit (founder 2026-12-01, the /account overlap photo): the busy world plus every
 * data-dependent block of the signed-in customer pages, so the blocks render and the scroll sweep and geometry checks
 * measure them. The audit missed "Recently viewed" under the account overview because no row ever seeded a view.
 *
 * Seeded here: recently viewed (browser list, 8 products) and coins (earn and redeem entries); the harness adds three
 * saved vehicles and three saved addresses. Blocks that exist only with the real API (wishlist, notifications list,
 * saved Ustaad posts) are covered by the api-mode rows (`model-api.ts`).
 */
import { DEMO_PRODUCTS } from '../../src/demo/catalogue';

/** `customerWithSavedData` kind that stores three vehicles and three addresses. */
export const FULL_WORLD_ADDRESSES = 'few';

export function fullWorld(now: number): Record<string, unknown> {
  const day = 24 * 60 * 60 * 1000;
  const recent = DEMO_PRODUCTS.slice(0, 8).map((p, i) => ({ slug: p.slug, at: now - (i + 1) * 3_600_000 }));
  const coin = (id: string, delta: number, kind: 'earn' | 'redeem', reason: string, ago: number) => ({
    id,
    accountId: 'demo-customer',
    delta,
    kind,
    reason,
    orderCode: null,
    by: null,
    at: new Date(now - ago * day).toISOString(),
  });
  return {
    'mechdost-recent': recent,
    'mechdost-demo-coins': [
      coin('coin-full-1', 120, 'earn', 'Order MD-RPR-2026-HND004', 20),
      coin('coin-full-2', 80, 'earn', 'Review', 12),
      coin('coin-full-3', -50, 'redeem', 'Discount', 5),
    ],
  };
}
