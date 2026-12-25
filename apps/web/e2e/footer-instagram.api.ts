/**
 * The link to our Instagram page at the bottom of every page (founder 2026-12-25, spec 08 "Company details"): there while staff
 * filled the address in Admin -> Settings, gone when the field is empty. Run: see `playwright.checkout.config.ts`.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { CONSENT_NOTICE_VERSION } from '@mechdost/shared/privacy';
import { latinOffenders } from '../test/hindi-allowlist';
import { COMPANY_URL } from './helpers/offer-server.ts';

const PAGE = 'https://www.instagram.com/some.page/';

/** What Save in Admin -> Settings -> Company details does: the API then asks the website to renew what it kept. */
async function save(request: APIRequestContext, company: Record<string, string>) {
  expect((await request.put(COMPANY_URL, { data: company })).status()).toBe(204);
  const told = await request.post('/api/revalidate', {
    headers: { 'x-revalidate-secret': process.env.REVALIDATE_SECRET ?? '' },
    data: { tags: ['company'] },
  });
  expect(told.status()).toBe(200);
}

test('is in the footer while staff filled the address, and only then', async ({ page, request }) => {
  test.setTimeout(120_000);
  await page.addInitScript((version) => {
    window.localStorage.setItem(
      'mechdost-consent',
      JSON.stringify({ analytics: false, version, at: '2026-11-01T00:00:00.000Z' }),
    );
  }, CONSENT_NOTICE_VERSION);
  const link = page.locator('footer a[data-track="footer_instagram"]');
  /** The page as it is once the website renewed it (the first visit after a change may still get the old copy). */
  const settled = async (path: string, count: number) => {
    await expect(async () => {
      // As a first visit: the language of the visit before would answer `/` in Hindi.
      await page.context().clearCookies();
      await page.goto(path);
      await expect(link).toHaveCount(count, { timeout: 1_000 });
    }).toPass({ timeout: 30_000 });
  };

  await save(request, {});
  for (const path of ['/', '/hi']) await settled(path, 0);
  await expect(page.locator('footer')).not.toContainText(/instagram|इंस्टाग्राम/i);

  await save(request, { instagramUrl: PAGE });
  for (const [path, name] of [
    ['/', 'Instagram (Opens Instagram in a new tab)'],
    ['/hi', 'इंस्टाग्राम (इंस्टाग्राम नए टैब में खुलता है)'],
  ] as const)
    for (const [width, theme] of [
      [320, 'light'],
      [1280, 'dark'],
    ] as const) {
      await page.setViewportSize({ width, height: 640 });
      await page.emulateMedia({ colorScheme: theme });
      await settled(path, 1);
      await expect(link).toHaveAttribute('href', PAGE);
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      await expect(link).toHaveAccessibleName(name);
      await link.scrollIntoViewIfNeeded();
      const box = await link.boundingBox();
      const card = await page.locator('section[aria-labelledby="footer-help"]').boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual((card?.x ?? 0) + (card?.width ?? 0));
      const axe = await new AxeBuilder({ page }).include('section[aria-labelledby="footer-help"]').analyze();
      expect(axe.violations.map((v) => v.id)).toEqual([]);
      if (path === '/hi')
        expect(
          latinOffenders(await page.locator('section[aria-labelledby="footer-help"]').innerText()),
        ).toEqual([]);
      if (process.env.OFFER_SHOTS)
        await page.locator('footer').screenshot({
          path: `${process.env.OFFER_SHOTS}/footer-${String(width)}-${theme}${path === '/' ? '-en' : '-hi'}.png`,
        });
    }
  // Search engines learn that the page is ours.
  expect(await page.locator('script[type="application/ld+json"]').first().textContent()).toContain(PAGE);

  await save(request, {});
  await settled('/', 0);
});
