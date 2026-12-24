/**
 * The API answers the Next server reads for `review-request.api.ts`: the audit mock, with one product that has enough reviews and
 * customers (`audit-product-0`), one that has two reviews (`audit-product-4`), and a month with 24 delivered orders.
 */
import { createServer } from 'node:http';
import type { FullConfig } from '@playwright/test';
import { renewPages } from './renew-pages.ts';
import { serverReply } from '../state-audit/api-mode/server-mock.ts';
import { AUDIT_API_ORIGIN } from '../state-audit/api-mode/session.ts';
import { workshop } from '../state-audit/api-mode/home-fixtures.ts';

export const ENOUGH = 'audit-product-0';
export const FEW = 'audit-product-4';

const review = (id: number, rating: number, body: string | null, author: string) => ({
  id: `r${String(id)}`,
  rating,
  body,
  author,
  createdAt: `2026-12-${String(20 - id)}T06:30:00.000Z`,
});
const REVIEWS = [
  review(1, 5, 'Smooth gear shifts after the change. Delivered the same day.', 'Ravi S.'),
  review(2, 3, 'Good oil, but the box was dented when it came.', 'Asha V.'),
  review(3, 4, null, 'Imran K.'),
];

function reply(pathname: string, query: URLSearchParams) {
  const base = serverReply('GET', pathname, query);
  // Two workshops: three reviews of one star, and two reviews (no average yet: "too early to tell", in the middle).
  if (pathname === '/v1/workshops') {
    const c = { locale: query.get('locale') === 'hi' ? ('hi' as const) : ('en' as const), state: {} };
    return {
      status: 200,
      body: {
        origin: { lat: 21.25, lng: 81.63 },
        workshops: [
          workshop(1, c, { ratingAvg: 1, ratingCount: 3 }),
          workshop(2, c, { ratingAvg: null, ratingCount: 2 }),
        ],
      },
    };
  }
  if (pathname === '/v1/site/social-proof')
    return {
      status: 200,
      body: { ordersThisMonth: { count: 24, city: query.get('locale') === 'hi' ? 'रायपुर' : 'Raipur' } },
    };
  if (pathname === `/v1/catalogue/products/${ENOUGH}`)
    return { status: 200, body: { ...(base.body as object), rating: { avg: 4, count: 3 }, boughtBy: 14 } };
  if (pathname === `/v1/reviews/product/${ENOUGH}`)
    return {
      status: 200,
      body: {
        summary: { avg: 4, count: 3, distribution: [1, 1, 1, 0, 0] },
        reviews: REVIEWS,
        nextCursor: null,
      },
    };
  if (pathname === `/v1/reviews/product/${FEW}`)
    return {
      status: 200,
      body: {
        summary: { avg: null, count: 2, distribution: [1, 0, 1, 0, 0] },
        reviews: REVIEWS.slice(0, 2),
        nextCursor: null,
      },
    };
  return base;
}

export default async function setup(config: FullConfig): Promise<() => Promise<void>> {
  const origin = new URL(AUDIT_API_ORIGIN);
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', AUDIT_API_ORIGIN);
    const r = reply(url.pathname, url.searchParams);
    res.writeHead(r.status, {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': '*',
    });
    res.end(JSON.stringify(r.body));
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(Number(origin.port), origin.hostname, resolve);
  });
  // Another suite may have left the same products in the build folder, without their buyers.
  await renewPages(config);
  return () =>
    new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
      server.closeAllConnections();
    });
}
