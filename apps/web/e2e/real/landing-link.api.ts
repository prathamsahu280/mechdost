/**
 * The link a visitor came through, on the build customers get (links report, 2026-12-24): nothing is sent or kept before the
 * privacy choice; "Allow analytics" sends the page on screen once, with the link; "Essential only" sends and keeps nothing.
 * Not opened with `open` (`open.ts`): that visitor has answered the privacy question, and this one has not.
 */
import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import { CLIENT_EVENT_SCHEMAS } from '@mechdost/shared/analytics';
import { AUDIT_API_ORIGIN } from '../state-audit/api-mode/session.ts';
import { listenTo } from './open.ts';

const POSTER = '/hi/shop?category=batteries&utm_source=poster&utm_medium=qr&utm_campaign=battery';
/** The transport sends every five seconds, and once more when the page is left. */
const PAST_A_BATCH = 6_500;

interface Sent {
  event: string;
  props: Record<string, unknown>;
}
/** Everything the browser sends to `POST /v1/events`; the rest of the API is the audit's pretend one. */
async function listen(page: Page): Promise<Sent[]> {
  const sent: Sent[] = [];
  await page.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => route.abort());
  await page.route(`${AUDIT_API_ORIGIN}/v1/events`, async (route) => {
    if (route.request().method() === 'POST') {
      const { events } = route.request().postDataJSON() as { events: Sent[] };
      for (const e of events) {
        const schema = CLIENT_EVENT_SCHEMAS[e.event as keyof typeof CLIENT_EVENT_SCHEMAS];
        expect(schema.safeParse(e.props).success, e.event).toBe(true);
        sent.push(e);
      }
    }
    await route.fulfill({
      status: 202,
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      json: { stored: 0, rejected: 0 },
    });
  });
  return sent;
}
/** `listen` to the test's page or to one of its own; a crash or a missing text on any of them fails the test. */
const test = base.extend<{ hear: (own?: Page) => Promise<Sent[]> }>({
  hear: async ({ page }, use) => {
    const heard: ReturnType<typeof listenTo>[] = [];
    await use((own = page) => {
      heard.push(listenTo(own));
      return listen(own);
    });
    expect(heard.flatMap(({ crashes, missing }) => [...crashes, ...missing])).toEqual([]);
  },
});
const tagged = (sent: Sent[]) => sent.filter((e) => e.event === 'page_view' && 'utmSource' in e.props);
const banner = (page: Page) => page.getByTestId('consent-banner');
const allow = (page: Page) => banner(page).getByRole('button').first().click();
const essential = (page: Page) => banner(page).getByRole('button').nth(1).click();

/** All the site keeps on this device: cookies, local and session storage, as `where:name` → value. */
async function kept(page: Page, context: BrowserContext): Promise<Record<string, string>> {
  const storage = await page.evaluate(() => {
    const all = (where: string, s: Storage) =>
      Object.keys(s).map((k) => [`${where}:${k}`, s.getItem(k) ?? ''] as const);
    return [...all('local', window.localStorage), ...all('session', window.sessionStorage)];
  });
  const cookies = (await context.cookies()).map((c) => [`cookie:${c.name}`, c.value] as const);
  return Object.fromEntries([...storage, ...cookies]);
}
/** What the site needs to work: the language of the address. Nothing about where the visitor came from or what they did. */
const ESSENTIAL = ['cookie:NEXT_LOCALE'];
function nothingAboutTheVisit(all: Record<string, string>, also: readonly string[] = []) {
  expect(Object.keys(all).filter((k) => ![...ESSENTIAL, ...also].includes(k))).toEqual([]);
  expect(JSON.stringify(all)).not.toMatch(/utm_|poster|page_view/u);
}

test('Allow on a tagged landing: one page view with the link, also after a reload before the answer', async ({
  page,
  context,
  hear,
}) => {
  const sent = await hear();
  await page.goto(POSTER);
  await expect(banner(page)).toBeVisible();
  await page.waitForTimeout(PAST_A_BATCH);
  expect(sent).toEqual([]);
  nothingAboutTheVisit(await kept(page, context));
  await page.reload();
  await expect(banner(page)).toBeVisible();

  await allow(page);
  await expect.poll(() => tagged(sent).length, { timeout: 10_000 }).toBe(1);
  expect(tagged(sent)[0]?.props).toMatchObject({
    path: '/shop',
    locale: 'hi',
    srcGroup: 'campaign',
    utmSource: 'poster',
    utmMedium: 'qr',
    utmCampaign: 'battery',
  });
  expect(sent.filter((e) => e.event === 'page_view')).toHaveLength(1);
  expect((await kept(page, context))['local:mechdost-first-touch']).toContain('"ftCampaign":"battery"');

  // The choice confirmed again, and the next page: still one visit through the poster.
  await page.getByRole('contentinfo').locator('[data-track="footer_privacy_choices"]').click();
  await allow(page);
  await page.locator('main a[href^="/hi/shop/"]').first().click();
  await expect(page).toHaveURL(/\/hi\/shop\/[^?]+$/u);
  await expect
    .poll(() => sent.filter((e) => e.event === 'page_view').length, { timeout: 10_000 })
    .toBeGreaterThanOrEqual(2);
  await page.waitForTimeout(PAST_A_BATCH);
  expect(tagged(sent)).toHaveLength(1);
});

test('"Essential only" on a tagged landing: no request and nothing kept but the choice', async ({
  page,
  context,
  hear,
}) => {
  const sent = await hear();
  await page.goto(POSTER);
  await essential(page);
  await expect(banner(page)).toBeHidden();
  await page.locator('main a[href^="/hi/shop/"]').first().click();
  await expect(page).toHaveURL(/\/hi\/shop\/[^?]+$/u);
  await page.waitForTimeout(PAST_A_BATCH);
  // The answer itself, and what the product page keeps for the visitor: recently viewed, and the place in the list for Back.
  nothingAboutTheVisit(await kept(page, context), [
    'local:mechdost-consent',
    'local:mechdost-recent',
    'session:mechdost-list-place:/hi/shop?category=batteries',
  ]);
  // Leaving the page flushes whatever is waiting: nothing is.
  await page.goto('/hi/cart');
  await page.waitForTimeout(1_000);
  expect(sent).toEqual([]);
});

test('no page our posters and QR codes open keeps anything before the answer', async ({
  browser,
  baseURL,
  hear,
}) => {
  test.setTimeout(180_000);
  for (const path of [
    '/',
    '/raipur',
    '/shop',
    '/hi/shop?category=batteries&segment=truck_bus',
    '/partners/apply/mechanic',
    '/partners/apply/garage',
    '/partners/apply/seller',
    '/hi/partners',
    '/ustaad',
    '/quotes/new',
    '/hi/roadside',
  ]) {
    const context = await browser.newContext({ baseURL: baseURL ?? '' });
    const page = await context.newPage();
    const sent = await hear(page);
    await page.goto(
      `${path}${path.includes('?') ? '&' : '?'}utm_source=poster&utm_medium=qr&utm_campaign=x1`,
    );
    await expect(banner(page), path).toBeVisible();
    await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => undefined);
    await test.step(path, async () => {
      nothingAboutTheVisit(await kept(page, context));
    });
    expect(sent, path).toEqual([]);
    await context.close();
  }
});

test('the website QR code on a phone set to Hindi: the language redirect keeps the link', async ({
  browser,
  baseURL,
  hear,
}) => {
  const context = await browser.newContext({ locale: 'hi-IN', baseURL: baseURL ?? '' });
  const page = await context.newPage();
  const sent = await hear(page);
  await page.goto('/?utm_source=qr&utm_campaign=site');
  await expect(page).toHaveURL(/\/hi\?utm_source=qr&utm_campaign=site$/u);
  await allow(page);
  await expect.poll(() => tagged(sent).length, { timeout: 10_000 }).toBe(1);
  expect(tagged(sent)[0]?.props).toMatchObject({ path: '/', utmSource: 'qr', utmCampaign: 'site' });
  expect(tagged(sent)[0]?.props).not.toHaveProperty('utmMedium');
  await context.close();
});
