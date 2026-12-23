/**
 * Honest counts on the website (growth item 10; spec 02 "Honest counts"): the line is the API's number or nothing at all (null, a failed
 * or an odd answer, the browser demo), natural words in both languages with no urgency, and `proof_line_shown` once per page view.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTranslator } from 'next-intl';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';

const say = (locale: 'en' | 'hi') =>
  createTranslator({ locale, messages: locale === 'hi' ? hi : en }) as unknown as (
    key: string,
    values: Record<string, string | number>,
  ) => string;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.useRealTimers();
});

describe('the words', () => {
  it('say what was counted, where and when', () => {
    expect(say('en')('home.hero.ordersDelivered', { count: 1240, city: 'Raipur' })).toBe(
      '1,240 orders delivered in Raipur this month',
    );
    expect(say('hi')('home.hero.ordersDelivered', { count: 24, city: 'रायपुर' })).toBe(
      'इस महीने रायपुर में 24 ऑर्डर पहुँचाए गए',
    );
    expect(say('en')('catalogue.boughtBy', { count: 12 })).toBe('Bought by 12 customers in the last 90 days');
    expect(say('hi')('catalogue.boughtBy', { count: 12 })).toBe('पिछले 90 दिनों में 12 ग्राहकों ने ख़रीदा');
  });

  it('one or two reviews are called what they are, not an average', () => {
    expect(say('en')('reviews.api_few', { count: 1, min: 3 })).toBe(
      '1 review so far. We show an average once there are at least 3.',
    );
    expect(say('hi')('reviews.api_few', { count: 2, min: 3 })).toBe(
      'अभी तक 2 रिव्यू। कम से कम 3 रिव्यू होने पर औसत दिखाते हैं।',
    );
  });

  it('the request asks for an honest review: no reward, no hurry, no request for a good one, no tick', () => {
    const texts = [en, hi].flatMap((m) => [
      ...Object.values(m.notify.review_order),
      ...Object.values(m.notify.review_service),
      m.home.hero.ordersDelivered,
      m.catalogue.boughtBy,
      m.alerts.reviewHelp,
      m.alerts.reviewOn,
    ]);
    for (const text of texts)
      expect(text).not.toMatch(
        /coin|reward|gift|discount|₹|5[- ]star|hurry|last chance|right now|viewing|[✓✔!]|कॉइन|इनाम|छूट|जल्दी/i,
      );
  });
});

describe('a workshop without an average', () => {
  it('never gets a made-up 0.0 on a map', () => {
    for (const f of ['workshop-profile-api.tsx', 'workshop-finder-api.tsx']) {
      const code = readFileSync(join(__dirname, '..', 'src', 'components', 'workshops', f), 'utf8');
      expect(code, f).toMatch(/rating: \w+\.ratingAvg \?\? undefined/);
      expect(code, f).not.toMatch(/ratingAvg \?\? 0/);
    }
  });
});

describe('workshops in order', () => {
  it('uses the real average, so a hidden five-star one stays above a shown one-star one', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.test');
    vi.doMock('server-only', () => ({}));
    const place = (
      slug: string,
      ratingAvg: number | null,
      ratingCount: number,
      sortRating?: number | null,
    ) => ({
      id: slug,
      slug,
      name: slug,
      area: 'Tatibandh',
      address: 'GE Road',
      pincode: '492099',
      lat: 21.25,
      lng: 81.6,
      distanceKm: 1,
      vehicleTypes: ['2W'],
      evBasic: false,
      pickup: false,
      hours: { open: '09:00', close: '19:00', days: [1] },
      ratingAvg,
      ratingCount,
      ...(sortRating === undefined ? {} : { sortRating }),
      gstRegistered: false,
      home: null,
      services: [],
      verifiedSinceYear: null,
    });
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            origin: { lat: 21.25, lng: 81.6 },
            workshops: [
              place('none', null, 0, null),
              place('three-times-one-star', 1, 3, 1),
              place('twice-five-stars', null, 2, 5),
              // An API older than the website sends no `sortRating`.
              place('old-answer', 4, 8),
            ],
          }),
          { headers: { 'content-type': 'application/json' } },
        ),
      ),
    );
    const { fetchTopWorkshops } = await import('../src/lib/workshops-api-source');
    expect((await fetchTopWorkshops('en', 4))?.map((w) => w.slug)).toEqual([
      'twice-five-stars',
      'old-answer',
      'three-times-one-star',
      'none',
    ]);
  });

  it('one or two reviews are said as a number of reviews', () => {
    expect(say('en')('finder.reviewsOnly', { count: 1 })).toBe('1 review');
    expect(say('hi')('homeService.reviewsOnly', { count: 2 })).toBe('2 रिव्यू');
  });
});

describe('publishedOrdersDelivered', () => {
  async function read(mode: 'api' | 'demo', answer: () => Promise<Response>) {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.test');
    vi.stubEnv('NEXT_PUBLIC_DATA_MODE', mode);
    vi.doMock('server-only', () => ({}));
    const call = vi.fn<typeof fetch>(answer);
    vi.stubGlobal('fetch', call);
    const { publishedOrdersDelivered } = await import('../src/lib/site-config-content');
    return { got: await publishedOrdersDelivered('en'), call };
  }
  const json =
    (body: unknown, status = 200) =>
    () =>
      Promise.resolve(
        new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }),
      );

  it('passes on the count and follows the catalogue tag, so the off switch and deliveries refresh it', async () => {
    const { got, call } = await read('api', json({ ordersThisMonth: { count: 20, city: 'Raipur' } }));
    expect(got).toEqual({ count: 20, city: 'Raipur' });
    const [url, init] = call.mock.calls[0]!;
    expect(url).toBe('https://api.example.test/v1/site/social-proof?city=RPR&locale=en');
    expect((init as { next: { tags: string[] } }).next.tags).toEqual(['catalogue']);
  });

  it.each([
    ['below the minimum or switched off', 'api', json({ ordersThisMonth: null })],
    ['an odd answer', 'api', json({ ordersThisMonth: { count: 0, city: 'Raipur' } })],
    ['a failed answer', 'api', json({}, 503)],
    ['no answer', 'api', () => Promise.reject(new TypeError('down'))],
    ['the browser demo', 'demo', json({ ordersThisMonth: { count: 99, city: 'Raipur' } })],
  ] as const)('is nothing for %s', async (_what, mode, answer) => {
    expect((await read(mode, answer)).got).toBeNull();
  });
});

describe('proof_line_shown', () => {
  it('is sent once per page view and line, only when the line is on screen, without the number', async () => {
    vi.useFakeTimers();
    const track = vi.fn();
    vi.doMock('../src/lib/analytics', () => ({ track }));
    const line = (name: string) => ({ getAttribute: () => name });
    const page = [line('bought_by'), line('something_else')];
    vi.stubGlobal('document', { querySelectorAll: () => page });
    vi.stubGlobal('window', { setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms) });
    const watched = new Set<unknown>();
    let report: (entries: { isIntersecting: boolean; target: unknown }[]) => void = () => undefined;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: typeof report) {
          report = cb;
        }
        observe = (el: unknown) => watched.add(el);
        unobserve = (el: unknown) => watched.delete(el);
        disconnect = () => {
          watched.clear();
        };
      },
    );
    const { watchProofLines } = await import('../src/lib/proof-lines');
    watchProofLines();
    report([{ isIntersecting: false, target: page[0] }]);
    expect(track).not.toHaveBeenCalled();
    report(page.map((target) => ({ isIntersecting: true, target })));
    // The second look finds the same line again and does not count it twice.
    vi.runAllTimers();
    expect(watched.has(page[0])).toBe(false);
    expect(track.mock.calls).toEqual([['proof_line_shown', { line: 'bought_by', surface: 'product' }]]);
  });
});
