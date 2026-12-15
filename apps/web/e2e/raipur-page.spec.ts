import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { latinOffenders } from '../test/hindi-allowlist';

/**
 * The Raipur mechanic pilot page (founder 2026-12-14, spec 19): `/raipur` in English, `/hi/raipur` in Hindi, both
 * themes. No sideways scroll, every button inside the screen and at least 44 px high, nothing clipped, no console
 * errors, axe clean, the language switch lands on the other language's URL and keeps the scroll position, and no
 * header, footer or tab bar link points at the page.
 */
const THEMES = ['light', 'dark'] as const;
const LOCALES = [
  { prefix: '', path: '/raipur', other: '/hi/raipur', switchName: 'हिंदी', h1: /Order parts on WhatsApp/ },
  {
    prefix: '/hi',
    path: '/hi/raipur',
    other: '/raipur',
    switchName: 'English',
    h1: /पार्ट्स का ऑर्डर WhatsApp पर/,
  },
] as const;

async function open(page: Page, path: string, theme: (typeof THEMES)[number]) {
  await page.addInitScript((t) => {
    window.localStorage.setItem('mechdost-theme', t);
  }, theme);
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(path);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  return errors;
}

for (const theme of THEMES)
  for (const l of LOCALES)
    test.describe(`${l.path} ${theme}`, () => {
      test('fits the screen, buttons are 44 px, no console errors, axe clean', async ({ page }) => {
        const errors = await open(page, l.path, theme);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(l.h1);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        const m = await page.evaluate(() => {
          const links = [...document.querySelectorAll<HTMLElement>('main a[href]')].map((a) => {
            const r = a.getBoundingClientRect();
            return { href: a.getAttribute('href') ?? '', h: r.height, left: r.left, right: r.right };
          });
          return {
            overflow: document.documentElement.scrollWidth - window.innerWidth,
            width: window.innerWidth,
            links,
          };
        });
        expect(m.overflow, 'sideways scroll').toBeLessThanOrEqual(0);
        const ctas = m.links.filter((a) => /wa\.me|^tel:|ustaad/.test(a.href));
        expect(ctas.length, 'WhatsApp x2, call, Ustaad Adda').toBeGreaterThanOrEqual(4);
        for (const a of ctas) {
          expect(a.h, a.href).toBeGreaterThanOrEqual(44);
          expect(a.left, a.href).toBeGreaterThanOrEqual(0);
          expect(a.right, a.href).toBeLessThanOrEqual(m.width);
        }
        // The Ustaad link keeps the page language.
        expect(ctas.some((a) => a.href === `${l.prefix}/ustaad`)).toBe(true);
        const axe = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        expect(axe.violations).toEqual([]);
        expect(errors).toEqual([]);
      });

      test('the language switch opens the other language and keeps the scroll position', async ({ page }) => {
        await open(page, l.path, theme);
        // The second switch, at the foot of the page, is the one a reader who scrolled can reach.
        await page.evaluate(() => {
          window.scrollTo(0, document.body.scrollHeight);
        });
        await page
          .getByRole('group', { name: /Language|भाषा/ })
          .getByRole('link', { name: l.switchName })
          .click();
        await page.waitForURL((u) => u.pathname === l.other);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBeGreaterThan(500);
        await expect(page.locator('html')).toHaveAttribute('lang', l.prefix === '' ? 'hi' : 'en');
      });
    });

test('the page is not linked from the header, footer or tab bar', async ({ page }) => {
  for (const path of ['/', '/hi', '/shop']) {
    await page.goto(path);
    const hits = await page
      .locator('header a[href*="raipur"], footer a[href*="raipur"], nav a[href*="raipur"]')
      .count();
    expect(hits, path).toBe(0);
  }
});

test('the page is in no sitemap and is indexable', async ({ page, request }) => {
  const xml = await (await request.get('/sitemap.xml')).text();
  expect(xml).not.toContain('/raipur');
  await page.goto('/raipur');
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/raipur$/);
  await expect(page.locator('link[rel="alternate"][hreflang="hi"]')).toHaveAttribute('href', /\/hi\/raipur$/);
});

test('the Hindi page has no English words outside the allowlist (hindi-coverage rule)', async ({ page }) => {
  await open(page, '/hi/raipur', 'light');
  const text = await page.evaluate(() => {
    const own = document.querySelector('main');
    const skip = '[lang="en"], [data-user-content]';
    const parts: string[] = [];
    const walker = document.createTreeWalker(own ?? document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode())
      if (!n.parentElement?.closest(skip)) parts.push(n.textContent ?? '');
    own?.querySelectorAll('[aria-label]').forEach((e) => parts.push(e.getAttribute('aria-label') ?? ''));
    return parts.join('\n') + '\n' + document.title;
  });
  expect(latinOffenders(text)).toEqual([]);
});
