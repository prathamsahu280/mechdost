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
import { PASSWORD, profile, realSignInWorld, signedIn, type Person } from './helpers/real-sign-in.ts';
import { AUDIT_API_ORIGIN } from './state-audit/api-mode/session.ts';

// One coupon on one server, switched by these tests: one after the other.
test.describe.configure({ mode: 'serial' });

const SHOTS = process.env.OFFER_SHOTS;
const band = (page: Page) => page.locator('#shop-offer');
const card = (page: Page) => page.locator('[data-cart-offer]');
const totalLine = (page: Page) => page.locator('[data-cart-offer-line]');
const total = (page: Page) => page.locator('aside[aria-labelledby="summary"] dl dd').last();
/** What the eye gets: the words and sums for the other kind of visitor are in the page too, hidden. */
const seen = { useInnerText: true };
/** The mark of a signed-in account whose next order is its first, as the API's answer sets it (`markFirstOrder`). */
const firstOrderKnown = (page: Page) =>
  page.evaluate(() => {
    document.documentElement.setAttribute('data-first-order', '');
  });
const runs = { on: true, endsAt: lastMinute(6).toISOString() };
/** Linux draws the same letters a little wider than Windows. */
const wider = (page: Page) =>
  page.addStyleTag({ content: '.first-offer, .first-offer * { letter-spacing: 0.02em !important }' });
const asha: Person = {
  uid: 'person-asha',
  phone: '9812345678',
  name: 'Asha Verma',
  email: 'asha@example.com',
  hasPassword: true,
};
const isPhone = () => test.info().project.use.isMobile === true;

const SKU = 'EXIDE-1';
const PRICE = 90_050;
const quote = (qty: number, unit: number) =>
  CheckoutQuoteDto.parse({
    cityCode: 'RPR',
    deliveryStateCode: '22',
    pincode: '492001',
    lines: [
      {
        sku: SKU,
        qty,
        name: 'Exide XLTZ4A',
        unitPaise: unit,
        mrpPaise: null,
        totalPaise: unit * qty,
        group: 0,
        issue: null,
        available: null,
      },
    ],
    groups: [
      {
        seller: 'MechDost',
        subtotalPaise: unit * qty,
        shippingPaise: 0,
        freeDeliveryMinPaise: null,
        taxPaise: 0,
        totalPaise: unit * qty,
        leadDays: 1,
      },
    ],
    subtotalPaise: unit * qty,
    shippingPaise: 0,
    codFeePaise: 0,
    taxPaise: 0,
    totalPaise: unit * qty,
    onlineTotalPaise: unit * qty,
    ok: true,
    cod: { allowed: true, reason: null, capPaise: 5_000_000 },
  });
async function cart(page: Page, qty = 1, unit = PRICE) {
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
    return route.fulfill({ json: quote(lines[0]?.qty ?? 1, unit), headers: cors });
  });
}

test.afterAll(async ({ request }) => {
  await turn(request, { on: false });
});

test.describe('the shop pages', () => {
  /**
   * Measured when the page stands still. The shop's content arrives in a part that is not drawn before all of it is there (everything in
   * it is 0 px high until then), and then glides up 8 px (`animate-page-in`).
   */
  const searchTop = async (page: Page) => {
    await expect(page.locator('#shop-q')).toBeVisible();
    return page.locator('form:has(#shop-q)').evaluate(async (n) => {
      await document.fonts.ready;
      await Promise.all(
        [...document.querySelectorAll('.animate-page-in')]
          .flatMap((x) => x.getAnimations())
          .map((x) => x.finished),
      );
      return n.getBoundingClientRect().top + window.scrollY;
    });
  };

  for (const [locale, path, words, offers] of [
    ['en', '/shop', ['₹150 off your first order', '₹2,500+ of products'], '/offers'],
    ['hi', '/hi/shop', ['पहले ऑर्डर पर ₹150 की छूट', '₹2,500+ के सामान पर'], '/hi/offers'],
  ] as const)
    test(`${path}: the band stands with the title, before the search and the products, and leads to the conditions`, async ({
      page,
      request,
    }) => {
      await answered(page);
      for (const width of isPhone() ? [320, 360, 390] : [760, 1023, 1024, 1279, 1280, 1440]) {
        await page.setViewportSize({ width, height: width < 760 ? 844 : 575 });
        await turn(request, { ...runs, spots: { shop: false, cart: true } });
        await page.goto(path);
        const without = await searchTop(page);
        await expect(band(page)).toHaveCount(0);
        await turn(request, runs);
        await page.goto(path);
        for (const text of words) await expect(band(page)).toContainText(text);
        // Beside the title it pushes nothing down; under it, it takes one slim row. The same in wider letters.
        for (const letters of ['own', 'wider']) {
          if (letters === 'wider') await wider(page);
          const push = (await searchTop(page)) - without;
          expect(push, `${path} ${String(width)} ${letters}`).toBeLessThanOrEqual(width < 1024 ? 88 : 0.5);
        }
        const box = await band(page).evaluate((n) => ({
          cut: [...n.querySelectorAll('span')].some(
            (x) => x.scrollWidth > x.clientWidth + 1 && x.clientWidth > 1,
          ),
          wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          height: n.getBoundingClientRect().height,
          onTheTitle: [...document.querySelectorAll('header:has(> h1) > *')].some((x) => {
            const words = document.createRange();
            words.selectNodeContents(x);
            const own = n.getBoundingClientRect();
            return [...words.getClientRects()].some(
              (w) => w.right > own.left && w.left < own.right && w.bottom > own.top && w.top < own.bottom,
            );
          }),
        }));
        expect(box, `${path} ${String(width)}`).toMatchObject({ cut: false, wide: 0, onTheTitle: false });
        expect(box.height).toBeGreaterThanOrEqual(44);
        // Hidden for an account that ordered before, the title block is as if there were no offer.
        await page.evaluate(() => {
          document.documentElement.setAttribute('data-ordered', '');
        });
        await expect(band(page)).toBeHidden();
        expect(Math.abs((await searchTop(page)) - without), `${path} ${String(width)}`).toBeLessThan(0.5);
        await page.evaluate(() => {
          document.documentElement.removeAttribute('data-ordered');
        });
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

  test('it is drawn in the same frame as the title, never after it', async ({ page, request }) => {
    await turn(request, runs);
    await answered(page);
    await page.addInitScript(() => {
      const drawn: Record<string, number> = {};
      Object.assign(window, { drawn });
      let frame = 0;
      const look = () => {
        frame += 1;
        for (const s of ['h1', '#shop-offer', '[data-offer-line]'])
          if ((document.querySelector(s)?.getBoundingClientRect().height ?? 0) > 0) drawn[s] ??= frame;
        requestAnimationFrame(look);
      };
      look();
    });
    for (const [path, offer] of [
      ['/shop', '#shop-offer'],
      ['/shop/audit-product-0', '[data-offer-line]'],
    ] as const) {
      await page.goto(path);
      await expect(page.locator(offer)).toBeVisible();
      const drawn = await page.evaluate(() => (window as unknown as { drawn: Record<string, number> }).drawn);
      expect(drawn[offer], path).toBe(drawn.h1);
    }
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

  test('who cannot use it does not see it, before anything is drawn', async ({ page, request, baseURL }) => {
    await turn(request, runs);
    await answered(page);
    // Without the page's scripts: nobody is really signed in here, and they would take the marks back.
    await page.route('**/_next/static/**/*.js*', (route) => route.abort());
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
  });

  test('a copy of the page made before the end does not show it after the end', async ({ page, request }) => {
    await turn(request, runs);
    await answered(page);
    await page.clock.setFixedTime(new Date(Date.parse(runs.endsAt) + 1));
    for (const path of ['/shop', '/shop/audit-product-0']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(band(page).or(page.locator('[data-offer-line]'))).toBeHidden();
    }
  });
});

/** A real sign-in that comes back to `path`; the API answers whether the next order is the first. Returns how often it was asked. */
async function signedInAt(page: Page, path: string, open: boolean, ofShop = false) {
  let asked = 0;
  const shop = {
    roles: [{ role: 'seller', shopId: '0198c0de-0000-7000-8000-000000000001', workshopId: null }],
  };
  await realSignInWorld(page, asha, (method, call) => {
    if (ofShop && call === '/auth/password') return signedIn(profile(asha, 'seller', shop));
    if (ofShop && call === '/me' && method === 'GET') return { json: profile(asha, 'seller', shop) };
    if (call !== '/me/first-order') return undefined;
    asked += 1;
    return { json: { open } };
  });
  return {
    asked: () => asked,
    signIn: async () => {
      await page.goto(`/login?next=${encodeURIComponent(path)}`);
      await page.locator('#login-identifier').fill(asha.phone);
      await page.locator('#login-password').fill(PASSWORD);
      await page.locator('#login-password').press('Enter');
      if (ofShop)
        return expect
          .poll(async () => (await page.context().cookies()).find((c) => c.name === 'md-partner')?.value)
          .toBe('shop');
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect.poll(() => asked).toBe(1);
    },
  };
}

test('somebody who ordered before opens a product first: that page asks too, and from the next one on the offer is gone', async ({
  page,
  request,
}) => {
  await turn(request, runs);
  const product = '/shop/audit-product-0';
  const { asked, signIn } = await signedInAt(page, product, false);
  await signIn();
  // A real session: the hint stays from page to page, and with it the answer.
  for (const path of [product, '/shop', product]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(band(page).or(page.locator('[data-offer-line]'))).toBeHidden();
  }
  expect(asked()).toBe(1);
});

test('a shop account does not see it, also once its session is there', async ({ page, request }) => {
  await turn(request, runs);
  const { signIn } = await signedInAt(page, '/shop', true, true);
  await signIn();
  for (const path of ['/shop', '/shop/audit-product-0']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(page.locator('html')).toHaveAttribute('data-partner', 'shop');
    await expect(band(page).or(page.locator('[data-offer-line]'))).toBeHidden();
  }
});

test('a real session whose next order is its first: the cart takes the offer off its total', async ({
  page,
  request,
}) => {
  await turn(request, runs);
  const { signIn } = await signedInAt(page, '/cart', true);
  await cart(page, 3);
  await signIn();
  await expect(total(page)).toHaveText('₹2,551.50', seen);
  await expect(totalLine(page)).toContainText('−₹150', seen);
  await page.reload();
  await expect(total(page)).toHaveText('₹2,551.50', seen);
});

test.describe('the cart', () => {
  const more = (page: Page) => page.locator('main ul li button:has(svg.lucide-plus)').first();
  /** What the offer could move: its card, the products under it and the summary (on a phone: its distance from the products). */
  const place = (page: Page) =>
    page.evaluate(() => {
      window.scrollTo({ top: 0, behavior: 'instant' });
      const box = (s: string) => document.querySelector(s)?.getBoundingClientRect() ?? new DOMRect();
      const products = box('main ul:has(li button svg.lucide-plus)');
      const summary = box('aside[aria-labelledby="summary"]').top;
      return {
        card: box('[data-cart-offer]').height,
        products: products.top,
        summary: summary >= products.bottom ? summary - products.bottom : summary,
      };
    });

  for (const [locale, path, below, progress, unknown, known] of [
    [
      'en',
      '/cart',
      'Add ₹1,599.50 more to get ₹150 off',
      '₹900.50 of ₹2,500 in products',
      { card: '₹150 off at checkout on your first order', line: '₹150 off at checkout' },
      { card: '₹150 off your first order', more: 'It is already in your total.' },
    ],
    [
      'hi',
      '/hi/cart',
      '₹1,599.50 का सामान और जोड़ें, ₹150 की छूट पाएँ',
      '₹2,500 में से ₹900.50 का सामान',
      { card: 'पहले ऑर्डर पर ₹150 की छूट चेकआउट पर लग जाएगी', line: 'चेकआउट पर ₹150 की छूट' },
      { card: 'पहले ऑर्डर पर ₹150 की छूट', more: 'यह छूट कुल में शामिल है।' },
    ],
  ] as const)
    test(`${path}: what is missing, then card and total in the same words, for a visitor and for a known first order; nothing moves`, async ({
      page,
      request,
    }) => {
      await turn(request, runs);
      await cart(page);
      for (const [theme, width] of (isPhone()
        ? [
            ['light', 390],
            ['dark', 360],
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
            (await new AxeBuilder({ page }).include('main').analyze()).violations.map((v) => v.id),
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
        // Nobody is signed in: the full total, and "at checkout" in the card and in the line.
        await expect(card(page)).toContainText(unknown.card, seen);
        await expect(totalLine(page)).toContainText(unknown.line, seen);
        await expect(totalLine(page)).toContainText(locale === 'hi' ? 'लॉन्च ऑफ़र' : 'Launch offer', seen);
        await expect(total(page)).toHaveText('₹2,701.50', seen);
        await shot('reached-visitor');
        expect(await place(page)).toEqual(before);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBe(0);
        // The answer of the API for a signed-in account: its first order. Line and total change, each in its place.
        const spots = () =>
          page.evaluate(() =>
            [...document.querySelectorAll('aside[aria-labelledby="summary"] dl > div')].map((n) => {
              const { top, height } = n.getBoundingClientRect();
              return [top, height];
            }),
          );
        const lines = await spots();
        await firstOrderKnown(page);
        await expect(card(page)).toContainText(known.card, seen);
        await expect(card(page)).toContainText(known.more, seen);
        await expect(totalLine(page)).toContainText('−₹150', seen);
        await expect(total(page)).toHaveText('₹2,551.50', seen);
        expect(await spots()).toEqual(lines);
        expect(await place(page)).toEqual(before);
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
    await expect(total(page)).toHaveText('₹2,701.50', seen);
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
    await expect(total(page)).toHaveText('₹2,701.50', seen);
    await page.waitForLoadState('networkidle');
    await firstOrderKnown(page);
    await expect(total(page)).toHaveText('₹2,551.50', seen);
    const before = await place(page);
    await page.clock.fastForward(61_000);
    await expect(total(page)).toHaveText('₹2,701.50', seen);
    await expect(card(page)).toBeHidden();
    await expect(totalLine(page)).toBeHidden();
    expect(await place(page)).toEqual(before);
  });

  test('the page does not move while the prices of a cart load', async ({ page, request }) => {
    await turn(request, runs);
    await answered(page);
    await cart(page, 3);
    await page.addInitScript(() => {
      const shifts: number[] = [];
      Object.assign(window, { shifts });
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) shifts.push((e as unknown as { value: number }).value);
      }).observe({ type: 'layout-shift', buffered: true });
    });
    for (const width of isPhone() ? [390] : [1280, 1440]) {
      await page.setViewportSize({ width, height: width === 1280 ? 575 : 844 });
      await page.goto('/cart');
      await expect(card(page)).toBeVisible();
      await page.waitForLoadState('networkidle');
      const moved = await page.evaluate(() =>
        (window as unknown as { shifts: number[] }).shifts.reduce((a, b) => a + b, 0),
      );
      expect(moved, String(width)).toBeLessThan(0.05);
    }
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

  /** A line's price with paise used to move "Remove" under it, and the row grew by 32 px (320 px, 2026-12-26). */
  for (const path of ['/cart', '/hi/cart'])
    test(`${path}: a product's row has one height at any price, and the price one line`, async ({
      page,
      request,
    }) => {
      await turn(request, { on: false });
      await answered(page);
      const row = page.locator('main li:has([data-slot="cart-line-price"])');
      const price = row.locator('[data-slot="cart-line-price"]');
      // Down to the narrowest phone, and where the controls go back beside the picture; in letters about 6 % wider.
      for (const width of [320, 559, 560]) {
        await page.setViewportSize({ width, height: 700 });
        const heights: number[] = [];
        for (const [unit, sums] of [
          [45_000, ['₹450', '₹900']],
          [45_025, ['₹450.25', '₹900.50']],
          [9_999_950, ['₹99,999.50']],
        ] as const) {
          await cart(page, 1, unit);
          await page.goto(path);
          await expect(price).toHaveText(sums[0]);
          await page.addStyleTag({ content: 'main li, main li * { letter-spacing: 0.04em !important }' });
          for (const [i, sum] of sums.entries()) {
            if (i > 0) await row.locator('button:has(svg.lucide-plus)').click();
            await expect(price).toHaveText(sum);
            const at = await row.evaluate(async (li) => {
              await document.fonts.ready;
              const own = li.getBoundingClientRect();
              const sumBox = li.querySelector('[data-slot="cart-line-price"]') ?? li;
              const words = document.createRange();
              words.selectNodeContents(sumBox);
              const stepper = (li.querySelector('[role="group"]') ?? li).getBoundingClientRect();
              const p = sumBox.getBoundingClientRect();
              return {
                height: own.height,
                lines: new Set([...words.getClientRects()].map((r) => Math.round(r.top))).size,
                besideTheStepper: p.left >= stepper.right && p.top < stepper.bottom && p.bottom > stepper.top,
                inside: p.right <= own.right - 1,
              };
            });
            expect(at, `${path} ${String(width)} ${sum}`).toMatchObject({
              lines: 1,
              besideTheStepper: true,
              inside: true,
            });
            heights.push(Math.round(at.height));
          }
        }
        expect(new Set(heights).size, `${path} ${String(width)}: ${heights.join(', ')}`).toBe(1);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBe(0);
      }
    });
});
