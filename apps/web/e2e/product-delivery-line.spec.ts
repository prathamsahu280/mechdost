import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

/**
 * The product page's delivery line (spec 02, 2026-12-16): a 1-day shop offer says "Delivery in 1 day in selected Raipur PIN
 * codes" (the API marks it; the browser demo marks its 1-day parts), never "across Chhattisgarh" and never a PIN list.
 * English and Hindi, light and dark; no horizontal overflow, no axe violations. Desktop 1440 and mobile 390 are the two
 * Playwright projects.
 */
const SLUG = 'castrol-activ-4t-20w40-900ml';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

for (const [locale, prefix, line] of [
  ['en', '', 'Delivery in 1 day in selected Raipur PIN codes'],
  ['hi', '/hi', 'चुने हुए रायपुर पिन कोड में 1 दिन में डिलीवरी'],
] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`product delivery line, ${locale}, ${theme}`, async ({ page }) => {
      await page.goto(`${prefix}/shop/${SLUG}`);
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t);
      }, theme);
      await expect(page.getByText(line).first()).toBeVisible();
      // The delivery sentence itself names the city and no place list, and never the old region wording.
      const sentence = page.getByText(line).first();
      await expect(sentence).not.toContainText(/Chhattisgarh|छत्तीसगढ़|\b49[23]\d{3}\b/u);
      await expect(page.locator('main')).not.toContainText(/Delivery in \d+ days? across/u);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
      expect(results.violations.map((v) => v.id)).toEqual([]);
    });
  }
}
