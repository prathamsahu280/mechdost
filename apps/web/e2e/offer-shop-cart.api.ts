/**
 * The first order offer on the shop pages and in the cart (founder 2026-12-25: "make the offer properly branded on the shop or the cart
 * page too"; spec 03, research/offer-merchandising.md): the coupon's own numbers, never above a product list, a card and a total that
 * always agree, nothing that moves, gone for whoever cannot use it. Run: see `playwright.checkout.config.ts`. `OFFER_SHOTS=<folder>`
 * stores pictures.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { CheckoutQuoteDto } from '@mechdost/shared/checkout-api';
import en from '../../../packages/shared/src/i18n/en.json' with { type: 'json' };
import hi from '../../../packages/shared/src/i18n/hi.json' with { type: 'json' };
import { latinOffenders } from '../test/hindi-allowlist';
import { answered, lastMinute, turn } from './helpers/offer-page.ts';
import { LONG_NAME } from './helpers/offer-server.ts';
import { AUDIT_API_ORIGIN } from './state-audit/api-mode/session.ts';

// One coupon on one server, switched by these tests: one after the other.
test.describe.configure({ mode: 'serial' });

const SHOTS = process.env.OFFER_SHOTS;
const band = (page: Page) => page.locator('#shop-offer');
const card = (page: Page) => page.locator('[data-cart-offer]');
const totalLine = (page: Page) => page.locator('[data-cart-offer-line]');
const total = (page: Page) => page.locator('aside[aria-labelledby="summary"] dl dd').last();
const runs = { on: true, endsAt: lastMinute(6).toISOString() };
/** Linux draws the same letters a little wider than Windows. */
const wider = (page: Page) =>
  page.addStyleTag({ content: '.first-offer, .first-offer * { letter-spacing: 0.02em !important }' });
const isPhone = () => test.info().project.use.isMobile === true;

const SKU = 'EXIDE-1';
const PRICE = 90_050;
const quote = (qty: number) =>
  CheckoutQuoteDto.parse({
    cityCode: 'RPR',
    deliveryStateCode: '22',
    pincode: '492001',
    lines: [
      {
        sku: SKU,
        qty,
        name: 'Exide XLTZ4A',
        unitPaise: PRICE,
        mrpPaise: null,
        totalPaise: PRICE * qty,
        group: 0,
        issue: null,
        available: null,
      },
    ],
    groups: [
      {
        seller: 'MechDost',
        subtotalPaise: PRICE * qty,
        shippingPaise: 0,
        freeDeliveryMinPaise: null,
        taxPaise: 0,
        totalPaise: PRICE * qty,
        leadDays: 1,
      },
    ],
    subtotalPaise: PRICE * qty,
    shippingPaise: 0,
    codFeePaise: 0,
    taxPaise: 0,
    totalPaise: PRICE * qty,
    onlineTotalPaise: PRICE * qty,
    ok: true,
    cod: { allowed: true, reason: null, capPaise: 5_000_000 },
  });
async function cart(page: Page, qty = 1) {
  await page.addInitScript(
    (l) => {
      window.localStorage.setItem('mechdost-cart', JSON.stringify([l]));
    },
    { sku: SKU, slug: 'exide-battery', qty },
  );
  await page.route(`${AUDIT_API_ORIGIN}/v1/checkout/quote`, async (route) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const { lines } = route.request().postDataJSON() as { lines: { qty: number }[] };
    return route.fulfill({ json: quote(lines[0]?.qty ?? 1), headers: cors });
  });
}

test.afterAll(async ({ request }) => {
  await turn(request, { on: false });
});

test.describe('the shop pages', () => {
  const searchTop = (page: Page) =>
    page.locator('form:has(#shop-q)').evaluate((n) => n.getBoundingClientRect().top + window.scrollY);

  for (const [locale, path, words, offers] of [
    ['en', '/shop', ['₹150 off your first order', '₹2,500+ of products'], '/offers'],
    ['hi', '/hi/shop', ['पहले ऑर्डर पर ₹150 की छूट', '₹2,500+ के सामान पर'], '/hi/offers'],
  ] as const)
    test(`${path}: the band stands with the title, before the search and the products, and leads to the conditions`, async ({
      page,
      request,
    }) => {
      await answered(page);
      for (const width of isPhone() ? [320, 390] : [1280, 1440]) {
        await page.setViewportSize({ width, height: width < 760 ? 844 : 575 });
        await turn(request, { ...runs, spots: { shop: false, cart: true } });
        await page.goto(path);
        await expect(page.locator('#shop-q')).toBeVisible();
        await expect(band(page)).toHaveCount(0);
        const without = await searchTop(page);
        await turn(request, runs);
        await page.goto(path);
        for (const text of words) await expect(band(page)).toContainText(text);
        // Beside the title it pushes nothing down; on a phone it takes one slim row (16 px of room for other letters).
        const push = (await searchTop(page)) - without;
        expect(push, `${path} ${String(width)}`).toBeLessThanOrEqual(width < 760 ? 88 : 1);
        await wider(page);
        const box = await band(page).evaluate((n) => ({
          cut: [...n.querySelectorAll('span')].some(
            (x) => x.scrollWidth > x.clientWidth + 1 && x.clientWidth > 1,
          ),
          wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          height: n.getBoundingClientRect().height,
        }));
        expect(box, `${path} ${String(width)}`).toMatchObject({ cut: false, wide: 0 });
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
      expect((await new AxeBuilder({ page }).include('#shop-offer').analyze()).violations).toEqual([]);
      if (locale === 'hi') expect(latinOffenders(await band(page).innerText())).toEqual([]);
      await expect(band(page)).toHaveAttribute('href', offers);
      await expect(band(page)).toHaveAccessibleName(
        new RegExp(locale === 'hi' ? hi.offerSpots.terms : en.offerSpots.terms),
      );
      await band(page).click();
      await expect(page).toHaveURL(new RegExp(`${offers}$`));
    });

  test('a category has it too; the longest name and the largest sums fit; the product page says it in one line', async ({
    page,
    request,
  }) => {
    await answered(page);
    await turn(request, runs);
    await page.goto('/shop?category=tyres');
    await expect(band(page)).toBeVisible();
    await page.goto('/shop/audit-product-0');
    const said = page.locator('[data-offer-line]');
    await expect(said).toContainText('₹150 off your first order, on products worth ₹2,500 or more.');
    await expect(said.getByRole('link')).toHaveCount(0);
    await turn(request, { ...runs, longNames: true, bigNumbers: true });
    for (const [path, name] of [
      ['/shop', LONG_NAME.en],
      ['/hi/shop', LONG_NAME.hi],
    ] as const)
      for (const width of isPhone() ? [320, 390] : [1024, 1280]) {
        await page.setViewportSize({ width, height: 700 });
        await page.goto(path);
        await expect(band(page)).toContainText(name);
        await wider(page);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBe(0);
      }
  });

  test('who cannot use it does not see it, nor anybody after the end', async ({ page, request, baseURL }) => {
    await answered(page);
    await turn(request, runs);
    for (const [name, value] of [
      ['md-ordered', '1'],
      ['md-partner', 'shop'],
    ] as const) {
      await page.context().clearCookies();
      await page.context().addCookies([
        { name: 'md-signed-in', value: '1', url: baseURL ?? '' },
        { name, value, url: baseURL ?? '' },
      ]);
      for (const path of ['/shop', '/shop/audit-product-0']) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(band(page).or(page.locator('[data-offer-line]'))).toBeHidden();
      }
    }
    await page.context().clearCookies();
    await page.clock.setFixedTime(new Date(Date.parse(runs.endsAt) + 1));
    for (const path of ['/shop', '/shop/audit-product-0']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(band(page).or(page.locator('[data-offer-line]'))).toBeHidden();
    }
  });
});

test.describe('the cart', () => {
  const more = (page: Page) => page.locator('main ul li button:has(svg.lucide-plus)').first();
  const place = (page: Page) =>
    page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)?.getBoundingClientRect();
      return {
        card: box('[data-cart-offer]')?.height,
        summary: box('aside[aria-labelledby="summary"]')?.top,
      };
    });

  for (const [locale, path, below, progress, reached] of [
    [
      'en',
      '/cart',
      'Add ₹1,599.50 more to get ₹150 off',
      '₹900.50 of ₹2,500 in products',
      ['₹150 off your first order', 'It comes off by itself at checkout.'],
    ],
    [
      'hi',
      '/hi/cart',
      '₹1,599.50 का सामान और जोड़ें, ₹150 की छूट पाएँ',
      '₹2,500 में से ₹900.50 का सामान',
      ['पहले ऑर्डर पर ₹150 की छूट', 'छूट चेकआउट पर अपने आप लग जाएगी।'],
    ],
  ] as const)
    test(`${path}: what is missing, then the offer in the card and in the total alike; nothing moves`, async ({
      page,
      request,
    }) => {
      await turn(request, runs);
      await cart(page);
      for (const [theme, width] of (isPhone()
        ? [
            ['light', 390],
            ['dark', 320],
          ]
        : [
            ['light', 1280],
            ['dark', 1440],
          ]) as ['light' | 'dark', number][]) {
        await page.setViewportSize({ width, height: width < 760 ? 844 : 575 });
        await answered(page, theme);
        await page.goto(path);
        await expect(card(page)).toContainText(below);
        await expect(card(page)).toContainText(progress);
        await expect(totalLine(page)).toHaveCount(0);
        await expect(total(page)).toHaveText('₹900.50');
        const shot = async (state: string) => {
          expect(
            (await new AxeBuilder({ page }).include('.sticky-aside').analyze()).violations.map((v) => v.id),
          ).toEqual([]);
          if (locale === 'hi') expect(latinOffenders(await card(page).innerText())).toEqual([]);
          if (SHOTS)
            await page.screenshot({ path: `${SHOTS}/cart-${state}-${String(width)}-${theme}-${locale}.png` });
        };
        await shot('below');
        await wider(page);
        const before = await place(page);
        await more(page).click();
        await expect(card(page)).toContainText('₹699');
        expect(await place(page)).toEqual(before);
        await more(page).click();
        for (const text of reached) await expect(card(page)).toContainText(text);
        // The card and the numbers agree: a line with the offer's name, and a total that has it taken off.
        await expect(totalLine(page)).toHaveText(/−₹150$/);
        await expect(totalLine(page)).toContainText(locale === 'hi' ? 'लॉन्च ऑफ़र' : 'Launch offer');
        await expect(total(page).locator('span:visible')).toHaveText('₹2,551.50');
        expect(await place(page)).toEqual(before);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBe(0);
        await shot('reached');
      }
    });

  test('an account that ordered before gets the plain total, a switched off card says nothing', async ({
    page,
    request,
    baseURL,
  }) => {
    await turn(request, runs);
    await answered(page);
    await cart(page, 3);
    await page.context().addCookies([
      { name: 'md-signed-in', value: '1', url: baseURL ?? '' },
      { name: 'md-ordered', value: '1', url: baseURL ?? '' },
    ]);
    await page.goto('/cart');
    await expect(total(page).locator('span:visible')).toHaveText('₹2,701.50');
    await expect(card(page)).toBeHidden();
    await expect(totalLine(page)).toBeHidden();
    await page.context().clearCookies();
    await turn(request, { ...runs, spots: { shop: true, cart: false } });
    await page.goto('/cart');
    await expect(total(page)).toHaveText('₹2,701.50');
    await expect(card(page)).toHaveCount(0);
  });

  test('it ends while the cart is open: card, line and total go together and nothing jumps', async ({
    page,
    request,
  }) => {
    await turn(request, runs);
    await answered(page);
    await cart(page, 3);
    await page.clock.install({ time: new Date(Date.parse(runs.endsAt) - 60_000) });
    await page.goto('/cart');
    await expect(total(page).locator('span:visible')).toHaveText('₹2,551.50');
    await page.waitForLoadState('networkidle');
    const before = await place(page);
    await page.clock.fastForward(61_000);
    await expect(total(page).locator('span:visible')).toHaveText('₹2,701.50');
    await expect(card(page)).toBeHidden();
    await expect(totalLine(page)).toBeHidden();
    expect(await place(page)).toEqual(before);
  });

  test('an empty cart says it in one line and keeps its one action', async ({ page, request }) => {
    await turn(request, runs);
    await answered(page);
    for (const [path, text, action] of [
      ['/cart', '₹150 off your first order, on products worth ₹2,500 or more.', en.cart.emptyAction],
      ['/hi/cart', 'पहले ऑर्डर पर ₹150 की छूट, ₹2,500 या उससे ज़्यादा के सामान पर।', hi.cart.emptyAction],
    ] as const) {
      await page.goto(path);
      await expect(card(page)).toContainText(text);
      await expect(page.locator('main').getByRole('link', { name: action })).toBeVisible();
      await expect(card(page).getByRole('link')).toHaveCount(0);
    }
  });
});
