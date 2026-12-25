/**
 * Playwright `globalSetup` of `playwright.checkout.config.ts`: the API as the Next server sees it (`server-mock.ts`), plus
 * the public offers list with a switch, so a test can run the first order offer the way an admin does in Admin -> Coupons:
 * `PUT <api origin>/__first-order-offer` with an `OfferSwitch` as JSON. The company details, the published texts and the home layout have switches of their own.
 */
import { createServer } from 'node:http';
import { PublicOffersDto, type PublicOffer } from '@mechdost/shared/coupon-api';
import { DEFAULT_HOME_LAYOUT, type MapMode } from '@mechdost/shared/site-layout';
import { launchOffer, serverReply } from '../state-audit/api-mode/server-mock.ts';
import { AUDIT_API_ORIGIN } from '../state-audit/api-mode/session.ts';

export const SWITCH_URL = `${AUDIT_API_ORIGIN}/__first-order-offer`;
/** What staff saved in Admin -> Settings -> Company details: `PUT` the filled fields as JSON. */
export const COMPANY_URL = `${AUDIT_API_ORIGIN}/__company`;
/** The map view staff saved in Admin -> Home layout: `PUT` `{ mapDefault }`; `{}` = nothing saved. */
export const LAYOUT_URL = `${AUDIT_API_ORIGIN}/__layout`;
/** The numbers of Admin -> Settings that public texts quote: `PUT` `{ acceptMinutes, bulkMinUnits }`; `{}` = an API without them. */
export const PROMISES_URL = `${AUDIT_API_ORIGIN}/__promises`;
/** What staff published in Admin -> Site content: `PUT` a `PublishedTexts` as JSON. */
export const CONTENT_URL = `${AUDIT_API_ORIGIN}/__content`;
export type PublishedTexts = Partial<Record<'en' | 'hi', Record<string, string>>>;

export interface OfferSwitch {
  on: boolean;
  /** ISO; null = no end. */
  endsAt?: string | null;
  /** The longest names the coupon form takes. */
  longNames?: boolean;
  /** Numbers as wide as they get. */
  bigNumbers?: boolean;
  /** Other numbers than the usual ones of these tests. */
  amountPaise?: number;
  minimumPaise?: number;
  /** Where staff show it (Admin -> Settings, Catalogue); everywhere when left out. */
  spots?: { shop: boolean; cart: boolean };
}

export const LONG_NAME = {
  en: 'Launch offer for everybody who orders oils, batteries, tyres and parts from us',
  hi: 'लॉन्च ऑफ़र: ऑयल, बैटरी, टायर और पार्ट्स पहली बार मँगवाने वाले हर ग्राहक के लिए, रायपुर में',
} as const;

const offer = (locale: 'en' | 'hi', o: OfferSwitch): PublicOffer => ({
  ...(launchOffer(locale) as PublicOffer),
  ...(o.longNames ? { title: LONG_NAME[locale] } : {}),
  // Not the default amounts: the pages must print the admin's numbers.
  value: o.amountPaise ?? (o.bigNumbers ? 9_999_950 : 15_000),
  minSubtotalPaise: o.minimumPaise ?? (o.bigNumbers ? 999_999_950 : 250_000),
  endsAt: o.endsAt ?? null,
});

export default async function setup(): Promise<() => Promise<void>> {
  let now: OfferSwitch = { on: false };
  let company: Record<string, string> = {};
  let content: PublishedTexts = {};
  let layout: { mapDefault?: MapMode } = {};
  let promises: { acceptMinutes?: number; bulkMinUnits?: number } = {};
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', AUDIT_API_ORIGIN);
    if (url.pathname.startsWith('/__')) {
      req.on('data', (chunk: Buffer) => {
        if (url.pathname === '/__company') company = JSON.parse(chunk.toString()) as Record<string, string>;
        else if (url.pathname === '/__content') content = JSON.parse(chunk.toString()) as PublishedTexts;
        else if (url.pathname === '/__layout') layout = JSON.parse(chunk.toString()) as typeof layout;
        else if (url.pathname === '/__promises') promises = JSON.parse(chunk.toString()) as typeof promises;
        else now = JSON.parse(chunk.toString()) as OfferSwitch;
      });
      req.on('end', () => res.writeHead(204).end());
      return;
    }
    const locale = url.searchParams.get('locale') === 'hi' ? 'hi' : 'en';
    // Like the API: an offer that is over is not listed.
    const running = now.on && (!now.endsAt || Date.parse(now.endsAt) > Date.now());
    const reply =
      url.pathname === '/v1/offers'
        ? {
            status: 200,
            body: PublicOffersDto.parse({
              offers: running ? [offer(locale, now)] : [],
              spots: now.spots ?? { shop: true, cart: true },
            }),
          }
        : url.pathname === '/v1/company'
          ? { status: 200, body: { company } }
          : url.pathname === '/v1/site/social-proof' && promises.acceptMinutes
            ? { status: 200, body: { ordersThisMonth: null, ...promises } }
            : url.pathname === '/v1/content'
              ? { status: 200, body: { content: content[locale] ?? {} } }
              : url.pathname === '/v1/site/home-layout' && layout.mapDefault
                ? { status: 200, body: { layout: { ...DEFAULT_HOME_LAYOUT, ...layout } } }
                : serverReply(req.method ?? 'GET', url.pathname, url.searchParams);
    res.writeHead(reply.status, {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': '*',
    });
    res.end(JSON.stringify(reply.body));
  });
  const origin = new URL(AUDIT_API_ORIGIN);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(Number(origin.port), origin.hostname, resolve);
  });
  return () =>
    new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
      server.closeAllConnections();
    });
}
