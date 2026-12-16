/**
 * Prefetch on intent (2026-12-15): one visit to /shop plus six scrolls made 87 `_rsc` requests on the live site (24
 * product pages, every category link, filter, sort and paging link), and a burst of them took the API's database
 * connections. The same visit must now make fewer than 15; hovering a card still prefetches its page. Config:
 * `playwright.ustaad-feed.config.ts`; the build must be `.next-api`.
 */
import { expect, test, type Page } from '@playwright/test';
import { settle } from './harness.ts';

const LIMIT = 15;

async function visit(page: Page): Promise<string[]> {
  const seen: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('_rsc='))
      seen.push(new URL(r.url()).pathname + new URL(r.url()).search.replace(/_rsc=[^&]*/, '_rsc'));
  });
  await page.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => route.abort());
  await page.goto('/shop');
  await settle(page);
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, 700);
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(1_500);
  return seen;
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const)
  test.describe(`shop prefetch · ${String(width)}`, () => {
    test.setTimeout(2 * 60_000);

    test(`one visit plus six scrolls makes under ${String(LIMIT)} _rsc requests`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const seen = await visit(page);
      // The numbers are the point of this test: they go in the report, so print them as the failure message too.
      expect(
        seen.length,
        `${String(width)}: ${String(seen.length)} _rsc requests: ${JSON.stringify(seen.slice(0, 40))}`,
      ).toBeLessThan(LIMIT);
    });

    test('hovering a product card still prefetches its page', async ({ page }) => {
      await page.setViewportSize({ width, height });
      await visit(page);
      const card = page.locator('a[href^="/shop/"]').first();
      const href = (await card.getAttribute('href')) ?? '';
      const asked = page.waitForRequest(
        (r) => r.url().includes('_rsc=') && new URL(r.url()).pathname === href,
        {
          timeout: 5_000,
        },
      );
      await card.scrollIntoViewIfNeeded();
      await card.hover();
      await card.dispatchEvent('touchstart');
      await asked;
    });
  });
