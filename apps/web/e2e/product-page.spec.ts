/**
 * The product page as a whole (founder 2026-12-15/16): the price history link, the "lowest price in the last 30 days" line,
 * the 1-day delivery line and the wishlist heart on one page, together. Runs on the real-mode build against the audit API
 * (`playwright.product-page.config.ts`). At 390 and 1440 px, English and Hindi, light and dark: all four are there, no
 * sideways scroll, no layout shift while the page settles, axe finds nothing. Plus the cases where the "lowest" line must
 * NOT show: the history's live price differs from the displayed one (two caches, 10 minutes and 60 seconds, a price changed
 * in between), and today's recorded low is under the live price (it fell and rose again within the day).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const SIZES = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'computer', width: 1440, height: 900 },
] as const;
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const SLUGS = {
  shown: 'audit-whole-page',
  liveDiffers: 'audit-whole-live',
  todayLow: 'audit-whole-today-low',
};

const TEXT = {
  en: {
    history: 'Price history',
    lowest: 'Lowest price in the last 30 days',
    oneDay: /Delivery within 24 hours/,
    save: 'Save',
  },
  hi: {
    history: 'पुरानी कीमतें',
    lowest: 'पिछले 30 दिनों की सबसे कम कीमत',
    oneDay: /24 घंटे के अंदर डिलीवरी/,
    save: 'रखें',
  },
} as const;

/** Layout shifts the browser reports (those without a recent tap or key), summed over the page's life. */
async function trackShifts(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __cls: number };
    w.__cls = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[])
        if (!e.hadRecentInput) w.__cls += e.value;
    }).observe({ type: 'layout-shift', buffered: true });
  });
}
const shifts = (page: Page) => page.evaluate(() => (window as unknown as { __cls: number }).__cls);

async function noSidewaysScroll(page: Page) {
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(over).toBeLessThanOrEqual(0);
}

const heart = (page: Page, save: string) => page.locator('button[aria-pressed]').filter({ hasText: save });

for (const size of SIZES)
  for (const locale of ['en', 'hi'] as const)
    for (const scheme of ['light', 'dark'] as const)
      test.describe(`product page ${size.name} ${locale} ${scheme}`, () => {
        test.use({ viewport: { width: size.width, height: size.height }, colorScheme: scheme });
        const T = TEXT[locale];

        test('price history link, lowest line, 1-day line and heart, together, steady and accessible', async ({
          page,
        }) => {
          await trackShifts(page);
          await page.goto(`/${locale}/shop/${SLUGS.shown}`);
          await expect(page.getByRole('button', { name: T.history })).toBeVisible();
          await expect(page.getByText(T.lowest)).toBeVisible();
          await expect(page.getByText(T.oneDay).first()).toBeVisible();
          await expect(heart(page, T.save).first()).toBeVisible({ timeout: 10_000 });
          await page.waitForLoadState('networkidle');
          await page.waitForTimeout(1_200);
          await noSidewaysScroll(page);
          expect(await shifts(page)).toBeLessThan(0.02);
          // Pictures for a human to look at (BUNDLE_SHOTS = a folder outside the repo); nothing is written when it is not set.
          if (process.env.BUNDLE_SHOTS)
            await page.screenshot({
              path: `${process.env.BUNDLE_SHOTS}/product-${size.name}-${locale}-${scheme}.png`,
              fullPage: true,
            });
          if (locale === 'hi')
            for (const line of [T.lowest, T.oneDay])
              expect(await page.getByText(line).first().innerText()).not.toMatch(/[A-Za-z]{3,}/);
          const violations = (await new AxeBuilder({ page }).withTags(WCAG).analyze()).violations;
          expect(
            violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
          ).toEqual([]);
        });

        test('the history panel closes cleanly beside the heart, and the heart leads a signed-out visitor to sign in', async ({
          page,
        }) => {
          await page.goto(`/${locale}/shop/${SLUGS.shown}`);
          const h = heart(page, T.save).first();
          await expect(h).toBeVisible({ timeout: 10_000 });
          const link = page.getByRole('button', { name: T.history });
          await link.click();
          await expect(page.getByRole('dialog')).toBeVisible();
          await noSidewaysScroll(page);
          await page.keyboard.press('Escape');
          await expect(page.getByRole('dialog')).toBeHidden();
          await expect(link).toBeFocused();
          // Signed out, the heart sends the visitor to sign in (the wishlist is an account's): the page itself is steady until then.
          // Hovering the heart may scroll it into view: compare the row's place in the PAGE, not in the viewport.
          const top = () => link.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
          const before = await top();
          await h.hover();
          expect(await top()).toBeCloseTo(before, 0);
          await h.click();
          await expect(page).toHaveURL(/\/login/);
        });
      });

/**
 * The Hindi web font arriving after the first paint (founder's phones on 4G; CI run 2026-12-22, shift 0.13). Until it
 * arrives the device's own Hindi font shows; when its letters were wider or narrower, the privacy card of a first visit
 * wrapped to one line more or less and jumped. Forced here with a held-back font, so it does not depend on how fast the
 * machine is, and at three widths: before the fix Windows failed at 360 and 412 px and Linux at 390 and 412 px.
 */
test.describe('a late Hindi font moves nothing', () => {
  /** The path of the Hindi web font in this build (its name is a hash), read from the page's own style sheets. */
  async function hindiFontFile(page: Page, path: string) {
    const html = await (await page.request.get(path)).text();
    for (const [, href = ''] of html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)) {
      const css = await (await page.request.get(href)).text();
      for (const [face] of css.matchAll(/@font-face\s*\{[^}]*\}/g))
        if (/font-family:\s*["']?Noto Sans Devanagari["']?;/.test(face) && /U\+0?900-97F/i.test(face))
          return /([^/()"']+\.woff2)/.exec(face)?.[1] ?? '';
    }
    return '';
  }

  for (const width of [360, 390, 412])
    test(`product page in Hindi, first visit, ${String(width)} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      let release = (): void => undefined;
      const held = new Promise<void>((done) => {
        release = done;
      });
      let requested = 0;
      const file = await hindiFontFile(page, `/hi/shop/${SLUGS.shown}`);
      expect(file, 'the Hindi font named in the style sheets').not.toBe('');
      await page.route(`**/${file}`, async (route) => {
        requested += 1;
        await held;
        await route.continue();
      });
      await trackShifts(page);
      await page.goto(`/hi/shop/${SLUGS.shown}`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('consent-banner')).toBeVisible();
      await expect(heart(page, TEXT.hi.save).first()).toBeVisible({ timeout: 10_000 });
      await page.waitForTimeout(500);
      expect(requested, 'the page asked for the Hindi font and it is still on its way').toBeGreaterThan(0);

      const card = page.getByTestId('consent-banner').locator('p');
      const textWidth = () =>
        card.evaluate((el) => {
          const probe = document.createElement('span');
          probe.style.cssText = 'position:fixed;visibility:hidden;white-space:nowrap';
          probe.textContent = el.textContent;
          el.append(probe);
          const w = probe.getBoundingClientRect().width;
          probe.remove();
          return w;
        });
      const before = { width: await textWidth(), shift: await shifts(page) };
      release();
      await page.waitForFunction(() =>
        [...document.fonts].some(
          (f) =>
            /^["']?Noto Sans Devanagari["']?$/.test(f.family) &&
            f.unicodeRange.startsWith('U+900') &&
            f.status === 'loaded',
        ),
      );
      await page.waitForTimeout(500);
      const change = (await textWidth()) / before.width - 1;
      expect(
        Math.abs(change),
        `this machine's own Hindi font is ${(change * 100).toFixed(1)} % off the web font: it has no matched fallback in hindi-font.css`,
      ).toBeLessThan(0.03); // matched fonts are within 1.6 %, unmatched ones 5 to 8 % off
      expect((await shifts(page)) - before.shift).toBeLessThan(0.02);
      expect(await shifts(page)).toBeLessThan(0.02);
    });
});

test.describe('the lowest line never shows next to a price that is not current', () => {
  for (const size of SIZES)
    test.describe(size.name, () => {
      test.use({ viewport: { width: size.width, height: size.height } });

      test('the history live price differs from the displayed one: link, 1-day line and heart stay, no lowest line', async ({
        page,
      }) => {
        await page.goto(`/en/shop/${SLUGS.liveDiffers}`);
        await expect(page.getByRole('button', { name: 'Price history' })).toBeVisible();
        await expect(page.getByText(TEXT.en.oneDay).first()).toBeVisible();
        await expect(heart(page, 'Save').first()).toBeVisible({ timeout: 10_000 });
        await expect(page.getByText(TEXT.en.lowest)).toHaveCount(0);
        await noSidewaysScroll(page);
      });

      test("today's recorded low is under the live price: no lowest line", async ({ page }) => {
        await page.goto(`/en/shop/${SLUGS.todayLow}`);
        await expect(page.getByRole('button', { name: 'Price history' })).toBeVisible();
        await expect(page.getByText(TEXT.en.oneDay).first()).toBeVisible();
        await expect(heart(page, 'Save').first()).toBeVisible({ timeout: 10_000 });
        await expect(page.getByText(TEXT.en.lowest)).toHaveCount(0);
      });
    });
});
