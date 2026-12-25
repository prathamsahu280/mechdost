/**
 * The first order offer where it is advertised (founder 2026-12-23 and 2026-12-25, spec 03 "First order offer"): the home page,
 * `/raipur`, the offers page and the cart follow the coupon of Admin -> Coupons at once, because the API asks the website to
 * forget its copy on every coupon change, and print the admin's own name, numbers and end. A copy made before the end does not
 * show the offer after it. Run: see `playwright.checkout.config.ts`. `OFFER_SHOTS=<folder>` stores pictures of every state.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { CheckoutQuoteDto } from '@mechdost/shared/checkout-api';
import { CONSENT_NOTICE_VERSION } from '@mechdost/shared/privacy';
import { latinOffenders } from '../test/hindi-allowlist';
import { LONG_NAME, SWITCH_URL, type OfferSwitch } from './helpers/offer-server.ts';
import { PASSWORD, realSignInWorld, type Person } from './helpers/real-sign-in.ts';
import { AUDIT_API_ORIGIN } from './state-audit/api-mode/session.ts';

// One coupon on one server, switched by these tests: one after the other.
test.describe.configure({ mode: 'serial' });

const SHOTS = process.env.OFFER_SHOTS;
const card = (page: Page) => page.locator('[data-first-order-offer]');
const band = (page: Page) => page.locator('#first-order-offer');
const line = (page: Page) => page.locator('[data-cart-offer]');

/** As a first visit: a language chosen on the visit before would answer `/raipur` in Hindi. */
async function open(page: Page, path: string) {
  await page.context().clearCookies();
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}
/** A visitor who has answered the privacy question, so no sheet lies over the page. */
const answered = (page: Page, theme?: 'light' | 'dark') =>
  page.addInitScript(
    ([version, look]) => {
      window.localStorage.setItem(
        'mechdost-consent',
        JSON.stringify({ analytics: false, version, at: '2026-11-01T00:00:00.000Z' }),
      );
      if (look) window.localStorage.setItem('mechdost-theme', look);
    },
    [CONSENT_NOTICE_VERSION, theme] as const,
  );

/** What the API does when an offer changes or ends: it asks the website to forget (`WRITE_RULES`, `offer-edges.ts`). */
async function refresh(request: APIRequestContext) {
  const told = await request.post('/api/revalidate', {
    headers: { 'x-revalidate-secret': process.env.REVALIDATE_SECRET ?? '' },
    data: { tags: ['catalogue'] },
  });
  expect(told.status()).toBe(200);
}
/** What a press on Resume, Pause or Save does. */
async function turn(request: APIRequestContext, to: OfferSwitch) {
  expect((await request.put(SWITCH_URL, { data: to })).status()).toBe(204);
  await refresh(request);
}
/** 11:59 pm in India, `days` from today, as the coupon form stores it. */
const lastMinute = (days: number) => {
  const ist = 330 * 60_000;
  return new Date((Math.floor((Date.now() + ist) / 86_400_000) + days + 1) * 86_400_000 - ist - 1);
};
const dayOf = (date: Date, locale: 'en' | 'hi') =>
  new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', {
    day: 'numeric',
    month: 'long',
    timeZone: 'Asia/Kolkata',
  }).format(date);

test.afterAll(async ({ request }) => {
  await turn(request, { on: false });
});

test('the page promises the offer while the coupon runs, with the admin’s numbers, and stops with it', async ({
  page,
  request,
}) => {
  await turn(request, { on: false });
  for (const path of ['/raipur', '/hi/raipur']) {
    await open(page, path);
    await expect(card(page)).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText(/₹|first order offer|पहले ऑर्डर पर/i);
    await expect(page.locator('meta[name="description"]')).not.toHaveAttribute('content', /₹/);
  }

  await turn(request, { on: true });
  await open(page, '/raipur');
  await expect(card(page)).toContainText('₹150 off your first order');
  await expect(card(page)).toContainText('On products worth ₹2,500 or more');
  if (process.env.CHECKOUT_SHOTS)
    await card(page).screenshot({ path: `${process.env.CHECKOUT_SHOTS}/raipur-on.png` });
  await open(page, '/hi/raipur');
  await expect(card(page)).toContainText('पहले ऑर्डर पर ₹150 की छूट');
  expect(latinOffenders(await card(page).innerText())).toEqual([]);
  const rules = card(page).getByRole('link');
  expect((await rules.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await rules.click();
  await expect(page).toHaveURL(/\/hi\/offers$/);
  await expect(page.getByRole('heading', { name: 'लॉन्च ऑफ़र' })).toBeVisible();
  expect(latinOffenders(await page.locator('main').innerText())).toEqual([]);

  // Paused: the very next visit has no promise, however quiet the page was.
  await turn(request, { on: false });
  for (const path of ['/raipur', '/hi/raipur']) {
    await open(page, path);
    await expect(card(page)).toHaveCount(0);
  }
});

test('the home page advertises it right under the hero, in the coupon’s own words, and stops with it', async ({
  page,
  request,
}) => {
  await answered(page);
  const end = lastMinute(6);
  await turn(request, { on: false });
  await open(page, '/');
  await expect(band(page)).toHaveCount(0);

  await turn(request, { on: true, endsAt: end.toISOString() });
  await open(page, '/');
  await expect(band(page)).toContainText('Launch offer');
  await expect(band(page).getByRole('heading', { level: 2 })).toHaveText('₹150 off your first order');
  await expect(band(page)).toContainText(
    'On products worth ₹2,500 or more. It comes off by itself at checkout.',
  );
  await expect(band(page)).toContainText(`Till ${dayOf(end, 'en')}`);
  // First of the sections an admin can move and hide.
  expect(await page.locator('[data-home-section]').first().getAttribute('data-home-section')).toBe('offer');
  // The conditions open in place, one button leads to the shop.
  const terms = band(page).getByText('Offer conditions');
  await expect(band(page).getByText('no earlier order on the same account')).toBeHidden();
  await terms.click();
  await expect(band(page).getByText('no earlier order on the same account')).toBeVisible();
  await expect(band(page).getByRole('link')).toHaveCount(1);
  await band(page).getByRole('link', { name: 'Shop products' }).click();
  await expect(page).toHaveURL(/\/shop$/);

  await open(page, '/hi');
  await expect(band(page)).toContainText(/पहले ऑर्डर पर\s*₹150 की छूट/);
  await expect(band(page)).toContainText(`${dayOf(end, 'hi')} तक`);
  expect(latinOffenders(await band(page).innerText())).toEqual([]);
  await expect(band(page).getByRole('link')).toHaveAttribute('href', '/hi/shop');

  await turn(request, { on: false });
  for (const path of ['/', '/hi']) {
    await open(page, path);
    await expect(band(page)).toHaveCount(0);
  }
});

test('on its last day it says so', async ({ page, request }) => {
  await answered(page);
  await turn(request, { on: true, endsAt: lastMinute(0).toISOString() });
  await open(page, '/');
  await expect(band(page)).toContainText('Ends today');
  await open(page, '/hi');
  await expect(band(page)).toContainText('आज आख़िरी दिन');
});

test.describe('a copy of the page made before the end', () => {
  // The website's own clock is days before the end, so every answer below carries the offer: only the visitor's clock passes it.
  const end = lastMinute(6);
  test.beforeEach(async ({ page, request }) => {
    await answered(page);
    await turn(request, { on: true, endsAt: end.toISOString() });
  });

  for (const [path, block] of [
    ['/', band],
    ['/hi', band],
    ['/raipur', card],
  ] as const)
    test(`${path}: shows the offer at 23:59:59 and not at 00:00:00, with nothing left in its place`, async ({
      page,
    }) => {
      await page.clock.setFixedTime(new Date(end.getTime() - 999));
      await open(page, path);
      await expect(block(page)).toBeVisible();
      await page.clock.setFixedTime(new Date(end.getTime() + 1));
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(block(page)).toHaveCount(1); // it is in the copy
      await expect(block(page)).toBeHidden();
      if (block === band)
        expect(
          await page
            .locator('[data-home-section="offer"]')
            .evaluate((el) => el.getBoundingClientRect().height),
        ).toBe(0);
    });

  test('a page left open over midnight drops it by itself', async ({ page }) => {
    await page.clock.install({ time: new Date(end.getTime() - 60_000) });
    await open(page, '/');
    await band(page).scrollIntoViewIfNeeded();
    await expect(band(page)).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.clock.fastForward(61_000);
    await expect(band(page)).toBeHidden();
  });

  test('and coming home from another page after the end does not bring it back', async ({ page }) => {
    await page.clock.setFixedTime(new Date(end.getTime() + 1));
    await open(page, '/shop');
    await page.locator('a[href="/"]:visible').first().click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('#hero-title')).toBeVisible();
    await expect(band(page)).toBeHidden();
  });
});

test('when it really ends, the website has forgotten it by the next visit', async ({ page, request }) => {
  await answered(page);
  const end = new Date(Date.now() + 9_000);
  await turn(request, { on: true, endsAt: end.toISOString() });
  expect(await (await request.get('/')).text()).toContain('id="first-order-offer"');
  await open(page, '/');
  await expect(band(page)).toBeVisible();
  await page.waitForTimeout(Math.max(0, end.getTime() - Date.now()) + 100);
  // Nobody told the website yet: whatever copy a visitor gets, the offer is not on the screen.
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(band(page)).toBeHidden();
  // What the worker does at that moment (`apps/api/src/offer-edges.ts`): the first answer after it does not carry it at all.
  await refresh(request);
  expect(await (await request.get('/')).text()).not.toContain('id="first-order-offer"');
});

test.describe('who does not see it', () => {
  const asha: Person = {
    uid: 'person-asha',
    phone: '9812345678',
    name: 'Asha Verma',
    email: 'asha@example.com',
    hasPassword: true,
  };
  test.beforeEach(async ({ request }) => {
    await turn(request, { on: true, endsAt: lastMinute(6).toISOString() });
  });
  const mark = (page: Page, baseURL: string | undefined, cookies: Record<string, string>) =>
    page
      .context()
      .addCookies(Object.entries(cookies).map(([name, value]) => ({ name, value, url: baseURL ?? '' })));

  test('an account that ordered before and a shop account, before anything is drawn', async ({
    page,
    baseURL,
  }) => {
    await answered(page);
    for (const [cookies, shown] of [
      [{ 'md-signed-in': '1' }, true],
      [{ 'md-signed-in': '1', 'md-ordered': '1' }, false],
      [{ 'md-signed-in': '1', 'md-partner': 'shop' }, false],
      [{ 'md-signed-in': '1', 'md-partner': 'mechanic' }, true],
      // Signed out: what the account before did says nothing.
      [{ 'md-ordered': '1' }, true],
    ] as const) {
      await page.context().clearCookies();
      await mark(page, baseURL, cookies);
      // Without scripts of the page: only what stands in the HTML decides.
      await page.route('**/_next/static/**/*.js*', (route) => route.abort());
      await page.goto('/');
      await expect(page.locator('#hero-title')).toBeVisible();
      await (shown ? expect(band(page)).toBeVisible() : expect(band(page)).toBeHidden());
    }
  });

  test('the website asks once per visit whether the next order is the first, and remembers the answer', async ({
    page,
  }) => {
    let open_ = true;
    let asked = 0;
    await realSignInWorld(page, asha, (_method, path) => {
      if (path !== '/me/first-order') return undefined;
      asked += 1;
      return { json: { open: open_ } };
    });
    const signIn = async () => {
      await page.goto('/login?next=%2F');
      await page.locator('#login-identifier').fill(asha.phone);
      await page.locator('#login-password').fill(PASSWORD);
      await page.locator('#login-password').press('Enter');
      await expect(page.locator('#hero-title')).toBeVisible();
    };
    await signIn();
    await expect.poll(() => asked).toBe(1);
    await expect(band(page)).toBeVisible();
    await page.reload();
    await expect(band(page)).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(asked).toBe(1);

    // They ordered on another device: the next visit (a new tab asks again) knows.
    open_ = false;
    await page.evaluate(() => {
      window.sessionStorage.removeItem('mechdost-first-order-asked');
    });
    await page.reload();
    await expect.poll(() => asked).toBe(2);
    await expect
      .poll(async () => (await page.context().cookies()).find((c) => c.name === 'md-ordered')?.value)
      .toBe('1');
    await page.reload();
    await expect(page.locator('#hero-title')).toBeVisible();
    await expect(band(page)).toBeHidden();
  });
});

test.describe('the cart', () => {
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
  async function cart(page: Page) {
    await page.addInitScript(
      (l) => {
        window.localStorage.setItem('mechdost-cart', JSON.stringify([l]));
      },
      { sku: SKU, slug: 'exide-battery', qty: 1 },
    );
    await page.route(`${AUDIT_API_ORIGIN}/v1/checkout/quote`, async (route) => {
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const { lines } = route.request().postDataJSON() as { lines: { qty: number }[] };
      return route.fulfill({ json: quote(lines[0]?.qty ?? 1), headers: cors });
    });
  }

  for (const [locale, path, below, reached] of [
    [
      'en',
      '/cart',
      'Add ₹1,599.50 more to get ₹150 off your first order.',
      '₹150 off your first order. It comes off at checkout.',
    ],
    [
      'hi',
      '/hi/cart',
      '₹1,599.50 का सामान और जोड़ें और पहले ऑर्डर पर ₹150 की छूट पाएँ।',
      'पहले ऑर्डर पर ₹150 की छूट। चेकआउट पर अपने आप कट जाएगी।',
    ],
  ] as const)
    test(`${path}: says what is missing, then that it comes off at the checkout`, async ({
      page,
      request,
    }) => {
      await turn(request, { on: true, endsAt: lastMinute(6).toISOString() });
      for (const [theme, width, height] of [
        ['light', 390, 844],
        ['dark', 1280, 575],
      ] as const) {
        await page.setViewportSize({ width, height });
        await answered(page, theme);
        await cart(page);
        await page.goto(path);
        await expect(line(page)).toContainText(below);
        const shot = async (state: string) => {
          await line(page).scrollIntoViewIfNeeded();
          expect(
            (await new AxeBuilder({ page }).include('[data-cart-offer]').analyze()).violations.map(
              (v) => v.id,
            ),
          ).toEqual([]);
          expect(latinOffenders(locale === 'hi' ? await line(page).innerText() : '')).toEqual([]);
          if (SHOTS)
            await page.screenshot({ path: `${SHOTS}/cart-${state}-${String(width)}-${theme}-${locale}.png` });
        };
        await shot('below');
        const more = page.locator('main ul li button:has(svg.lucide-plus)').first();
        await more.click();
        await expect(line(page)).toContainText('₹699');
        await more.click();
        await expect(line(page)).toContainText(reached);
        await shot('reached');
      }
      await turn(request, { on: false });
      await page.goto(path);
      await expect(page.locator('main')).toContainText('Exide XLTZ4A');
      await expect(line(page)).toHaveCount(0);
    });
});

/** Every state on the sizes that matter: nothing cut, nothing jumps, contrast AA, targets a thumb can hit. */
test.describe('the block at every size', () => {
  const SIZES = [
    [320, 640],
    [390, 844],
    [768, 1024],
    [1280, 575],
    [1440, 900],
  ] as const;
  for (const state of ['running', 'last-day', 'long-name'] as const)
    test(state, async ({ browser, request, baseURL }) => {
      test.setTimeout(240_000);
      await turn(request, {
        on: true,
        endsAt: lastMinute(state === 'last-day' ? 0 : 6).toISOString(),
        longNames: state === 'long-name',
      });
      for (const locale of ['en', 'hi'] as const)
        for (const theme of ['light', 'dark'] as const)
          for (const [width, height] of SIZES) {
            const at = `${state} ${String(width)} ${theme} ${locale}`;
            const context = await browser.newContext({
              viewport: { width, height },
              baseURL: baseURL ?? '',
              reducedMotion: 'reduce',
            });
            const page = await context.newPage();
            await answered(page, theme);
            await page.addInitScript(() => {
              const shifts: number[] = [];
              Object.assign(window, { shifts });
              new PerformanceObserver((list) => {
                for (const e of list.getEntries()) shifts.push((e as unknown as { value: number }).value);
              }).observe({ type: 'layout-shift', buffered: true });
            });
            await page.goto(locale === 'hi' ? '/hi' : '/', { waitUntil: 'load' });
            await expect(band(page)).toContainText(
              state === 'long-name' ? LONG_NAME[locale] : locale === 'hi' ? 'लॉन्च ऑफ़र' : 'Launch offer',
            );
            await page.waitForLoadState('networkidle');
            const measured = await band(page).evaluate((el) => {
              const box = el.getBoundingClientRect();
              const cut = [...el.querySelectorAll<HTMLElement>('p, a, summary')]
                .filter((n) => n.offsetParent !== null)
                .filter((n) => {
                  const r = n.getBoundingClientRect();
                  return (
                    r.left < box.left - 0.5 || r.right > box.right + 0.5 || n.scrollWidth > n.clientWidth + 1
                  );
                })
                .filter((n) => getComputedStyle(n).display !== 'inline')
                .map((n) => n.textContent);
              // The words on the tag are drawn: they must lie on the tag, apart from each other, at any amount and language.
              const tag = el.querySelector<SVGPathElement>('svg [data-tag] path[paint-order="stroke"]');
              const words = [...el.querySelectorAll<SVGTextElement>('svg [data-tag] text')];
              const boxes = words.map((n) => n.getBBox());
              const off = words
                .filter((_, k) => {
                  const b = boxes[k];
                  if (!b || !tag) return true;
                  // A line's box is taller than its letters: a fifth at the top and at the bottom is empty.
                  const [top, bottom] = [b.y + b.height * 0.2, b.y + b.height * 0.8];
                  return ![b.x, b.x + b.width].every((x) =>
                    [top, bottom].every((y) => tag.isPointInFill(new DOMPoint(x, y))),
                  );
                })
                .map((n) => n.textContent);
              const [, saving, ...lines] = boxes;
              if (saving && lines.some((l) => saving.x + saving.width > l.x - 2))
                off.push('OFF meets the words beside it');
              // A short name lies in the corner over the tag, clear of the gear (its teeth begin at 665).
              const corner = el.querySelector<SVGTextElement>('svg [data-corner-name]')?.getBBox();
              if (corner && corner.x + corner.width > 655) off.push('the name runs into the gear');
              return {
                off,
                cut,
                small: [...el.querySelectorAll<HTMLElement>('a, summary')]
                  .map((n) => n.getBoundingClientRect().height)
                  .filter((h) => h < 44),
                wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                shift: (window as unknown as { shifts: number[] }).shifts.reduce((a, b) => a + b, 0),
              };
            });
            expect(measured, at).toMatchObject({ cut: [], off: [], small: [], wide: 0 });
            expect(measured.shift, at).toBeLessThan(0.05);
            if (width === 390 || width === 1280) {
              const axe = await new AxeBuilder({ page }).include('#first-order-offer').analyze();
              expect(
                axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' ')}`),
                at,
              ).toEqual([]);
            }
            if (SHOTS) {
              const name = `${SHOTS}/home-${state}-${String(width)}-${theme}-${locale}`;
              await band(page).evaluate((el) => {
                window.scrollTo({
                  top: el.getBoundingClientRect().top + window.scrollY - 110,
                  behavior: 'instant',
                });
              });
              await page.screenshot({ path: `${name}.png` });
            }
            await context.close();
          }
    });
});
