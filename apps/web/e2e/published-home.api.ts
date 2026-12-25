/**
 * What staff set for the top picture of the home page (Admin -> Site content) and for the first view of the workshop map (Admin ->
 * Home layout) reaches the pages of the real build (fault found on 2026-12-25: both read the demo's browser store). Published texts
 * of the longest length, in both languages: nothing over an edge or over another, one `h1`, no jump, no hydration error. Run: see
 * `playwright.checkout.config.ts`.
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { contentMax } from '@mechdost/shared/content';
import { CONSENT_NOTICE_VERSION } from '@mechdost/shared/privacy';
import en from '../../../packages/shared/src/i18n/en.json' with { type: 'json' };
import hi from '../../../packages/shared/src/i18n/hi.json' with { type: 'json' };
import { latinOffenders } from '../test/hindi-allowlist';
import { CONTENT_URL, LAYOUT_URL, PROMISES_URL, type PublishedTexts } from './helpers/offer-server.ts';

// One after the other: both switch the one mock server, and each puts it back when it ends.
test.describe.configure({ mode: 'serial' });

const HERO = 'section[aria-labelledby="hero-title"]';
const COLUMN = `${HERO} > div > div`;
const KEYS = ['hero.eyebrow', 'hero.titleLine1', 'hero.titleLine2', 'hero.lead'] as const;
const PAGES = [
  ['en', '/', en.home.hero],
  ['hi', '/hi', hi.home.hero],
] as const;
const WORDS = {
  en: 'Genuine batteries, tyres and engine oils for every car and motorcycle in Raipur ',
  hi: 'रायपुर की हर कार और मोटरसाइकिल के लिए असली बैटरी, टायर और इंजन ऑयल आपके पास ',
} as const;

/** Real words, cut to exactly the longest length the editor takes. */
const longest = (locale: 'en' | 'hi') =>
  Object.fromEntries(
    KEYS.map((key) => {
      const max = contentMax(key);
      const words = WORDS[locale]
        .repeat(8)
        .slice(0, max - 1)
        .trimEnd();
      return [key, words.padEnd(max, locale === 'hi' ? '।' : '!')];
    }),
  ) as Record<(typeof KEYS)[number], string>;
/** About as long as the built-in texts: what staff most likely write. */
const USUAL = {
  en: {
    'hero.eyebrow': 'For every road. Every ride.',
    'hero.titleLine1': 'Automotive supplies.',
    'hero.titleLine2': 'Local garage help.',
    'hero.lead':
      'Buy oils, batteries, tyres and more. Ask a workshop near you for help in Raipur and agree on the work and the cost before repairs.',
  },
  hi: {
    'hero.eyebrow': 'हर सफ़र के लिए। हर सवारी के लिए।',
    'hero.titleLine1': 'गाड़ी का सामान।',
    'hero.titleLine2': 'पास की देखभाल।',
    'hero.lead':
      'ऑयल, बैटरी, टायर और बहुत कुछ ख़रीदें। रायपुर में पास की वर्कशॉप से मदद माँगें और मरम्मत से पहले काम और ख़र्च तय करें।',
  },
};

async function publish(request: APIRequestContext, texts: PublishedTexts) {
  expect((await request.put(CONTENT_URL, { data: texts })).status()).toBe(204);
  await renew(request, 'content');
}
async function renew(request: APIRequestContext, tag: string) {
  const told = await request.post('/api/revalidate', {
    headers: { 'x-revalidate-secret': process.env.REVALIDATE_SECRET ?? '' },
    data: { tags: [tag] },
  });
  expect(told.status()).toBe(200);
}

/** The page once the website renewed it (the first visit after a change may still get the old copy). */
async function shows(page: Page, path: string, text: string) {
  await expect(async () => {
    await page.context().clearCookies();
    await page.goto(path);
    await expect(page.locator(COLUMN).first()).toContainText(text, { timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
}

/** A first visit at this width, so the largest paint and the layout shift are those of the width. */
async function open(page: Page, path: string, width: number) {
  await page.setViewportSize({ width, height: width < 760 ? 844 : 900 });
  await page.context().clearCookies();
  await page.goto(path);
  await page.waitForLoadState('load');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  return page.evaluate(() => {
    const w = window as unknown as { mdLcp?: string; mdCls?: number };
    return { lcp: w.mdLcp ?? '', cls: w.mdCls ?? 0 };
  });
}

/** Everything of the text column inside the panel and inside the window, and nothing over the picture. */
const fit = (page: Page) =>
  page.locator(HERO).evaluate((hero) => {
    const column = hero.querySelector(':scope > div > div');
    const figure = hero.querySelector('figure');
    if (!column || !figure) return null;
    const box = column.getBoundingClientRect();
    const panel = hero.firstElementChild?.getBoundingClientRect();
    const pic = figure.getBoundingClientRect();
    const texts = [...column.querySelectorAll<HTMLElement>(':scope > p, :scope > h1')];
    return {
      texts: texts.length,
      over: texts
        .filter((n) => {
          const r = n.getBoundingClientRect();
          return n.scrollWidth > n.clientWidth + 1 || r.left < box.left - 0.5 || r.right > box.right + 0.5;
        })
        .map((n) => n.tagName),
      column: panel ? box.left < panel.left - 0.5 || box.right > panel.right + 0.5 : true,
      meet:
        Math.min(box.right, pic.right) - Math.max(box.left, pic.left) > 1 &&
        Math.min(box.bottom, pic.bottom) - Math.max(box.top, pic.top) > 1,
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      headings: document.querySelectorAll('h1').length,
    };
  });
const FITS = { texts: 3, over: [], column: false, meet: false, wide: 0, headings: 1 };

async function visitor(page: Page, mismatches: string[]) {
  await page.addInitScript((version) => {
    window.localStorage.setItem(
      'mechdost-consent',
      JSON.stringify({ analytics: false, version, at: '2026-11-01T00:00:00.000Z' }),
    );
    const w = window as unknown as { mdLcp: string; mdCls: number };
    w.mdCls = 0;
    new PerformanceObserver((list) => {
      const last = list.getEntries().at(-1) as PerformanceEntry & { element?: Element };
      const el = (last as typeof last | undefined)?.element;
      if (el) w.mdLcp = `${el.tagName}#${el.id}.${el.classList[0] ?? ''}`;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
        if (!e.hadRecentInput) w.mdCls += e.value;
    }).observe({ type: 'layout-shift', buffered: true });
  }, CONSENT_NOTICE_VERSION);
  // React says on the console when the browser draws something else than the server did.
  const listen = (text: string) => {
    if (/hydrat|#418|#423|#425/i.test(text)) mismatches.push(text);
  };
  page.on('console', (m) => {
    listen(m.text());
  });
  page.on('pageerror', (e) => {
    listen(e.message);
  });
}

test.afterEach(async ({ request }) => {
  await publish(request, {});
  expect((await request.put(LAYOUT_URL, { data: {} })).status()).toBe(204);
  await renew(request, 'site-layout');
  expect((await request.put(PROMISES_URL, { data: {} })).status()).toBe(204);
  await renew(request, 'catalogue');
});

test('the top picture says what staff published, whatever its length', async ({ page, request }, {
  project,
}) => {
  test.setTimeout(300_000);
  const widths = project.use.isMobile ? [320, 390] : [760, 1024, 1280, 1440];
  const mismatches: string[] = [];
  await visitor(page, mismatches);

  await publish(request, {});
  const builtIn = new Map<string, string>();
  for (const [locale, path, words] of PAGES) {
    await shows(page, path, words.titleLine1);
    for (const width of widths) {
      const seen = await open(page, path, width);
      expect(seen.lcp, `largest paint ${locale} ${String(width)}`).not.toBe('');
      expect(seen.cls, `built-in shift ${locale} ${String(width)}`).toBeLessThan(0.05);
      builtIn.set(`${locale} ${String(width)}`, seen.lcp);
    }
  }

  for (const [name, texts] of [
    ['usual', USUAL],
    ['longest', { en: longest('en'), hi: longest('hi') }],
  ] as const) {
    await publish(request, texts);
    for (const [locale, path, words] of PAGES) {
      const own = texts[locale];
      expect(own['hero.lead'].length).toBeLessThanOrEqual(contentMax('hero.lead'));
      await shows(page, path, own['hero.titleLine1']);
      await expect(page.locator(COLUMN).first()).not.toContainText(words.titleLine1);
      // In the HTML the server sent, not put there by a script.
      expect(await (await request.get(path, { headers: { cookie: '' } })).text()).toContain(
        own['hero.eyebrow'],
      );
      for (const width of widths) {
        const where = `${name} ${locale} ${String(width)}`;
        const seen = await open(page, path, width);
        expect(seen.cls, `${where} shift`).toBeLessThan(0.05);
        const before = builtIn.get(`${locale} ${String(width)}`);
        // With the longest texts the heading itself can outgrow the picture (seen at 1024 px): a text paints sooner, so it is only noted.
        if (name === 'usual') expect(seen.lcp, `${where} largest paint`).toBe(before);
        else
          test.info().annotations.push({
            type: 'largest paint',
            description: `${where}: ${before ?? ''} -> ${seen.lcp}`,
          });
        expect(await fit(page), where).toEqual(FITS);
        // Linux draws the same letters a little wider than Windows: 5 % more must still fit. Added to each text's own
        // spacing (about 5 % of a letter is 0.025em), so no text gets narrower by it.
        await page
          .locator(COLUMN)
          .first()
          .evaluate((column) => {
            for (const n of column.querySelectorAll<HTMLElement>(':scope > p, :scope > h1')) {
              const own = getComputedStyle(n);
              const spacing = (parseFloat(own.letterSpacing) || 0) + 0.025 * parseFloat(own.fontSize);
              n.style.setProperty('letter-spacing', `${String(spacing)}px`, 'important');
            }
          });
        expect(await fit(page), `${where} wider letters`).toEqual(FITS);
      }
    }
  }
  expect(latinOffenders(await page.locator(`${COLUMN} > h1`).first().innerText())).toEqual([]);

  // Hindi is published on its own: without a Hindi text the Hindi page keeps its own words, never the English ones.
  await publish(request, { en: USUAL.en });
  await shows(page, '/', USUAL.en['hero.titleLine1']);
  await shows(page, '/hi', hi.home.hero.titleLine1);
  await expect(page.locator(COLUMN).first()).not.toContainText(USUAL.en['hero.titleLine1']);
  expect(mismatches).toEqual([]);
});

test('the workshop map opens in the published view, unless the visitor chose', async ({ page, request }) => {
  test.setTimeout(180_000);
  const mismatches: string[] = [];
  await visitor(page, mismatches);
  const button = page.locator('.md-map-mode');
  const profile = () => page.goto('/workshops/home-garage-1');
  // The map stands beside the results, so: a PIN code first. The field is drawn by the browser (the finder reads the address
  // bar), and takes area names too, so it is named by its id. The finder's request goes to the same mock server.
  const finder = async () => {
    await page.goto('/workshops');
    await page.locator('#finder-pin').fill('492001');
    await expect(page.locator('#workshop-home-garage-1')).toBeVisible();
  };

  for (const [mapDefault, pressed] of [
    ['map', 'false'],
    ['satellite', 'true'],
  ] as const) {
    expect((await request.put(LAYOUT_URL, { data: { mapDefault } })).status()).toBe(204);
    await renew(request, 'site-layout');
    for (const visit of [profile, finder]) {
      await expect(async () => {
        await visit();
        await expect(button).toHaveAttribute('aria-pressed', pressed, { timeout: 10_000 });
      }).toPass({ timeout: 60_000 });
    }
  }

  // Published "map"; the visitor presses the satellite button once: their choice stays.
  expect((await request.put(LAYOUT_URL, { data: { mapDefault: 'map' } })).status()).toBe(204);
  await renew(request, 'site-layout');
  await expect(async () => {
    await page.evaluate(() => {
      window.localStorage.removeItem('mechdost-map-mode');
    });
    await profile();
    await expect(button).toHaveAttribute('aria-pressed', 'false', { timeout: 10_000 });
  }).toPass({ timeout: 60_000 });
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  for (const visit of [profile, finder]) {
    await visit();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  }
  expect(mismatches).toEqual([]);
});

/** A sentence of the locale file with the saved number in place of the one written in it. */
const sentence = (text: string, value: number) => text.replace(/<min>\d+<\/min>/, String(value));

test('the pages quote the numbers saved in Admin -> Settings', async ({ page, request }) => {
  test.setTimeout(180_000);
  const mismatches: string[] = [];
  await visitor(page, mismatches);
  const says = async (path: string, texts: string[]) => {
    await expect(async () => {
      await page.context().clearCookies();
      await page.goto(path);
      for (const text of texts) await expect(page.locator('main')).toContainText(text, { timeout: 1_000 });
    }).toPass({ timeout: 30_000 });
  };

  expect((await request.put(PROMISES_URL, { data: { acceptMinutes: 25, bulkMinUnits: 40 } })).status()).toBe(
    204,
  );
  await renew(request, 'catalogue');
  for (const [path, words] of [
    ['/', en],
    ['/hi', hi],
  ] as const)
    await says(path, [sentence(words.home.route.step3Body, 25), sentence(words.home.route.bulk, 40)]);
  await says('/partners', [sentence(en.pages.partners.sellerPoint2, 25)]);
  await says('/shop/audit-product-0', [sentence(en.catalogue.bulkHint, 40)]);

  // An API that does not say them: the numbers written in the texts.
  expect((await request.put(PROMISES_URL, { data: {} })).status()).toBe(204);
  await renew(request, 'catalogue');
  await says('/', [sentence(en.home.route.step3Body, 15), sentence(en.home.route.bulk, 10)]);
  expect(mismatches).toEqual([]);
});
