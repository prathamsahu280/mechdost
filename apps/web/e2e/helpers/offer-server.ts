/**
 * Playwright `globalSetup` of `playwright.checkout.config.ts`: the API as the Next server sees it (`server-mock.ts`), plus
 * the public offers list with a switch, so a test can turn the first order offer on and off like an admin does in
 * Admin -> Coupons: `PUT <api origin>/__first-order-offer` with `true` or `false`.
 */
import { createServer } from 'node:http';
import { PublicOffersDto, type PublicOffer } from '@mechdost/shared/coupon-api';
import { serverReply } from '../state-audit/api-mode/server-mock.ts';
import { AUDIT_API_ORIGIN } from '../state-audit/api-mode/session.ts';

export const SWITCH_URL = `${AUDIT_API_ORIGIN}/__first-order-offer`;

const offer = (hindi: boolean): PublicOffer => ({
  id: '01790000-0000-7000-8000-000000000001',
  code: null,
  title: hindi ? 'पहले ऑर्डर का ऑफ़र' : 'First order offer',
  terms: null,
  kind: 'flat',
  // Not the default amounts: the page must print the admin's numbers.
  value: 15_000,
  minSubtotalPaise: 250_000,
  maxDiscountPaise: null,
  endsAt: null,
  firstOrderOnly: true,
  automatic: true,
  categoryName: null,
  funder: 'mechdost',
  shopName: null,
});

export default async function setup(): Promise<() => Promise<void>> {
  let on = false;
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', AUDIT_API_ORIGIN);
    if (url.pathname === '/__first-order-offer') {
      req.on('data', (chunk: Buffer) => {
        on = chunk.toString() === 'true';
      });
      req.on('end', () => res.writeHead(204).end());
      return;
    }
    const reply =
      url.pathname === '/v1/offers'
        ? {
            status: 200,
            body: PublicOffersDto.parse({
              offers: on ? [offer(url.searchParams.get('locale') === 'hi')] : [],
            }),
          }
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
