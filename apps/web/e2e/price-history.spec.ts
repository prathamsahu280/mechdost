/**
 * Price history link, line and panel (founder 2026-12-15, version A). Runs on the real-mode build against the audit
 * API (playwright.price-history.config.ts): audit products show every history shape (cycle of five: drop, same, new,
 * up, none), `audit-sizes` has three sizes. At 390, 768 and 1440 px, in English and Hindi, light and dark: the link and
 * line, no overflow, the panel closes by button, Esc and a tap outside, axe finds nothing, the readout answers the
 * keyboard, and the link row never moves the page.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const SIZES = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'computer', width: 1440, height: 900 },
] as const;
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const SHOTS = process.env.PRICE_HISTORY_SHOTS ?? 'test-results/price-history-shots';

const TEXT = {
  en: {
    link: 'Price history',
    line: 'Lowest price in the last 30 days',
    close: 'Close',
    lowest: 'Lowest',
    ninety: '90 days',
  },
  hi: {
    link: 'पुरानी कीमतें',
    line: 'पिछले 30 दिनों की सबसे कम कीमत',
    close: 'बंद करें',
    lowest: 'सबसे कम',
    ninety: '90 दिन',
  },
} as const;

async function noOverflow(page: Page) {
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(over).toBeLessThanOrEqual(0);
}

for (const size of SIZES)
  for (const locale of ['en', 'hi'] as const)
    for (const scheme of ['light', 'dark'] as const) {
      test.describe(`${size.name} ${locale} ${scheme}`, () => {
        test.use({ viewport: { width: size.width, height: size.height }, colorScheme: scheme });
        const T = TEXT[locale];
        const dir = (p: string) => `/${locale}${p}`;

        test('a product that dropped: link, the lowest line, a panel with a chart, closable three ways', async ({
          page,
        }) => {
          await page.goto(dir('/shop/audit-product-0'));
          const link = page.getByRole('button', { name: T.link });
          await expect(link).toBeVisible();
          await expect(page.getByText(T.line)).toBeVisible();
          await noOverflow(page);

          await link.scrollIntoViewIfNeeded();
          mkdirSync(SHOTS, { recursive: true });
          await page.screenshot({ path: `${SHOTS}/${size.name}-${locale}-${scheme}-page.png` });
          await link.click();
          const dialog = page.getByRole('dialog');
          await expect(dialog).toBeVisible();
          await expect(dialog.getByTestId('price-history-chart')).toBeVisible();
          await expect(
            dialog.getByRole('group', { name: locale === 'hi' ? 'समय' : 'Time range' }),
          ).toBeVisible();
          await noOverflow(page);
          if (locale === 'hi') {
            const text = (await dialog.innerText()).replace(/MechDost|GST/g, '');
            expect(text).not.toMatch(/[A-Za-z]/);
          }
          const violations = (await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations;
          expect(
            violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
          ).toEqual([]);
          mkdirSync(SHOTS, { recursive: true });
          await page.screenshot({ path: `${SHOTS}/${size.name}-${locale}-${scheme}-panel.png` });

          await page.keyboard.press('Escape');
          await expect(dialog).toBeHidden();
          await link.click();
          await dialog.getByRole('button', { name: T.close }).click();
          await expect(dialog).toBeHidden();
          await link.click();
          await page.mouse.click(5, 5); // outside the sheet or dialog
          await expect(dialog).toBeHidden();
          await expect(link).toBeFocused();
        });
      });
    }

test.describe('behaviour (computer, English)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('the readout follows the keyboard and the 90-day choice changes the window', async ({ page }) => {
    await page.goto('/en/shop/audit-product-0');
    await page.getByRole('button', { name: 'Price history' }).click();
    const dialog = page.getByRole('dialog');
    const chart = dialog.getByTestId('price-history-chart');
    await chart.focus();
    const before = await chart.getAttribute('aria-valuetext');
    await page.keyboard.press('ArrowLeft');
    const after = await chart.getAttribute('aria-valuetext');
    expect(after).not.toBe(before);
    await page.keyboard.press('Home');
    const first = Number(await chart.getAttribute('aria-valuenow'));
    expect(first).toBe(0);

    const points30 = Number(await chart.getAttribute('aria-valuemax'));
    await dialog.getByRole('button', { name: '90 days' }).click();
    await expect(dialog.getByRole('button', { name: '90 days' })).toHaveAttribute('aria-pressed', 'true');
    expect(Number(await chart.getAttribute('aria-valuemax'))).toBeGreaterThan(points30);
    await dialog.getByRole('button', { name: 'See price changes' }).click();
    await expect(dialog.getByRole('listitem').first()).toBeVisible();
  });

  test('never changed: the sentence only, no chart, no 90-day choice, no lowest line', async ({ page }) => {
    await page.goto('/en/shop/audit-product-1');
    await expect(page.getByText('Lowest price in the last 30 days')).toHaveCount(0);
    await page.getByRole('button', { name: 'Price history' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByTestId('price-history-sentence')).toHaveText('Same price for the last 30 days');
    await expect(dialog.getByTestId('price-history-chart')).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: '90 days' })).toHaveCount(0);
  });

  test('under 30 days of records: the sentence and "we started recording", no chart', async ({ page }) => {
    await page.goto('/en/shop/audit-product-2');
    await page.getByRole('button', { name: 'Price history' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('We started recording this price then.')).toBeVisible();
    await expect(dialog.getByTestId('price-history-chart')).toHaveCount(0);
  });

  test('a rise: no lowest line; a product with no records: no link', async ({ page }) => {
    await page.goto('/en/shop/audit-product-3');
    await expect(page.getByRole('button', { name: 'Price history' })).toBeVisible();
    await expect(page.getByText('Lowest price in the last 30 days')).toHaveCount(0);
    await page.goto('/en/shop/audit-product-4');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Price history' })).toHaveCount(0);
  });

  test('on a product of several sizes the history follows the chosen size and the page never moves', async ({
    page,
  }) => {
    await page.goto('/en/shop/audit-sizes');
    await expect(page.getByRole('button', { name: 'Price history' })).toBeVisible();
    await expect(page.getByText('Lowest price in the last 30 days')).toBeVisible();
    // The footprint of the link row (the element right after "Price includes GST") is the same 44 px whether it holds
    // the link and the line, the link alone, or nothing but the reserved space. Other differences between sizes
    // (their own price, save and delivery lines) are not the link's doing.
    const row = page.getByText('Price includes GST').locator('xpath=following-sibling::*[1]');
    const rowHeight = () => row.evaluate((el) => el.getBoundingClientRect().height);
    expect(await rowHeight()).toBeCloseTo(44, 1);
    await page.getByRole('radio', { name: /900 ml/ }).check({ force: true });
    await expect(page.getByText('Lowest price in the last 30 days')).toHaveCount(0);
    expect(await rowHeight()).toBeCloseTo(44, 1);
    await page.getByRole('button', { name: 'Price history' }).click();
    await expect(page.getByRole('dialog').getByTestId('price-history-sentence')).toHaveText(
      'Same price for the last 30 days',
    );
    await page.keyboard.press('Escape');
    await page.getByRole('radio', { name: /1 L/ }).check({ force: true });
    await expect(page.getByRole('button', { name: 'Price history' })).toHaveCount(0);
    expect(await rowHeight()).toBeCloseTo(44, 1);
  });

  test('a size whose history price differs from the price on the page shows the link but no lowest line', async ({
    page,
  }) => {
    await page.goto('/en/shop/audit-sizes');
    await page.getByRole('radio', { name: /2 L/ }).check({ force: true });
    await expect(page.getByRole('button', { name: 'Price history' })).toBeVisible();
    await expect(page.getByText('Lowest price in the last 30 days')).toHaveCount(0);
  });

  test('the panel code is not on the page until the link is tapped', async ({ page }) => {
    const chunks: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/_next/static/') && r.url().endsWith('.js')) chunks.push(r.url());
    });
    await page.goto('/en/shop/audit-product-0');
    await page.waitForLoadState('networkidle');
    const before = chunks.length;
    await page.getByRole('button', { name: 'Price history' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(chunks.length).toBeGreaterThan(before);
  });
});
