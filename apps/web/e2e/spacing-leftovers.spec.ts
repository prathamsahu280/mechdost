import { expect, test } from '@playwright/test';

/**
 * Save and Add to cart on the product page are at least 8 px apart (lead 2026-12-17: they were 4 px). The desktop (1440) and
 * mobile (390) projects, English and Hindi, light and dark.
 */
const SLUG = 'castrol-activ-4t-20w40-900ml';

for (const [prefix, save, add] of [
  ['', /^Save/u, /^Add to cart/u],
  ['/hi', /सेव|सहेज/u, /कार्ट/u],
] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`Save and Add to cart are at least 8 px apart (${prefix === '' ? 'en' : 'hi'}, ${theme})`, async ({
      page,
    }) => {
      await page.goto(`${prefix}/shop/${SLUG}`);
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t);
      }, theme);
      const saveBtn = page.getByRole('button', { name: save }).first();
      const addBtn = page.getByRole('button', { name: add }).first();
      test.skip((await saveBtn.count()) === 0, 'no Save button in this data mode');
      await expect(addBtn).toBeVisible();
      const a = await saveBtn.boundingBox();
      const b = await addBtn.boundingBox();
      expect(a).not.toBeNull();
      expect(b).not.toBeNull();
      if (a && b) expect(b.y - (a.y + a.height)).toBeGreaterThanOrEqual(8);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
}
