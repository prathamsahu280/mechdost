/**
 * The strip at the very top of every page says what staff published in Admin -> Site content (fault found on the live site on
 * 2026-12-25: it always said the built-in text). Whatever they write, up to 80 letters a text: the same height, so the header under
 * it never moves, nothing over the edge and no text over another. Run: see `playwright.checkout.config.ts`.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { CONTENT_MAX_DEFAULT } from '@mechdost/shared/content';
import { CONSENT_NOTICE_VERSION } from '@mechdost/shared/privacy';
import en from '../../../packages/shared/src/i18n/en.json' with { type: 'json' };
import hi from '../../../packages/shared/src/i18n/hi.json' with { type: 'json' };
import { latinOffenders } from '../test/hindi-allowlist';
import { turn } from './helpers/offer-page.ts';
import { CONTENT_URL, type PublishedTexts } from './helpers/offer-server.ts';

/** One text of the longest length the editor takes, one as long as a Hindi sentence gets. */
const LONG = {
  en: 'Big Winter Maintenance Offer: ₹1,000 off on MRF, CEAT, Apollo tyres, Raipur only',
  hi: 'सर्दी का बड़ा ऑफ़र: सभी बैटरी, टायर, ऑयल और पार्ट्स पर पहले ऑर्डर में बड़ी छूट',
} as const;
const PAGES = [
  ['en', '/', en.announcement],
  ['hi', '/hi', hi.announcement],
] as const;

const strip = (page: Page) => page.locator('aside[data-site-chrome]');

/** What Publish in Admin -> Site content does: the API then asks the website to renew what it kept. */
async function publish(request: APIRequestContext, texts: PublishedTexts) {
  expect((await request.put(CONTENT_URL, { data: texts })).status()).toBe(204);
  const told = await request.post('/api/revalidate', {
    headers: { 'x-revalidate-secret': process.env.REVALIDATE_SECRET ?? '' },
    data: { tags: ['content'] },
  });
  expect(told.status()).toBe(200);
}

/** The page once the website renewed it (the first visit after a change may still get the old copy). */
async function shows(page: Page, path: string, text: string) {
  await expect(async () => {
    // As a first visit: the language of the visit before would answer `/` in Hindi.
    await page.context().clearCookies();
    await page.goto(path);
    await expect(strip(page)).toContainText(text, { timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
}

const measure = (page: Page) =>
  strip(page).evaluate((el) => {
    const line = el.querySelector('p');
    const parts = [...(line?.children ?? [])].filter((n) => n.getBoundingClientRect().width > 0);
    const [first] = el.querySelectorAll('svg + span');
    const box = el.getBoundingClientRect();
    return {
      height: box.height,
      header: document.querySelector('header[data-site-chrome]')?.getBoundingClientRect().top,
      // The first text is read to its end at every width; only the second one may end in "…".
      cut: first
        ? first.scrollWidth > first.clientWidth + 1 || first.scrollHeight > first.clientHeight + 2
        : null,
      out: parts.some((n) => {
        const r = n.getBoundingClientRect();
        return r.left < box.left - 0.5 || r.right > box.right + 0.5 || r.bottom > box.bottom + 0.5;
      }),
      meet: parts.some((n, i) => {
        const a = n.getBoundingClientRect();
        return parts.slice(i + 1).some((other) => {
          const b = other.getBoundingClientRect();
          return (
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
          );
        });
      }),
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

test('says what staff published, at one height, whatever its length', async ({ page, request }, {
  project,
}) => {
  test.setTimeout(180_000);
  const widths = project.use.isMobile ? [320, 390] : [760, 1024, 1280, 1440];
  await page.addInitScript((version) => {
    window.localStorage.setItem(
      'mechdost-consent',
      JSON.stringify({ analytics: false, version, at: '2026-11-01T00:00:00.000Z' }),
    );
  }, CONSENT_NOTICE_VERSION);
  // React says on the console when the browser draws something else than the server did.
  const mismatches: string[] = [];
  const listen = (text: string) => {
    if (/hydrat|#418|#423|#425/i.test(text)) mismatches.push(text);
  };
  page.on('console', (m) => {
    listen(m.text());
  });
  page.on('pageerror', (e) => {
    listen(e.message);
  });
  expect(LONG.en).toHaveLength(CONTENT_MAX_DEFAULT);

  // The published words have the strip while no offer runs; the website may still hold one from an earlier run.
  await turn(request, { on: false });
  await publish(request, {});
  const usual = new Map<string, number>();
  for (const [locale, path, words] of PAGES) {
    await shows(page, path, words.orders);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 640 });
      const m = await measure(page);
      expect(m, `built-in text ${locale} ${String(width)}`).toMatchObject({
        cut: false,
        out: false,
        meet: false,
        wide: 0,
        header: m.height,
      });
      usual.set(`${locale} ${String(width)}`, m.height);
    }
  }

  const both = (text: string) => ({ 'announcement.orders': text, 'announcement.workshops': text });
  await publish(request, { en: both(LONG.en), hi: both(LONG.hi) });
  for (const [locale, path, words] of PAGES) {
    await shows(page, path, LONG[locale]);
    await expect(strip(page)).not.toContainText(words.orders);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 640 });
      const height = usual.get(`${locale} ${String(width)}`);
      const right = { cut: false, out: false, meet: false, wide: 0, height, header: height };
      expect(await measure(page), `80 letters ${locale} ${String(width)}`).toEqual(right);
      // Linux draws the same letters a little wider than Windows: 4 % more must still fit.
      const wider = await page.addStyleTag({
        content: 'aside[data-site-chrome] p { letter-spacing: 0.02em !important }',
      });
      expect(await measure(page), `80 wider letters ${locale} ${String(width)}`).toEqual(right);
      await wider.evaluate((n) => {
        (n as Element).remove();
      });
      if (process.env.OFFER_SHOTS)
        await strip(page).screenshot({
          path: `${process.env.OFFER_SHOTS}/strip-long-${String(width)}-${locale}.png`,
        });
    }
    // All of it for a screen reader, also what the eye does not get.
    const heard = await strip(page).ariaSnapshot();
    expect(heard).toContain(LONG[locale]);
    expect((await new AxeBuilder({ page }).include('aside[data-site-chrome]').analyze()).violations).toEqual(
      [],
    );
  }
  expect(latinOffenders(await strip(page).innerText())).toEqual([]);

  // Hindi is published on its own: without a Hindi text the Hindi page keeps its own words, never the English ones.
  await publish(request, { en: { 'announcement.orders': 'Free fitting this week' } });
  await shows(page, '/', 'Free fitting this week');
  await expect(strip(page)).toContainText(
    en.announcement.workshops.replace('{region}', en.regions.chhattisgarh),
  );
  await shows(page, '/hi', hi.announcement.orders);

  await publish(request, {});
  await shows(page, '/', en.announcement.orders);
  expect(mismatches).toEqual([]);
});
