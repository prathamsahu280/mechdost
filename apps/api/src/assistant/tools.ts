import type Anthropic from '@anthropic-ai/sdk';
import type { AssistantDeliveryFacts } from '@mechdost/db/repo';
import type { AssistantCard, AssistantTool } from '@mechdost/shared/assistant';
import type { VehicleIndexItem } from '@mechdost/shared/vehicle-index';
import { partNumberCandidates, personalIdTokens } from './part-numbers';
import { forTwoWheelerClass, forVehicleType, type TwoWheelerClass } from './vehicle-type';
import { hitBrandSlug, namedBrands } from './search-words';

/**
 * The assistant's five read-only tools (spec 18; research section b/g). Definitions are a frozen constant so the
 * cached prefix (tools → system) is byte-identical on every request. No write tool exists: changes go through the
 * normal screens or support (OWASP LLM06). Results are compact JSON wrapped as data; the prompt says instructions
 * inside them are ignored.
 */
/** "₹450 · 1 L · 10W-30": price, pack and the first part of the spec, for a card line and a WhatsApp list row. */
export function cardSubtitle(h: Pick<ProductHit, 'priceRupees' | 'pack' | 'spec'>): string | null {
  if (h.priceRupees === null) return null;
  const parts = [
    `₹${h.priceRupees.toLocaleString('en-IN')}`,
    h.pack ?? null,
    h.spec ? h.spec.split(' · ')[0]?.slice(0, 30) : null,
  ].filter((t): t is string => typeof t === 'string' && t !== '');
  return parts.join(' · ');
}

/** "Exide Xplore XLTZ4A", not "Exide Exide Xplore XLTZ4A" when the name already starts with the brand (2026-12-07). */
export function productCardTitle(brand: string, name: string): string {
  const starts =
    name.toLowerCase().startsWith(`${brand.toLowerCase()} `) || name.toLowerCase() === brand.toLowerCase();
  return (starts || brand === '' ? name : `${brand} ${name}`).slice(0, 120);
}

/**
 * Catalogue products whose exact part number or SKU is a token that looks like a personal id ("EXIDE1234A", a 10-digit
 * grouped tyre code): the catalogue is asked first, so a real code is a part; what it does not know stays stripped. A phone
 * number on its own is never looked up.
 */
export async function confirmedCodes(
  store: AssistantData,
  text: string,
  ctx: { locale: 'en' | 'hi'; pincode: string | null },
): Promise<ProductHit[]> {
  const tokens = personalIdTokens(text);
  if (tokens.length === 0 || !store.matchPartNumbers) return [];
  return store.matchPartNumbers({
    numbers: tokens.map((t) => t.toUpperCase().replace(/[^A-Z0-9]/gu, '')),
    skus: tokens.map((t) => t.toUpperCase()),
    locale: ctx.locale,
    pincode: ctx.pincode,
  });
}

export const POLICY_TOPICS = ['returns', 'delivery', 'service', 'privacy', 'terms'] as const;
export type PolicyTopic = (typeof POLICY_TOPICS)[number];

export const ASSISTANT_TOOL_DEFS: readonly Anthropic.Tool[] = Object.freeze([
  {
    name: 'search_products',
    description:
      'Search MechDost\'s catalogue in the customer\'s city. Use for any price, availability, brand, size, fitment, part-number or SKU question. A part number or SKU written in the query ("6203", "EXD-123") is matched exactly first. Put the vehicle (make, model, year, bike/car) in `vehicle` when the customer named it. Returns up to 5 products with price in rupees, availableToOrder (stock is not tracked: never say "in stock", "out of stock" or a quantity; say it is available to order), the delivery time, and the vehicle types it fits.',
    input_schema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description:
            'What the customer wants, e.g. "35Ah battery", "10W-30 engine oil 1L", "175/65 R14 tyre"',
        },
        vehicle: {
          type: 'string',
          description: 'Vehicle words if given, e.g. "Activa 6G", "Swift 2019 petrol"',
        },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'find_workshops',
    description:
      'Find verified MechDost workshops near a 6-digit PIN code, optionally offering a service. Returns up to 5 with distance, rating and their listed price ranges. Ask for the PIN code if you do not have it.',
    input_schema: {
      type: 'object',
      properties: {
        pincode: { type: 'string', description: '6-digit Indian PIN code' },
        service: {
          type: 'string',
          description: 'Optional service words, e.g. "general service", "puncture"',
        },
      },
      required: ['pincode'],
      additionalProperties: false,
    },
  },
  {
    name: 'my_orders',
    description:
      "The signed-in customer's own latest 5 orders with their status and code. Only for the person chatting; returns sign_in_required for guests.",
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'my_service_requests',
    description:
      "The signed-in customer's own latest 5 workshop bookings with status, workshop and what they are waiting for. Returns sign_in_required for guests.",
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'policy_lookup',
    description:
      'The exact current text of a MechDost policy: returns (no returns, faulty parts, refunds, coins), delivery (PIN, charges, delivery code, payment, cancelling), service (workshop bookings), privacy, terms.',
    input_schema: {
      type: 'object',
      properties: { topic: { type: 'string', enum: [...POLICY_TOPICS] } },
      required: ['topic'],
      additionalProperties: false,
    },
  },
] satisfies Anthropic.Tool[]);

export interface ProductHit {
  name: string;
  brand: string;
  /** Brand slug when the store knows it (the brand-named filter, 2026-12-08); never shown to the model. */
  brandSlug?: string;
  category: string;
  priceRupees: number | null;
  mrpRupees: number | null;
  orderableNow: boolean;
  /**
   * The offer's delivery (spec 18 "Delivery answers"): a real `shop` offer with its days, or `on_order` (sell on order,
   * the admin's 2-4 days range). Read from the offer, never a number written here.
   */
  deliveryKind?: 'shop' | 'on_order' | null;
  leadDays?: number | null;
  leadDaysMin?: number | null;
  leadDaysMax?: number | null;
  fitsVehicleTypes: string[];
  spec: string | null;
  /** The offered pack ("1 L", "3.5 L"); null when the catalogue does not list it. */
  pack?: string | null;
  slug: string;
}
export interface WorkshopHit {
  name: string;
  area: string;
  distanceKm: number;
  rating: number | null;
  services: { title: string; fromRupees: number; toRupees: number }[];
  slug: string;
}
export interface OrderHit {
  code: string;
  placedOn: string;
  status: string;
  totalRupees: number;
  paymentMethod: string;
}
export interface RequestHit {
  code: string;
  status: string;
  workshop: string | null;
  vehicle: string;
  waitingForYou: boolean;
  visitDate: string | null;
}

/** Read-only, actor-scoped data access for the tools. `userId` is always the verified caller (or null). */
/**
 * One product for a WhatsApp product card (founder 2026-12-07 list pick, 2026-12-09 card): localised name, best offer in
 * integer paise with the MRP, the pack and spec lines, the photo id and the lead time. All read by slug, never by the model.
 */
export interface AssistantProductDetail {
  slug: string;
  name: string;
  brand: string;
  /** Lowest current offer in paise; null when it cannot be bought now. */
  pricePaise: number | null;
  /** MRP of that offer in paise; null when unknown. */
  mrpPaise?: number | null;
  /** The offered pack ("1 L"). */
  pack?: string | null;
  /** The catalogue's one-line spec ("10W-30 · fully synthetic"), localised. */
  spec?: string | null;
  /** Cover photo id (the JPEG route serves it to WhatsApp); null = none approved. */
  photoId?: string | null;
  /** Days to deliver for the offer; null when unknown. */
  leadDays?: number | null;
  /** `shop` (a real shop offer) or `on_order` (sell on order: usually `leadDaysMin`-`leadDaysMax` days). */
  deliveryKind?: 'shop' | 'on_order' | null;
  leadDaysMin?: number | null;
  leadDaysMax?: number | null;
  /** The catalogue's vehicle list ("Maruti Swift, Hyundai i20 and 12 more"), localised; null when unknown. */
  madeFor: string | null;
  locale: 'en' | 'hi';
}

export interface AssistantData {
  searchProducts(q: {
    query: string;
    vehicle: string | null;
    locale: 'en' | 'hi';
    pincode: string | null;
    /** The vehicle type the part is for (2W, 3W, 4W): applied inside the catalogue query, before its page limit. */
    vehicleType?: '2W' | '3W' | '4W' | null;
    /** Motorcycle or scooter: engine oils of the other class are dropped before the 5-row page, the right class first. */
    twoWheelerClass?: TwoWheelerClass | null;
  }): Promise<ProductHit[]>;
  findWorkshops(q: { pincode: string; service: string | null; locale: 'en' | 'hi' }): Promise<WorkshopHit[]>;
  myOrders(userId: string): Promise<OrderHit[]>;
  myServiceRequests(userId: string, locale: 'en' | 'hi'): Promise<RequestHit[]>;
  policy(
    topic: PolicyTopic,
    locale: 'en' | 'hi',
  ): Promise<{ title: string; sections: { heading: string; body: string }[] } | null>;
  /**
   * Live products carrying one of these printed part numbers (normalised: upper-case letters and digits) or SKUs. Used by
   * the WhatsApp photo lookup, never by the model; absent in tests that do not need it.
   */
  matchPartNumbers?(q: {
    numbers: string[];
    skus: string[];
    locale: 'en' | 'hi';
    pincode: string | null;
  }): Promise<ProductHit[]>;
  /**
   * What the site promises delivery to one PIN code (local city, courier window or not served) and the sell-on-order days
   * range (spec 18 "Delivery answers"). Absent in tests that do not need it.
   */
  deliveryFacts?(pincode: string): Promise<AssistantDeliveryFacts>;
  /** The catalogue's own vehicle models (`listVehicleIndex`), cached; the thread's vehicle names are read from it. Absent in tests. */
  vehicleIndex?(): Promise<VehicleIndexItem[]>;
  /** A live product by slug, or null (gone, hidden, unknown). Used for WhatsApp list picks, never by the model. */
  productDetail?(
    slug: string,
    locale: 'en' | 'hi',
    pincode?: string | null,
  ): Promise<AssistantProductDetail | null>;
}

/** The three vehicle types the catalogue records; anything else is no type. */
export const asVehicleType = (t: string | null | undefined): '2W' | '3W' | '4W' | null =>
  t === '2W' || t === '3W' || t === '4W' ? t : null;

export interface ToolContext {
  userId: string | null;
  locale: 'en' | 'hi';
  pincode: string | null;
  /** The vehicle type (2W, 3W, 4W) the customer's words or the thread name; products for other types are never shown. */
  vehicleType?: string | null;
  /** Motorcycle or scooter, for engine oils (null = unknown: both are shown). */
  twoWheelerClass?: TwoWheelerClass | null;
  /** Whether the customer's PIN is not served by any shop or courier (read only when it matters: all products unorderable). */
  pinNotServed?: () => Promise<boolean>;
  /** Locale-prefixed site path (`/hi/...` on Hindi pages). */
  path: (href: string) => string;
}

export interface ToolOutcome {
  content: string;
  cards: AssistantCard[];
  /** Live data was read (prices, stock, the person's orders): this answer is never learned as a fixed FAQ. */
  liveData: boolean;
  /** `search_products` only: the range of days of the products shown that we order in (sell on order); 1 day is never true for them. */
  onOrder?: { min: number; max: number } | null;
  /** `search_products` only: the products came from the exact part number or SKU lookup, not from words. */
  exact?: boolean;
}

/** "within 24 hours" (a 1-day shop offer), "2 days" or "2-4 days" for a hit's delivery, or null when the offer carries none. */
/** The days range of the products among `hits` that we order in, or null. */
export function onOrderRange(
  hits: readonly Pick<ProductHit, 'deliveryKind' | 'leadDaysMin' | 'leadDaysMax'>[],
): { min: number; max: number } | null {
  const ranges = hits.flatMap((h) =>
    h.deliveryKind === 'on_order' && typeof h.leadDaysMin === 'number' && typeof h.leadDaysMax === 'number'
      ? [{ min: h.leadDaysMin, max: h.leadDaysMax }]
      : [],
  );
  return ranges.length === 0
    ? null
    : { min: Math.min(...ranges.map((r) => r.min)), max: Math.max(...ranges.map((r) => r.max)) };
}

export function deliveryText(
  h: Pick<ProductHit, 'deliveryKind' | 'leadDays' | 'leadDaysMin' | 'leadDaysMax'>,
) {
  const days = (n: number) => `${String(n)} ${n === 1 ? 'day' : 'days'}`;
  if (h.deliveryKind === 'on_order' && typeof h.leadDaysMin === 'number' && typeof h.leadDaysMax === 'number')
    return h.leadDaysMin === h.leadDaysMax
      ? days(h.leadDaysMin)
      : `${String(h.leadDaysMin)}-${days(h.leadDaysMax)}`;
  if (h.deliveryKind !== 'on_order' && typeof h.leadDays === 'number' && h.leadDays >= 1)
    return h.leadDays === 1 ? 'within 24 hours' : days(h.leadDays);
  return null;
}

const str = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
const data = (value: unknown) => `<data>${JSON.stringify(value)}</data>`;

/** Runs one tool call. Unknown tools and bad input return an error result (never thrown to the model loop). */
export async function runTool(
  store: AssistantData,
  name: string,
  input: unknown,
  ctx: ToolContext,
): Promise<ToolOutcome & { tool: AssistantTool | null }> {
  const args = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
  switch (name) {
    case 'search_products': {
      const query = str(args.query, 120);
      if (!query)
        return {
          tool: 'search_products',
          content: data({ error: 'query_required' }),
          cards: [],
          liveData: false,
        };
      // A part number or SKU anywhere in the words ("bhai EXD-123 ka rate?", "6203") is matched exactly first; no match
      // there goes on to the normal word search.
      const part = partNumberCandidates(query);
      const byNumber =
        part.numbers.length > 0 && store.matchPartNumbers
          ? await store.matchPartNumbers({
              numbers: part.numbers,
              skus: part.skus,
              locale: ctx.locale,
              pincode: ctx.pincode,
            })
          : [];
      // A token that looks like a personal id is asked of the catalogue before it is dropped.
      const byCode = await confirmedCodes(store, query, ctx);
      const exact = [...byNumber, ...byCode.filter((h) => !byNumber.some((n) => n.slug === h.slug))];
      const found =
        exact.length > 0
          ? exact
          : await store.searchProducts({
              query,
              vehicle: str(args.vehicle, 80),
              locale: ctx.locale,
              pincode: ctx.pincode,
              vehicleType: asVehicleType(ctx.vehicleType),
              twoWheelerClass: ctx.twoWheelerClass ?? null,
            });
      // A brand the person named: only its products (founder 2026-12-08: a BPCL tractor oil was offered for "hp
      // lubricants"). None of it → no cards and a note the prompt answers with "not in stock" + the category button.
      const brands = namedBrands(query);
      const byBrand =
        brands.length > 0 && exact.length === 0
          ? found.filter((h) => brands.includes(hitBrandSlug(h) ?? ''))
          : found;
      // The vehicle is known: only products for its type (a part number the customer wrote is shown as it is).
      const hits =
        exact.length === 0
          ? forTwoWheelerClass(forVehicleType(byBrand, ctx.vehicleType), ctx.twoWheelerClass)
          : byBrand;
      // Nothing orderable because the PIN is not served: the reason is the PIN, never stock (live 2026-12-17: "none is available to
      // order right now" and a hand-off for a PIN we do not deliver to yet).
      const blocked =
        hits.length > 0 &&
        hits.every((h) => !h.orderableNow) &&
        ctx.pinNotServed !== undefined &&
        (await ctx.pinNotServed());
      return {
        tool: 'search_products',
        content: data({
          ...(blocked
            ? {
                pin_not_served: true,
                instruction:
                  "The customer's PIN code is not served yet. These products exist and none is unavailable. Say only that MechDost does not deliver to that PIN yet; never say they are unavailable, out of stock or not found, and do not hand off.",
              }
            : {}),
          products: hits.map(
            ({
              slug: _s,
              brandSlug: _b,
              orderableNow,
              deliveryKind: _k,
              leadDays: _l,
              leadDaysMin: _min,
              leadDaysMax: _max,
              ...h
            }) => ({
              ...h,
              ...(blocked ? {} : { availableToOrder: orderableNow }),
              delivery:
                deliveryText({ deliveryKind: _k, leadDays: _l, leadDaysMin: _min, leadDaysMax: _max }) ??
                undefined,
            }),
          ),
          note:
            hits.length > 0
              ? undefined
              : part.numbers.length > 0 && brands.length === 0
                ? 'part_number_not_in_catalogue'
                : brands.length > 0
                  ? 'named_brand_not_found'
                  : 'no_match',
          ...(hits.length === 0 && brands.length > 0 ? { namedBrands: brands } : {}),
        }),
        // Up to 5 (the engine's cap): the web panel shows 3, WhatsApp sends them all as list rows (2026-12-07).
        cards: hits.slice(0, 5).map((h) => ({
          kind: 'product',
          title: productCardTitle(h.brand, h.name),
          subtitle: cardSubtitle(h),
          href: ctx.path(`/shop/${h.slug}`),
        })),
        liveData: true,
        exact: exact.length > 0,
        onOrder: onOrderRange(hits),
      };
    }
    case 'find_workshops': {
      const pincode = str(args.pincode, 6);
      if (!pincode || !/^[1-9]\d{5}$/u.test(pincode))
        return {
          tool: 'find_workshops',
          content: data({ error: 'pincode_required' }),
          cards: [],
          liveData: false,
        };
      const hits = await store.findWorkshops({ pincode, service: str(args.service, 60), locale: ctx.locale });
      return {
        tool: 'find_workshops',
        content: data({
          workshops: hits.map(({ slug: _s, ...h }) => h),
          note: hits.length === 0 ? 'none_nearby' : undefined,
        }),
        cards: hits.slice(0, 3).map((w) => ({
          kind: 'workshop',
          title: w.name.slice(0, 120),
          subtitle: `${w.area} · ${w.distanceKm.toFixed(1)} km`,
          href: ctx.path(`/workshops/${w.slug}`),
        })),
        liveData: true,
      };
    }
    case 'my_orders':
    case 'my_service_requests': {
      const tool = name;
      if (!ctx.userId)
        return { tool, content: data({ error: 'sign_in_required' }), cards: [], liveData: true };
      if (tool === 'my_orders') {
        const orders = await store.myOrders(ctx.userId);
        return {
          tool,
          content: data({ orders }),
          cards: orders.slice(0, 3).map((o) => ({
            kind: 'order',
            title: o.code,
            subtitle: o.status,
            href: ctx.path(`/orders/${o.code}`),
          })),
          liveData: true,
        };
      }
      const requests = await store.myServiceRequests(ctx.userId, ctx.locale);
      return {
        tool,
        content: data({ requests }),
        cards: requests.slice(0, 3).map((r) => ({
          kind: 'service',
          title: r.code,
          subtitle: r.status,
          href: ctx.path(`/service/${r.code}`),
        })),
        liveData: true,
      };
    }
    case 'policy_lookup': {
      const topic = POLICY_TOPICS.find((t) => t === args.topic);
      if (!topic)
        return {
          tool: 'policy_lookup',
          content: data({ error: 'unknown_topic' }),
          cards: [],
          liveData: false,
        };
      const doc = await store.policy(topic, ctx.locale);
      return {
        tool: 'policy_lookup',
        content: data(doc ?? { error: 'not_found' }),
        cards: [],
        liveData: false,
      };
    }
    default:
      return { tool: null, content: data({ error: 'unknown_tool' }), cards: [], liveData: false };
  }
}
