/**
 * The review request in the browser (growth item 10; spec 10 "Review request", spec 02 "Honest counts") at 390 px, English and Hindi,
 * on the real-mode build with the audit API (`playwright.review-request.config.ts`): the bell notice, the form it opens (stars in
 * focus, nothing chosen, the next item after a review, the opening told once), the way back after signing in, the email, and product
 * pages with and without enough reviews. axe on each. `REVIEW_SHOTS=<dir>` also writes the pictures.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { composeEmail, renderEmail } from '@mechdost/shared/email-templates';
import { ENOUGH, FEW } from './helpers/review-request-api.ts';
import { apiHooks } from './state-audit/api-mode/hooks.ts';
import { AUDIT_API_ORIGIN } from './state-audit/api-mode/session.ts';
import { buildCases, type AuditCase } from './state-audit/cases.ts';
import { localised, seedFor, settle } from './state-audit/harness.ts';

type L = 'en' | 'hi';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const CODE = 'MD-RPR-2026-HND302';
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};
const ITEMS = {
  en: ['Castrol Activ 4T 20W-40 900 ml', 'Bosch brake pad'],
  hi: ['Castrol Activ 4T 20W-40 900 ml', 'Bosch ब्रेक पैड'],
} as const;
const SLUGS = ['castrol-activ-4t', 'bosch-brake-pad'] as const;

/** The shipped bell text (`notify.review_order`), filled in like `composeNotice` does. */
function noticeText(locale: L, names: string): { title: string; body: string } {
  const file = join(process.cwd(), '..', '..', 'packages', 'shared', 'src', 'i18n', `${locale}.json`);
  const all = JSON.parse(readFileSync(file, 'utf8')) as {
    notify: { review_order: { title: string; body: string } };
  };
  const { title, body } = all.notify.review_order;
  return { title, body: body.replace('{names}', names) };
}

async function shot(page: Page, name: string, fullPage = false) {
  if (process.env.REVIEW_SHOTS)
    await page.screenshot({ path: `${process.env.REVIEW_SHOTS}/review-${name}.png`, fullPage });
}

async function clean(page: Page, include?: string) {
  const axe = new AxeBuilder({ page }).withTags(WCAG);
  const found = (await (include ? axe.include(include) : axe).analyze()).violations;
  expect(found.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);
}

/** Somebody who is not signed in and has answered the privacy question (the stored answer of `consent-decided.json`, on this port). */
async function visitor(page: Page) {
  const file = join(process.cwd(), 'e2e', 'fixtures', 'consent-decided.json');
  const { origins } = JSON.parse(readFileSync(file, 'utf8')) as {
    origins: { localStorage: { name: string; value: string }[] }[];
  };
  await page.addInitScript((rows: { name: string; value: string }[]) => {
    for (const { name, value } of rows) window.localStorage.setItem(name, value);
  }, origins[0]?.localStorage ?? []);
  await page.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => route.abort());
}

/** A signed-in person with one delivered order of two items; returns what the page told the API. */
async function customer(page: Page, locale: L, auth: AuditCase['auth'] = 'customer') {
  const base = buildCases().find((c) => c.code === 'API-ORD-CLOSED');
  if (!base) throw new Error('no audit case');
  const c: AuditCase = { ...base, width: 390, theme: 'light', locale, auth };
  const now = Date.now();
  const told: unknown[] = [];
  const written: string[] = [];
  const switched: unknown[] = [];
  await page.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => route.abort());
  await apiHooks.install(page, c, now);
  const at = (h: number) => new Date(now - h * 3_600_000).toISOString();
  const json = (path: string, body: (posted: Record<string, unknown> | null) => unknown) =>
    page.route(`${AUDIT_API_ORIGIN}/v1${path}`, (route) => {
      const r = route.request();
      if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      const posted = r.method() === 'GET' ? null : (r.postDataJSON() as Record<string, unknown>);
      return route.fulfill({ status: 200, headers: CORS, json: body(posted) });
    });
  await json(`/orders/${CODE}*`, () => ({
    code: CODE,
    placedAt: at(50),
    totalPaise: 189_900,
    placedTotalPaise: 189_900,
    paymentMethod: 'online',
    paymentStatus: 'paid',
    business: null,
    coins: null,
    orders: [
      {
        code: `${CODE}-1`,
        status: 'delivered',
        version: 5,
        totalPaise: 189_900,
        shippingPaise: 0,
        seller: 'MechDost',
        items: ITEMS[locale].map((title, i) => ({
          title,
          sku: `S-${String(i)}`,
          qty: 1,
          unitPaise: 94_950,
          totalPaise: 94_950,
        })),
        timeline: [
          { status: 'placed', at: at(50) },
          { status: 'confirmed', at: at(49) },
          { status: 'delivered', at: at(26) },
        ],
        message: null,
        deliveryCode: null,
        canCancel: false,
        refunds: [],
      },
    ],
  }));
  await json('/my-reviews/eligible*', () => ({
    targets: SLUGS.map((slug, i) => ({ targetType: 'product', slug, name: ITEMS[locale][i], review: null })),
  }));
  await json('/my-reviews', (posted) => {
    written.push(String(posted?.targetSlug));
    return { id: `rv-${String(written.length)}`, status: 'pending' };
  });
  await json('/me/alerts?*', () => ({
    alerts: [],
    consent: false,
    cartReminders: true,
    reviewRequests: true,
  }));
  await json('/me/alerts/review-requests', (posted) => {
    switched.push(posted);
    return { enabled: posted?.enabled === true };
  });
  await json('/me/review-requests/opened', (posted) => {
    told.push(posted);
    return { recorded: true };
  });
  const names = locale === 'hi' ? `${ITEMS.hi[0]} और 1 और चीज़` : `${ITEMS.en[0]} and 1 more`;
  const text = noticeText(locale, names);
  // `noticeLink('review.order')`; the catalogue itself imports JSON, which Playwright's loader refuses.
  const link = localised(
    `/orders/${CODE}?review=bell&utm_source=notification&utm_medium=inapp&utm_campaign=review_request`,
    locale,
  );
  await json('/me/notifications*', () => ({
    notices: [
      {
        id: '00000000-0000-4000-8000-0000000000b1',
        kind: 'review.order',
        category: 'reminders',
        priority: 'info',
        ...text,
        link,
        read: false,
        resolved: false,
        createdAt: at(1),
      },
    ],
    nextCursor: null,
    unread: 1,
  }));
  await json('/me/notifications/unread-count', () => ({ unread: 1 }));
  await json('/me/notifications/read', () => ({ unread: 0 }));
  await page.addInitScript(
    (seed: Record<string, string>) => {
      if (window.localStorage.getItem('mechdost-visual-seeded') === '1') return;
      window.localStorage.setItem('mechdost-visual-seeded', '1');
      for (const [k, v] of Object.entries(seed)) window.localStorage.setItem(k, v);
    },
    { ...seedFor(c, now), ...apiHooks.seed(c, now) },
  );
  await page
    .context()
    .addCookies([{ name: 'md-signed-in', value: '1', url: test.info().project.use.baseURL ?? '' }]);
  return { told, written, switched, text, link };
}

for (const locale of ['en', 'hi'] as const) {
  test(`the bell notice opens the form, item by item (${locale})`, async ({ page }) => {
    test.setTimeout(90_000);
    const seen = await customer(page, locale);
    await page.goto(localised('/', locale));
    await settle(page);
    await page
      .getByRole('button', { name: locale === 'hi' ? /^सूचनाएँ|^नोटिफ/ : /^Notifications/ })
      .first()
      .click();
    const notice = page.getByText(seen.text.title);
    await expect(notice).toBeVisible();
    await shot(page, `bell-${locale}`);
    await notice.click();

    // The form of the first item: the star question has the focus, no star is chosen, the text is optional.
    const stars = page.locator(`#review-product-${SLUGS[0]}-rating`);
    await expect(stars).toBeFocused({ timeout: 20_000 });
    await expect(stars).toBeInViewport();
    expect(await stars.locator('input:checked').count()).toBe(0);
    await expect.poll(() => seen.told).toEqual([{ orderCode: CODE, from: 'bell' }]);
    await settle(page);
    await shot(page, `form-${locale}`);
    await clean(page, 'main');

    // Stars alone are a review; the next item's form follows with the focus, then none is left.
    await stars.locator('label').nth(3).click();
    await page.locator('form button[type=submit]').click();
    await expect(page.locator(`#review-product-${SLUGS[1]}-rating`)).toBeFocused();
    await page.locator(`#review-product-${SLUGS[1]}-rating label`).nth(1).click();
    await page.locator('form button[type=submit]').click();
    await expect(page.locator(`#write-review-${CODE}`)).toBeVisible();
    await expect(page.locator('form:has(fieldset)')).toHaveCount(0);
    await expect(page.locator(`section[aria-labelledby="write-review-${CODE}"]`)).toBeFocused();
    expect(seen.written).toEqual([...SLUGS]);
    expect(seen.told).toHaveLength(1);
  });

  test(`product pages with and without enough reviews (${locale})`, async ({ page }) => {
    await visitor(page);
    const ld = async () =>
      (await page.locator('script[type="application/ld+json"]').allTextContents()).join('\n');
    await page.goto(localised(`/shop/${ENOUGH}`, locale));
    await settle(page);
    await expect(page.locator('[data-proof=bought_by]')).toHaveText(
      locale === 'hi' ? 'पिछले 90 दिनों में 14 ग्राहकों ने ख़रीदा' : 'Bought by 14 customers in the last 90 days',
    );
    expect(await ld()).toContain('"aggregateRating"');
    await page.getByRole('heading', { level: 1 }).evaluate((el) => {
      el.scrollIntoView({ block: 'start' });
    });
    await shot(page, `product-enough-${locale}`);
    await page.locator(`section[aria-labelledby="reviews-${ENOUGH}"]`).scrollIntoViewIfNeeded();
    await shot(page, `product-enough-reviews-${locale}`);

    await page.goto(localised(`/shop/${FEW}`, locale));
    await settle(page);
    await expect(page.locator('[data-proof]')).toHaveCount(0);
    expect(await ld()).not.toContain('aggregateRating');
    await page.getByRole('heading', { level: 1 }).evaluate((el) => {
      el.scrollIntoView({ block: 'start' });
    });
    await shot(page, `product-few-${locale}`);
    const reviews = page.locator(`section[aria-labelledby="reviews-${FEW}"]`);
    await reviews.scrollIntoViewIfNeeded();
    await expect(reviews).toContainText(locale === 'hi' ? 'अभी तक 2 रिव्यू' : '2 reviews so far');
    await expect(reviews.locator('li')).toHaveCount(2);
    await shot(page, `product-few-reviews-${locale}`);
    await clean(page, 'main');
  });

  test(`the home page line (${locale})`, async ({ page }) => {
    await visitor(page);
    test.setTimeout(120_000);
    const line = page.locator('[data-proof=orders_month]');
    // The build prerenders the home page with no API running and keeps that copy for 60 s: reload until the fresh one arrives.
    await expect(async () => {
      await page.goto(localised('/', locale));
      await expect(line).toBeAttached({ timeout: 1000 });
    }).toPass({ timeout: 90_000, intervals: [2000] });
    await settle(page);
    await expect(line).toHaveText(
      locale === 'hi' ? 'इस महीने रायपुर में 24 ऑर्डर पहुँचाए गए' : '24 orders delivered in Raipur this month',
    );
    await line.scrollIntoViewIfNeeded();
    await shot(page, `home-line-${locale}`);
  });

  test(`the email (${locale})`, async ({ page }) => {
    const mail = composeEmail(
      'review_request_order',
      locale,
      { orderCode: CODE, items: ITEMS[locale].map((t) => `• ${t}`).join('\n') },
      { webBaseUrl: 'https://mechdost.com' },
    );
    expect(mail.action?.url).toContain(`${locale === 'hi' ? '/hi' : ''}/orders/${CODE}?review=email`);
    expect(mail.stopUrl).toContain('/account/alerts');
    // The logo is on the live site: without its address the header shows the plain word mark, so nothing is fetched here.
    await page.setContent(renderEmail(mail, { locale, grievanceContact: null, webBaseUrl: null }).html);
    await shot(page, `email-${locale}`, true);
  });
}

// A delivery agent takes the same path (the page only asks "customer or not"); the audit session has no agent to sign in.
for (const auth of ['customer', 'shop', 'workshop', 'admin'] as const)
  test(`the "stop these messages" link of the email reaches the switch: ${auth}`, async ({ page }) => {
    const { switched } = await customer(page, 'en', auth);
    await page.goto('/account/alerts');
    const box = page.getByRole('checkbox', { name: 'Ask me for a review' });
    await expect(box).toBeChecked({ timeout: 20_000 });
    await box.click();
    await expect(page.getByRole('status').getByText('Saved.')).toBeVisible();
    expect(switched).toEqual([{ enabled: false }]);
    await clean(page, 'main');
    if (auth === 'shop') await shot(page, 'stop-shop-en');
  });

for (const locale of ['en', 'hi'] as const)
  test(`a workshop with two reviews is not called new, and stays above a one-star one (${locale})`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await visitor(page);
    const cards = page.locator('[data-home-section=workshops] article');
    await expect(async () => {
      await page.goto(localised('/', locale));
      await expect(cards).toHaveCount(2, { timeout: 1000 });
    }).toPass({ timeout: 90_000, intervals: [2000] });
    await expect(cards.first()).toContainText(locale === 'hi' ? '2 रिव्यू' : '2 reviews');
    await expect(cards.first()).not.toContainText(locale === 'hi' ? 'MechDost पर नई' : 'New on MechDost');
    await expect(cards.last()).toContainText('1.0');
  });

test('signed out, the sign-in link comes back to the form', async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => route.abort());
  await page.goto(`/orders/${CODE}?review=email&utm_source=email`);
  const link = page.locator('main a[href*="/login?next="]');
  await expect(link).toHaveAttribute(
    'href',
    `/login?next=${encodeURIComponent(`/orders/${CODE}?review=email`)}`,
    { timeout: 20_000 },
  );
});
