/**
 * The server-side half of the mocked audit API (batch 2c, 2026-11-16).
 *
 * The browser's calls to the API origin are answered by `page.route` (`mock-api.ts`), but the Next server also
 * fetches from `NEXT_PUBLIC_API_URL` while it renders (catalogue pages, product pages, a workshop's page) and while
 * it prefetches a link's page (`?_rsc=`). No browser is in that path, so without an answer the fetch ends in
 * ECONNREFUSED and the page answers 500, which the audit then reported ~700 times as a console error.
 *
 * This module answers those requests from the same typed fixtures (`audit-products.ts`, `home-fixtures.ts`), parsed
 * with the same shared schemas. It is pure (`serverReply`) so it is unit-tested; `server-mock-setup.ts` puts it on
 * `127.0.0.1:4100` for the run. Anything it does not know is a typed 404, which every server reader treats as
 * "not there" (a product page shows not-found, the layout/company/policy/recommendation/review readers fall back to
 * their built-in text).
 */
import { CataloguePageSchema, CatalogueProductSchema } from '@mechdost/shared/catalogue';
import { PublicOffersDto } from '@mechdost/shared/coupon-api';
import { NearbyWorkshopsDto, PublicWorkshopDto } from '@mechdost/shared/service-api';
import { ServiceTypesDto } from '@mechdost/shared/service-types';
import { seedPublicServiceTypes } from '@mechdost/shared/service-types-seed';
import {
  AUDIT_PRODUCT_COUNT,
  AUDIT_PICTURES_QUERY,
  auditCard,
  auditPictureCard,
  auditIndex,
  auditProduct,
  type AuditLocale,
} from './audit-products.ts';
import { workshop } from './home-fixtures.ts';
import {
  AUDIT_SIZES,
  AUDIT_SIZES_SLUG,
  auditHistory,
  SHAPE_OF,
  WHOLE_SLUGS,
  wholeHistory,
} from './price-history-fixtures.ts';

export interface ServerReply {
  status: number;
  body: unknown;
}

const WORKSHOP_SLUG = /^home-garage-(\d+)$/;
/** One page of the catalogue: enough cards to fill a row of every layout, no next page. */
const PAGE_CARDS = 12;

const localeOf = (query: URLSearchParams): AuditLocale => (query.get('locale') === 'hi' ? 'hi' : 'en');
const notFound = (code: string): ServerReply => ({
  status: 404,
  body: { error: { code, message: code } },
});

const auditOffer = (locale: AuditLocale) => ({
  id: '0190b000-0000-7000-8000-000000000001',
  code: 'AUDIT10',
  title: locale === 'hi' ? 'त्योहार ऑफ़र' : 'Festival offer',
  terms: null,
  kind: 'percent',
  value: 1000,
  minSubtotalPaise: 50_000,
  maxDiscountPaise: 20_000,
  endsAt: null,
  firstOrderOnly: false,
  automatic: false,
  categoryName: null,
  funder: 'mechdost',
  shopName: null,
});

/** 11:59 pm in India, `days` from today: a real date, so the mock never runs out. */
export const endOfIstDay = (days: number, now = Date.now()): string => {
  const ist = 330 * 60_000;
  const day = Math.floor((now + ist) / 86_400_000) + days;
  return new Date((day + 1) * 86_400_000 - ist - 1).toISOString();
};

/** The first order offer as staff run it (founder 2026-12-25): the home block, the cart's line, `/raipur` and `/offers`. */
export const launchOffer = (locale: AuditLocale) => ({
  id: '01790000-0000-7000-8000-000000000001',
  code: null,
  title: locale === 'hi' ? 'लॉन्च ऑफ़र' : 'Launch offer',
  terms:
    locale === 'hi'
      ? 'पहला ऑर्डर यानी इसी अकाउंट से इससे पहले कोई ऑर्डर नहीं हुआ। रद्द हुआ ऑर्डर नहीं गिना जाता। मैकेनिक दाम पर बचत कम हो सकती है। यह किसी दूसरे ऑफ़र के साथ नहीं जुड़ता।'
      : 'A first order means no earlier order on the same account. A cancelled order does not count. With mechanic prices the saving can be lower. It does not add up with another offer.',
  kind: 'flat',
  value: 10_000,
  minSubtotalPaise: 200_000,
  maxDiscountPaise: null,
  endsAt: endOfIstDay(10),
  firstOrderOnly: true,
  automatic: true,
  categoryName: null,
  funder: 'mechdost',
  shopName: null,
});

export function serverReply(method: string, pathname: string, query: URLSearchParams): ServerReply {
  if (method !== 'GET')
    return { status: 405, body: { error: { code: 'METHOD_NOT_ALLOWED', message: method } } };
  const path = pathname.replace(/^\/v1/, '');
  const locale = localeOf(query);

  // Roadside is on in the launch city (spec 22 "Where it shows"): the header item, SOS tab, home band and footer link.
  // The Mechanic Network is open for the member rows (Learn, Jobs, Saved): the server guard would 404 otherwise.
  if (path === '/ustaad-access') return { status: 200, body: { access: 'open' } };

  // Two offers and the starting list of workshop services (2026-12-24, for the Hindi crawl): without them `/offers` showed
  // "could not load" and a service's page was not found.
  if (path === '/offers')
    return {
      status: 200,
      body: PublicOffersDto.parse({ offers: [launchOffer(locale), auditOffer(locale)] }),
    };
  if (path === '/service-types')
    return {
      status: 200,
      body: ServiceTypesDto.parse({ services: seedPublicServiceTypes(locale), buttonShine: true }),
    };

  if (path === '/roadside/city') return { status: 200, body: { enabled: true, alwaysOpen: true } };

  if (path === '/catalogue/products') {
    // `/shop?q=audit-pictures` (row API-SHOP-PICTURES, 2026-12-02): every other card has a photo and the categories
    // vary, so a list mixes pictures with placeholders of several icons. The home page draws products with a photo only
    // (`home-range.ts`), so its question gets them too (2026-12-24). Other searches keep photo-less cards.
    const home = query.get('available') === 'true' && query.get('limit') === '48';
    const pictures = home || query.get('q') === AUDIT_PICTURES_QUERY;
    const body = {
      place: { cityCode: 'RPR', pincode: null, pincodeKnown: null },
      items: Array.from({ length: Math.min(PAGE_CARDS, AUDIT_PRODUCT_COUNT) }, (_, i) =>
        pictures ? auditPictureCard(i, locale) : auditCard(i, locale),
      ),
      nextCursor: null,
    };
    return { status: 200, body: CataloguePageSchema.parse(body) };
  }

  // Price history (founder 2026-12-15): a shape per audit product, and one product of three sizes.
  const history = /^\/catalogue\/products\/([^/]+)\/price-history$/.exec(path);
  if (history) {
    const slug = decodeURIComponent(history[1] ?? '');
    const sku = query.get('sku') ?? '';
    if (WHOLE_SLUGS.includes(slug))
      return sku === 'AUDIT-1' ? { status: 200, body: wholeHistory(slug) } : notFound('NOT_FOUND');
    if (slug === AUDIT_SIZES_SLUG) {
      const size = AUDIT_SIZES.find((s) => s.sku === sku);
      return size
        ? {
            status: 200,
            body: auditHistory(size.shape, size.pricePaise + (size.historyLiveOffsetPaise ?? 0)),
          }
        : notFound('NOT_FOUND');
    }
    const i = auditIndex(slug);
    return i === null || sku !== `AUDIT-${String(i + 1)}`
      ? notFound('NOT_FOUND')
      : { status: 200, body: auditHistory(SHAPE_OF(i), 89_900 + i * 100) };
  }

  const product = /^\/catalogue\/products\/([^/]+)$/.exec(path);
  if (product) {
    const slug = decodeURIComponent(product[1] ?? '');
    if (slug === AUDIT_SIZES_SLUG) {
      const base = auditProduct(0, locale);
      return {
        status: 200,
        body: CatalogueProductSchema.parse({
          ...base,
          slug,
          sizeCount: AUDIT_SIZES.length,
          mrpVaries: true,
          variants: AUDIT_SIZES.map((s) => ({
            sku: s.sku,
            label: s.label,
            options: {},
            mrpPaise: s.mrpPaise,
            netQuantity: null,
            offer: {
              ...(base.variants[0]?.offer ?? {}),
              sku: s.sku,
              pricePaise: s.pricePaise,
              mrpPaise: s.mrpPaise,
            },
          })),
        }),
      };
    }
    if (WHOLE_SLUGS.includes(slug)) {
      const base = auditProduct(0, locale);
      return {
        status: 200,
        body: CatalogueProductSchema.parse({
          ...base,
          slug,
          // The 1-day line (decision 2026-12-15): the offer is deliverable the next day in selected PINs of this city.
          variants: base.variants.map((v) => ({
            ...v,
            offer: v.offer ? { ...v.offer, oneDayCity: locale === 'hi' ? 'रायपुर' : 'Raipur' } : v.offer,
          })),
        }),
      };
    }
    const i = auditIndex(slug);
    return i === null
      ? notFound('NOT_FOUND')
      : { status: 200, body: CatalogueProductSchema.parse(auditProduct(i, locale)) };
  }

  // The city's workshops, for the strip on the home page (2026-12-24).
  if (path === '/workshops') {
    const workshops = [1, 2, 3].map((n) => workshop(n, { locale, state: {} }));
    return {
      status: 200,
      body: NearbyWorkshopsDto.parse({ origin: { lat: 21.2514, lng: 81.6296 }, workshops }),
    };
  }

  const shop = /^\/workshops\/([^/]+)$/.exec(path);
  if (shop) {
    const slug = decodeURIComponent(shop[1] ?? '');
    const n = Number(WORKSHOP_SLUG.exec(slug)?.[1]);
    if (!Number.isInteger(n) || n < 1) return notFound('NOT_FOUND');
    return { status: 200, body: PublicWorkshopDto.parse(workshop(n, { locale, state: {} })) };
  }

  return notFound('NOT_MOCKED');
}
