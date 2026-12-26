/** What the browser tests of the first order offer share: the coupon's switch, a first visit, the days of India. */
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { CONSENT_NOTICE_VERSION } from '@mechdost/shared/privacy';
import { SWITCH_URL, type OfferSwitch } from './offer-server.ts';

/** As a first visit: a language chosen on the visit before would answer `/raipur` in Hindi. */
export async function open(page: Page, path: string) {
  await page.context().clearCookies();
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}
/** A visitor who has answered the privacy question, so no sheet lies over the page. */
export const answered = (page: Page, theme?: 'light' | 'dark') =>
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
export async function refresh(request: APIRequestContext) {
  const told = await request.post('/api/revalidate', {
    headers: { 'x-revalidate-secret': process.env.REVALIDATE_SECRET ?? '' },
    data: { tags: ['catalogue'] },
  });
  expect(told.status()).toBe(200);
}
/** What a press on Resume, Pause or Save does. */
export async function turn(request: APIRequestContext, to: OfferSwitch) {
  expect((await request.put(SWITCH_URL, { data: to })).status()).toBe(204);
  await refresh(request);
}
/** 11:59 pm in India, `days` from today, as the coupon form stores it. */
export const lastMinute = (days: number) => {
  const ist = 330 * 60_000;
  return new Date((Math.floor((Date.now() + ist) / 86_400_000) + days + 1) * 86_400_000 - ist - 1);
};
export const dayOf = (date: Date, locale: 'en' | 'hi') =>
  new Intl.DateTimeFormat(locale === 'hi' ? 'hi-IN' : 'en-IN', {
    day: 'numeric',
    month: 'long',
    timeZone: 'Asia/Kolkata',
  }).format(date);
