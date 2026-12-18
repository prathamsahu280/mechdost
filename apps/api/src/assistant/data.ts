import {
  NotFoundError,
  assistantDeliveryFacts,
  findNearbyWorkshops,
  findProductsByPartNumbers,
  getCatalogueProduct,
  getPublishedPolicy,
  listCatalogue,
  listVehicleIndex,
  listMyOrders,
  listMyServiceRequests,
  type Tx,
} from '@mechdost/db/repo';
import { EMAIL_SUPPORT_PHONE } from '@mechdost/shared/email-layout';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import type { PolicyKey } from '@mechdost/shared/policy';
import { TtlCache } from '../ttl-cache';
import type { VehicleIndexItem } from '@mechdost/shared/vehicle-index';
import { formatPack } from './pack';
import { filterByParts, namedParts } from './part-match';
import { engineOilsFirst, forTwoWheelerClass, isEngineOil } from './vehicle-type';
import { normaliseSpoken } from './part-kind';
import { namedBrands, searchSteps } from './search-words';
import type { AssistantData, PolicyTopic, ProductHit } from './tools';

const rupees = (paise: number | null | undefined) =>
  typeof paise === 'number' ? Math.round(paise / 100) : null;

const POLICY: Record<PolicyTopic, { key: PolicyKey; ns: string }> = {
  returns: { key: 'policy.returns', ns: 'returns' },
  delivery: { key: 'policy.delivery', ns: 'delivery' },
  service: { key: 'policy.service', ns: 'service' },
  privacy: { key: 'policy.privacy', ns: 'privacy' },
  terms: { key: 'policy.terms', ns: 'terms' },
};
/** The claim window the returns page passes to its text (inbox Q25 default). */
const CLAIM_DAYS = '7';

const fill = (text: string) =>
  text
    .replaceAll('{days}', CLAIM_DAYS)
    .replaceAll('{phone}', EMAIL_SUPPORT_PHONE)
    .replaceAll('{company}', 'MechDost')
    .replaceAll('{address}', 'see /policies/company')
    .replaceAll("''", "'");

/** The built-in text of a policy page from the locale files (`<key>Title` / `<key>Body` pairs, page order). */
export function builtInPolicyText(topic: PolicyTopic, locale: 'en' | 'hi') {
  const messages: unknown = locale === 'hi' ? hi : en;
  const root = (messages as { policies?: Record<string, Record<string, unknown>> }).policies ?? {};
  const node = root[POLICY[topic].ns] ?? {};
  const sections: { heading: string; body: string }[] = [];
  for (const [k, v] of Object.entries(node)) {
    if (!k.endsWith('Title') || typeof v !== 'string') continue;
    const body = node[`${k.slice(0, -5)}Body`];
    if (typeof body === 'string') sections.push({ heading: fill(v), body: fill(body) });
  }
  const title = typeof node.title === 'string' ? node.title : topic;
  return sections.length > 0 ? { title, sections } : null;
}

type CatalogueItem = Awaited<ReturnType<typeof listCatalogue>>['items'][number];

/** One catalogue row as the assistant sees it (names, price in whole rupees, pack, slug); read-only. */
function toHit(p: CatalogueItem): ProductHit {
  return {
    name: p.name,
    brand: p.brand.name,
    brandSlug: p.brand.slug,
    category: p.category.name,
    priceRupees: rupees(p.offer?.pricePaise ?? null),
    mrpRupees: rupees(p.offer?.mrpPaise ?? p.mrpFromPaise),
    orderableNow: p.offer !== null,
    fitsVehicleTypes: p.vehicleTypes,
    spec: p.specSummary,
    pack: formatPack(p.offer?.netQuantity ?? null),
    deliveryKind: p.offer?.kind ?? null,
    leadDays: p.offer?.leadDays ?? null,
    leadDaysMin: p.offer?.leadDaysMin ?? null,
    leadDaysMax: p.offer?.leadDaysMax ?? null,
    slug: p.slug,
  };
}

/**
 * The tools' data access over the existing repositories (catalogue search, nearby workshops, the caller's own orders
 * and bookings through the same user-scoped queries the account pages use, published policies). Bounded: 5 rows each.
 */
export function createAssistantData(db: Tx, cityCode: string): AssistantData {
  const data = createRawAssistantData(db, cityCode);
  const search = data.searchProducts.bind(data);
  // A product qualifies only if it is the part the words name; a vehicle name alone never qualifies one (live 2026-12-17).
  return {
    ...data,
    searchProducts: async (input) => {
      const parts = namedParts(input.query);
      const hits = await search({ ...input, query: normaliseSpoken(input.query) });
      return filterByParts(hits, parts);
    },
  };
}

function createRawAssistantData(db: Tx, cityCode: string): AssistantData {
  // The vehicle models change rarely: one read every 10 minutes per process.
  const vehicles = new TtlCache<VehicleIndexItem[]>(10 * 60_000, 1);
  return {
    vehicleIndex: () => vehicles.getOrLoad('all', async () => (await listVehicleIndex(db)).items),
    async searchProducts({ query, vehicle, locale, pincode, vehicleType, twoWheelerClass }) {
      // A chat sentence first as asked, then its product words, then brand + category (founder 2026-12-08: the
      // whole sentence matched nothing). At most 3 queries of 5 rows; the first step with a match wins. When the
      // person named a brand, only that brand's products count as a match (never another brand as a "close match").
      const brands = namedBrands(query);
      const run = async (type: '2W' | '3W' | '4W' | null): Promise<ProductHit[]> => {
        for (const step of searchSteps(query, vehicle)) {
          const page = await listCatalogue(db, {
            cityCode,
            pincode,
            q: step.q,
            brand: step.brand,
            category: step.category,
            // The type is part of the query (GIN index `products_vehicle_types_idx`), so it applies before the 5-row page.
            ...(type ? { vehicleType: type } : {}),
            // An engine-oil question: a wider page, so fork/gear oils and the other class's oils cannot fill it before the right ones are seen.
            limit: isEngineOil(query) ? 20 : 5,
            locale,
          });
          const items =
            brands.length > 0 ? page.items.filter((p) => brands.includes(p.brand.slug)) : page.items;
          const hits = forTwoWheelerClass(engineOilsFirst(items.map(toHit), query), twoWheelerClass).slice(
            0,
            5,
          );
          if (hits.length === 0) continue;
          return hits;
        }
        return [];
      };
      if (!vehicleType) return run(null);
      const typed = await run(vehicleType);
      if (typed.length > 0) return typed;
      // Nothing recorded for this type: only products with NO type recorded (universal oils, tools, accessories) may stand in,
      // never one recorded for another type. The second read happens only here, when the typed one found nothing.
      return (await run(null)).filter((h) => h.fitsVehicleTypes.length === 0);
    },
    // Photo lookup (2026-12-14): products carrying a printed part number or SKU, read by the exact number, never by words.
    async matchPartNumbers({ numbers, skus, locale, pincode }) {
      const found = await findProductsByPartNumbers(db, { numbers, skus });
      const ids = [...new Set(found.map((f) => f.productId))].slice(0, 5);
      if (ids.length === 0) return [];
      const page = await listCatalogue(db, { cityCode, pincode, productIds: ids, limit: 5, locale });
      return page.items.map(toHit);
    },
    async findWorkshops({ pincode, service, locale }) {
      const { workshops } = await findNearbyWorkshops(db, { at: { pincode }, radiusKm: 15, locale });
      const words = (service ?? '')
        .toLowerCase()
        .split(/\s+/u)
        .filter((w) => w.length > 2);
      const ranked = words.length
        ? [...workshops].sort(
            (a, b) =>
              Number(b.services.some((s) => words.some((w) => s.title.toLowerCase().includes(w)))) -
              Number(a.services.some((s) => words.some((w) => s.title.toLowerCase().includes(w)))),
          )
        : workshops;
      return ranked.slice(0, 5).map((w) => ({
        name: w.name,
        area: w.area,
        distanceKm: Math.round(w.distanceKm * 10) / 10,
        rating: w.ratingAvg,
        services: w.services.slice(0, 4).map((s) => ({
          title: s.title,
          fromRupees: Math.round(s.lowPaise / 100),
          toRupees: Math.round(s.highPaise / 100),
        })),
        slug: w.slug,
      }));
    },
    async myOrders(userId) {
      const { orders } = await listMyOrders(db, userId, { limit: 5 });
      return orders.map((o) => ({
        code: o.code,
        placedOn: o.placedAt.toISOString().slice(0, 10),
        status: [...new Set(o.orders.map((s) => s.status))].join(', '),
        totalRupees: Math.round(o.totalPaise / 100),
        paymentMethod: o.paymentMethod,
      }));
    },
    async myServiceRequests(userId, locale) {
      const { items } = await listMyServiceRequests(db, userId, { limit: 5 }, locale);
      return items.map((r) => ({
        code: r.code,
        status: r.status,
        workshop: r.workshop?.name ?? null,
        vehicle: r.vehicle.text,
        waitingForYou: r.waitingForCustomer,
        visitDate: r.visitDate,
      }));
    },
    async policy(topic, locale) {
      const published = await getPublishedPolicy(db, { key: POLICY[topic].key, locale, cityId: null });
      if (published)
        return {
          title: published.title,
          sections: published.sections.map((s) => ({ heading: fill(s.heading), body: fill(s.body) })),
        };
      return builtInPolicyText(topic, locale);
    },
    deliveryFacts: (pincode) => assistantDeliveryFacts(db, { cityCode, pincode }),
    async productDetail(slug, locale, pincode) {
      try {
        const p = await getCatalogueProduct(db, slug, { cityCode, locale, ...(pincode ? { pincode } : {}) });
        // The cheapest live offer carries the price, MRP, pack and lead time of the same pack.
        const offered = p.variants
          .flatMap((v) => (v.offer ? [{ v, offer: v.offer }] : []))
          .sort((a, b) => a.offer.pricePaise - b.offer.pricePaise)[0];
        return {
          slug: p.slug,
          name: p.name,
          brand: p.brand.name,
          pricePaise: offered?.offer.pricePaise ?? null,
          mrpPaise: offered?.offer.mrpPaise ?? null,
          pack: formatPack(offered?.offer.netQuantity ?? offered?.v.netQuantity ?? null),
          spec: p.specSummary,
          photoId: p.photos[0]?.path ?? null,
          leadDays: offered?.offer.leadDays ?? null,
          deliveryKind: offered?.offer.kind ?? null,
          leadDaysMin: offered?.offer.leadDaysMin ?? null,
          leadDaysMax: offered?.offer.leadDaysMax ?? null,
          madeFor: p.compatibility?.trim() ? p.compatibility.trim() : null,
          locale,
        };
      } catch (err) {
        if (err instanceof NotFoundError) return null;
        throw err;
      }
    },
  };
}
