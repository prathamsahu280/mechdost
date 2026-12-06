/**
 * DEMO CATALOGUE (decision 2026-11-01 "Demo mode"). Two real products from the concept site plus representative
 * items so the storefront can be presented before the catalogue API exists (spec 02, Phase 1). Indicative prices,
 * integer paise, GST-inclusive. Replaced by `GET /v1/catalogue` — never extend this file with real business data.
 */
import { defaultSegmentsFor, type VehicleSegment } from '@mechdost/shared/vehicle-segments';
import type { VehicleType } from '@mechdost/shared/vehicles';
// Only the product translations, not all of `./i18n/hi.ts` (JS budget: this file ships with the shop page).
import type { ProductHi } from './i18n/hi-products';
import { productSearchText } from './i18n/product-search';

// Category constants live in a small module so pages that only need them do not ship the product data.
export { CATEGORY_KEYS, CATEGORY_SLUGS, categoryFromSlug, type CategoryKey } from './categories';
import { CATEGORY_SLUGS, type CategoryKey } from './categories';

export type VehicleFit = '2W' | '4W' | '2W/4W' | 'EV' | 'CV';

/**
 * Vehicle types of a demo `fits` value (decision 2026-11-12). EV is a fuel, not a type: those products list no
 * type. The seed fixture carries the same tags (`apps/web/test/demo-seed-fixture.test.ts`).
 */
export const VEHICLE_TYPES_OF_FIT: Record<VehicleFit, readonly VehicleType[]> = {
  '2W': ['2W'],
  '4W': ['4W'],
  '2W/4W': ['2W', '4W'],
  EV: [],
  // Commercial vehicles, tractors and machines have no 2W/3W/4W type: they are told by `segments` (design 2026-11-25).
  CV: [],
};
export type Availability = 'in_stock' | 'low_stock' | 'on_request';

export interface DemoProduct {
  slug: string;
  sku: string;
  name: string;
  brand: string;
  category: CategoryKey;
  spec: string;
  compatibility: string;
  fits: VehicleFit;
  /** Vehicle segments (design 2026-11-25); omitted = derived from the category and `fits` like the database does. */
  segments?: readonly VehicleSegment[];
  pricePaise: number;
  mrpPaise?: number;
  availability: Availability;
  leadDays: number;
  highlights: string[];
  popular?: boolean;
  /**
   * Several sizes of one product (user 2026-11-24, "like 500 ml and 1 L"): the product's own `sku`/price is the
   * default size and must be one of them. Size labels are sizes, so one text serves both languages.
   */
  sizes?: readonly DemoSize[];
}

export interface DemoSize {
  sku: string;
  label: string;
  pricePaise: number;
  mrpPaise?: number;
  availability: Availability;
}

export const DEMO_PRODUCTS: readonly DemoProduct[] = [
  {
    slug: 'castrol-activ-4t-20w40-900ml',
    sku: 'CAS-ACT4T-0900',
    name: 'Activ 4T 20W40 900 ml',
    brand: 'Castrol',
    category: 'lubricants',
    spec: 'Engine oil for 2W · 20W40 · 900 ml',
    compatibility: 'All two-wheelers with 4-stroke engines',
    fits: '2W',
    pricePaise: 44_000,
    mrpPaise: 47_500,
    availability: 'in_stock',
    leadDays: 1,
    highlights: ['Actibond molecules for engine protection', 'JASO MA2 · API SL', '900 ml pack'],
    popular: true,
  },
  // Three more 2W engine oils so the demo can compare engine oils (design 2026-11-13). Indicative data.
  {
    slug: 'motul-3100-4t-10w30-1l',
    sku: 'MOT-3100-10W30-1L',
    name: '3100 4T 10W30 1 L',
    brand: 'Motul',
    category: 'lubricants',
    spec: 'Engine oil for 2W · 10W30 · 1 L',
    compatibility: 'Motorcycles with 4-stroke engines and wet clutch',
    fits: '2W',
    pricePaise: 52_000,
    mrpPaise: 56_000,
    availability: 'in_stock',
    leadDays: 1,
    highlights: ['Semi-synthetic', 'JASO MA2 · API SM', '1 L pack'],
  },
  {
    slug: 'shell-advance-ax7-10w30-1l',
    sku: 'SHL-AX7-10W30-1L',
    name: 'Advance AX7 10W30 1 L',
    brand: 'Shell',
    category: 'lubricants',
    spec: 'Engine oil for 2W · 10W30 · 1 L',
    compatibility: 'Motorcycles with 4-stroke engines and wet clutch',
    fits: '2W',
    pricePaise: 47_000,
    mrpPaise: 49_900,
    availability: 'in_stock',
    leadDays: 1,
    highlights: ['Semi-synthetic', 'JASO MA2 · API SM', '1 L pack'],
  },
  {
    slug: 'hp-racer4-20w40-900ml',
    sku: 'HPL-RACER4-0900',
    name: 'Racer4 20W40 900 ml',
    brand: 'HP',
    category: 'lubricants',
    spec: 'Engine oil for 2W · 20W40 · 900 ml',
    compatibility: 'All two-wheelers with 4-stroke engines',
    fits: '2W',
    pricePaise: 33_000,
    mrpPaise: 35_000,
    availability: 'in_stock',
    leadDays: 1,
    highlights: ['Mineral oil', 'JASO MA2 · API SL', '900 ml pack'],
  },
  {
    slug: 'exide-xltz4a-2w-battery',
    sku: 'EXI-XLTZ4A',
    name: 'XLTZ4A 24F+24P',
    brand: 'Exide',
    category: 'batteries',
    spec: '12 V · 3 Ah · VRLA · factory charged',
    compatibility: 'Most 100–125 cc motorcycles and scooters',
    fits: '2W',
    pricePaise: 100_000,
    mrpPaise: 112_000,
    availability: 'in_stock',
    leadDays: 1,
    highlights: ['Maintenance free', '24F + 24P warranty', 'Fitment check before dispatch'],
    popular: true,
  },
  {
    slug: 'scooter-tubeless-tyre-90-90-12',
    sku: 'TYR-SC-909012',
    name: 'Tubeless scooter tyre 90/90-12',
    brand: 'MRF',
    category: 'tyres',
    spec: '90/90-12 · 54J · tubeless',
    compatibility: 'Activa, Jupiter, Access front/rear (check size)',
    fits: '2W',
    pricePaise: 165_000,
    availability: 'in_stock',
    leadDays: 2,
    highlights: ['Wet-grip tread', 'Fitting available at partner workshops'],
    popular: true,
  },
  {
    slug: 'car-tyre-185-65-r15',
    sku: 'TYR-PC-1856515',
    name: 'Milaze X3 passenger car tyre',
    brand: 'CEAT',
    category: 'tyres',
    spec: 'Tubeless radial · choose your size',
    sizes: [
      {
        sku: 'TYR-PC-1756514',
        label: '175/65 R14 82T TL',
        pricePaise: 365_000,
        mrpPaise: 395_000,
        availability: 'in_stock',
      },
      {
        sku: 'TYR-PC-1856515',
        label: '185/65 R15 88H TL',
        pricePaise: 420_000,
        mrpPaise: 455_000,
        availability: 'low_stock',
      },
      {
        sku: 'TYR-PC-1955516',
        label: '195/55 R16 87V TL',
        pricePaise: 560_000,
        mrpPaise: 598_000,
        availability: 'on_request',
      },
    ],
    compatibility: 'Dzire, Amaze, Xcent and similar (check size)',
    fits: '4W',
    pricePaise: 420_000,
    mrpPaise: 455_000,
    availability: 'low_stock',
    leadDays: 3,
    highlights: ['Low rolling noise', 'Alignment and balancing on request'],
  },
  {
    slug: 'car-starter-battery-45ah',
    sku: 'BAT-4W-45AH',
    name: 'Automotive starter battery 45 Ah',
    brand: 'Amaron',
    category: 'batteries',
    spec: '12 V · 45 Ah · maintenance free',
    compatibility: 'Hatchbacks and compact sedans (check terminal layout)',
    fits: '4W',
    pricePaise: 520_000,
    availability: 'in_stock',
    leadDays: 2,
    highlights: ['Old battery exchange discount on request', 'Installation available'],
    popular: true,
  },
  {
    slug: 'heavy-duty-battery-90ah',
    sku: 'BAT-HD-90AH',
    name: 'Heavy-duty vehicle battery 90 Ah',
    brand: 'Exide',
    category: 'batteries',
    spec: '12 V · 90 Ah',
    compatibility: 'SUVs, pick-ups and light commercial vehicles',
    fits: '4W',
    pricePaise: 890_000,
    availability: 'on_request',
    leadDays: 4,
    highlights: ['Supplier confirmation required', 'Delivered and installed'],
  },
  {
    slug: 'synthetic-engine-oil-5w30-3-5l',
    sku: 'LUB-5W30-3500',
    name: 'Fully synthetic engine oil 5W-30 3.5 L',
    brand: 'Shell Helix',
    category: 'lubricants',
    spec: '5W-30 · API SP · 3.5 L',
    compatibility: 'Petrol cars; check the owner manual grade',
    fits: '4W',
    pricePaise: 289_000,
    mrpPaise: 315_000,
    availability: 'in_stock',
    leadDays: 2,
    highlights: ['Fuel-economy grade', 'Pair with an oil filter'],
  },
  {
    slug: 'engine-oil-filter-petrol-car',
    sku: 'FLT-OIL-001',
    name: 'Engine oil filter',
    brand: 'Bosch',
    category: 'filters',
    spec: 'Spin-on · petrol cars',
    compatibility: 'Maruti Suzuki petrol models (check OEM number)',
    fits: '4W',
    pricePaise: 42_000,
    availability: 'in_stock',
    leadDays: 2,
    highlights: ['OEM-equivalent filtration', 'Replace with every oil change'],
  },
  {
    slug: 'diesel-fuel-filter',
    sku: 'FLT-FUEL-002',
    name: 'Diesel fuel filter',
    brand: 'Mann-Filter',
    category: 'filters',
    spec: 'Inline · diesel',
    compatibility: 'Common-rail diesel SUVs (check OEM number)',
    fits: '4W',
    pricePaise: 68_000,
    availability: 'low_stock',
    leadDays: 3,
    highlights: ['Water separation', 'Protects injectors'],
  },
  {
    slug: 'front-wheel-bearing-kit',
    sku: 'BRG-FWB-001',
    name: 'Front wheel bearing kit',
    brand: 'SKF',
    category: 'bearings',
    spec: 'Double-row angular contact · with seal',
    compatibility: 'Compact cars (check part reference)',
    fits: '4W',
    pricePaise: 145_000,
    availability: 'on_request',
    leadDays: 4,
    highlights: ['Supplier confirmation required', 'Fitment by workshop recommended'],
  },
  {
    slug: 'motorcycle-wheel-bearing-6301',
    sku: 'BRG-6301-2RS',
    name: 'Wheel bearing 6301-2RS',
    brand: 'NBC',
    category: 'bearings',
    spec: '12 × 37 × 12 mm · sealed',
    compatibility: 'Many 100–150 cc motorcycles',
    fits: '2W',
    pricePaise: 18_000,
    availability: 'in_stock',
    leadDays: 1,
    highlights: ['Pair of 2', 'Sealed both sides'],
  },
  {
    slug: 'brake-pad-set-front',
    sku: 'PRT-BRK-002',
    name: 'Front brake pad set',
    brand: 'Brembo',
    category: 'spareParts',
    spec: 'Ceramic · front axle',
    compatibility: 'Hyundai i20 / Venue (check part reference)',
    fits: '4W',
    pricePaise: 125_000,
    availability: 'in_stock',
    leadDays: 2,
    highlights: ['Low dust', 'Fitting at partner workshops'],
    popular: true,
  },
  {
    slug: 'chain-sprocket-kit-150cc',
    sku: 'PRT-CSK-150',
    name: 'Chain sprocket kit',
    brand: 'Rolon',
    category: 'spareParts',
    spec: '428 chain · 14T / 42T',
    compatibility: '150 cc motorcycles (check teeth count)',
    fits: '2W',
    pricePaise: 135_000,
    availability: 'in_stock',
    leadDays: 2,
    highlights: ['O-ring chain', 'Includes front and rear sprockets'],
  },
  {
    slug: 'spark-plug-iridium',
    sku: 'PRT-SPK-IR',
    name: 'Iridium spark plug',
    brand: 'NGK',
    category: 'spareParts',
    spec: 'CPR8EAIX-9 · iridium',
    compatibility: 'Many 125–200 cc motorcycles',
    fits: '2W',
    pricePaise: 62_000,
    availability: 'in_stock',
    leadDays: 1,
    highlights: ['Faster starts', 'Longer life than copper plugs'],
  },
  {
    slug: 'all-weather-car-floor-mats',
    sku: 'ACC-MAT-001',
    name: 'All-weather car floor mat set',
    brand: 'Elegant',
    category: 'accessories',
    spec: '5 pieces · TPE · raised edges',
    compatibility: 'Universal fit for hatchbacks and sedans',
    fits: '4W',
    pricePaise: 120_000,
    availability: 'in_stock',
    leadDays: 2,
    highlights: ['Washable', 'Anti-slip backing'],
  },
  {
    slug: 'two-wheeler-body-cover',
    sku: 'ACC-CVR-002',
    name: 'Two-wheeler protective cover',
    brand: 'AutoRight',
    category: 'accessories',
    spec: 'Water resistant · UV protected',
    compatibility: 'Scooters and motorcycles up to 150 cc',
    fits: '2W',
    pricePaise: 65_000,
    availability: 'in_stock',
    leadDays: 1,
    highlights: ['Elastic hem', 'Storage pouch'],
  },
  {
    slug: 'socket-tool-set-46pc',
    sku: 'TLS-SKT-046',
    name: 'Workshop socket tool set 46 pc',
    brand: 'Taparia',
    category: 'workshopTools',
    spec: '1/4" drive · 4–14 mm · ratchet',
    compatibility: 'Home and workshop use',
    fits: '2W/4W',
    pricePaise: 240_000,
    availability: 'in_stock',
    leadDays: 3,
    highlights: ['Chrome vanadium', 'Carry case'],
  },
  {
    slug: 'digital-tyre-pressure-gauge',
    sku: 'TLS-TPG-002',
    name: 'Digital tyre pressure gauge',
    brand: 'Michelin',
    category: 'workshopTools',
    spec: '0–100 psi · backlit display',
    compatibility: 'Cars and two-wheelers',
    fits: '2W/4W',
    pricePaise: 75_000,
    availability: 'in_stock',
    leadDays: 2,
    highlights: ['Accurate to ±1 psi', 'Auto off'],
  },
  {
    slug: 'ev-12v-auxiliary-battery',
    sku: 'EV-AUX-12V',
    name: 'EV auxiliary battery 12 V',
    brand: 'Exide',
    category: 'evEssentials',
    spec: '12 V · 35 Ah · AGM',
    compatibility: 'Electric cars (check model before ordering)',
    fits: 'EV',
    pricePaise: 480_000,
    availability: 'on_request',
    leadDays: 5,
    highlights: ['Electrical compatibility confirmed by our team', 'Installation recommended'],
  },
  {
    slug: 'ev-portable-charger-15a',
    sku: 'EV-CHG-15A',
    name: 'Portable EV charging cable 15 A',
    brand: 'Tata Power EZ',
    category: 'evEssentials',
    spec: 'Type 2 · 15 A · 5 m',
    compatibility: 'EV cars with Type 2 inlet',
    fits: 'EV',
    pricePaise: 1_250_000,
    availability: 'on_request',
    leadDays: 5,
    highlights: ['Earth-leakage protection', 'Check wall socket rating'],
  },
  // Heavy vehicles, tractors and machines (design 2026-11-25): segments tell them apart. Indicative data.
  {
    slug: 'mrf-steel-muscle-1000r20-truck-tyre',
    sku: 'MRF-S3L3-1000R20',
    name: 'Steel Muscle S3L3 10.00 R20',
    brand: 'MRF',
    category: 'tyres',
    spec: '10.00 R20 · 16 PR · tube type · truck and bus',
    compatibility: 'Trucks and buses with 20-inch rims',
    fits: 'CV',
    segments: ['truck_bus'],
    pricePaise: 2_150_000,
    mrpPaise: 2_295_000,
    availability: 'in_stock',
    leadDays: 3,
    highlights: ['Lug pattern for mixed roads', '16 ply rating', 'Retreadable casing'],
  },
  {
    slug: 'apollo-endurace-lt-700r16-tyre',
    sku: 'APL-END-700R16',
    name: 'Endurace LT 7.00 R16',
    brand: 'Apollo',
    category: 'tyres',
    spec: '7.00 R16 · 14 PR · tube type · light truck',
    compatibility: 'Pickups, tempos and mini trucks with 16-inch rims',
    fits: 'CV',
    segments: ['light_commercial'],
    pricePaise: 890_000,
    mrpPaise: 945_000,
    availability: 'in_stock',
    leadDays: 2,
    highlights: ['Strong sidewall for loaded runs', '14 ply rating'],
  },
  {
    slug: 'ceat-earthmax-175-25-otr-tyre',
    sku: 'CEAT-EMX-175-25',
    name: 'Earthmax 17.5-25 OTR',
    brand: 'CEAT',
    category: 'tyres',
    spec: '17.5-25 · 12 PR · loader and dozer',
    compatibility: 'Wheel loaders and graders with 25-inch rims',
    fits: 'CV',
    segments: ['construction_otr'],
    pricePaise: 6_850_000,
    mrpPaise: 7_240_000,
    availability: 'on_request',
    leadDays: 7,
    highlights: ['Deep tread for loose ground', 'Cut-resistant compound'],
  },
  {
    slug: 'exide-xpress-hd-180ah-truck-battery',
    sku: 'EXI-XPHD-180',
    name: 'Xpress HD 12 V 180 Ah',
    brand: 'Exide',
    category: 'batteries',
    spec: '12 V · 180 Ah · flooded · heavy duty',
    compatibility: 'Trucks, buses and pickups (check terminal side before ordering)',
    fits: 'CV',
    segments: ['truck_bus', 'light_commercial'],
    pricePaise: 1_240_000,
    mrpPaise: 1_340_000,
    availability: 'in_stock',
    leadDays: 2,
    highlights: ['Built for diesel cranking', 'Vibration resistant', 'Old battery exchange offers'],
  },
  {
    slug: 'amaron-pro-tractor-88ah-battery',
    sku: 'AMR-PRT-88',
    name: 'Pro Tractor 12 V 88 Ah',
    brand: 'Amaron',
    category: 'batteries',
    spec: '12 V · 88 Ah · flooded · tractor',
    compatibility: 'Most 35 to 55 hp tractors',
    fits: 'CV',
    segments: ['tractor_farm'],
    pricePaise: 890_000,
    mrpPaise: 960_000,
    availability: 'low_stock',
    leadDays: 2,
    highlights: ['Strong cold start', 'Works in dust and heat'],
  },
  {
    slug: 'servo-agri-super-15w40-7l',
    sku: 'SRV-AGRI-15W40-7L',
    name: 'Agri Super 15W40 7.5 L',
    brand: 'Servo',
    category: 'lubricants',
    spec: 'Tractor engine oil · 15W40 · 7.5 L',
    compatibility: 'Diesel tractors and farm engines',
    fits: 'CV',
    segments: ['tractor_farm'],
    pricePaise: 295_000,
    mrpPaise: 318_000,
    availability: 'in_stock',
    leadDays: 2,
    highlights: ['API CH-4 grade', 'Protects in heavy field work', '7.5 L pack'],
  },
  {
    slug: 'exide-inva-master-150ah-inverter-battery',
    sku: 'EXI-IM-150',
    name: 'Inva Master 12 V 150 Ah',
    brand: 'Exide',
    category: 'batteries',
    spec: '12 V · 150 Ah · tall tubular · home inverter',
    compatibility: 'Home and shop inverters (not for vehicles)',
    fits: 'CV',
    segments: ['not_vehicle'],
    pricePaise: 1_450_000,
    mrpPaise: 1_560_000,
    availability: 'in_stock',
    leadDays: 2,
    highlights: ['Long backup hours', 'Low water top-up'],
  },
];

/**
 * The vehicle segments of a demo product: its own list, else what the database trigger would give it (the category's
 * default, else the segments of its vehicle types; workshop tools are "not a vehicle"). Same rules as production.
 */
export function demoSegmentsOf(p: DemoProduct): readonly VehicleSegment[] {
  return (
    p.segments ??
    defaultSegmentsFor({
      categorySlug: CATEGORY_SLUGS[p.category],
      vehicleTypes: VEHICLE_TYPES_OF_FIT[p.fits],
    })
  );
}

export function findProduct(slug: string): DemoProduct | undefined {
  return DEMO_PRODUCTS.find((p) => p.slug === slug);
}

export type SortKey = 'popular' | 'price_asc' | 'price_desc';

/**
 * Search name, brand, SKU, spec and compatibility in English and Hindi (case-insensitive), optionally within a
 * category. `categoryLabel` adds the shown category name (e.g. "लुब्रिकेंट") so it matches as typed.
 */
export function searchProducts(opts: {
  query?: string;
  category?: CategoryKey;
  sort?: SortKey;
  vehicle?: VehicleType;
  /** Only products in any of these segments (design 2026-11-25). */
  segments?: readonly VehicleSegment[];
  categoryLabel?: (key: CategoryKey) => string;
  /** The Hindi product text (`PRODUCT_HI`), loaded apart from the catalogue; omitted = English text only. */
  hi?: Readonly<Record<string, ProductHi>>;
}): DemoProduct[] {
  const q = opts.query?.trim().toLowerCase() ?? '';
  const words = q.split(/\s+/).filter(Boolean);
  const list = DEMO_PRODUCTS.filter((p) => {
    if (opts.category && p.category !== opts.category) return false;
    if (opts.vehicle && !VEHICLE_TYPES_OF_FIT[p.fits].includes(opts.vehicle)) return false;
    if (
      opts.segments &&
      opts.segments.length > 0 &&
      !demoSegmentsOf(p).some((x) => opts.segments?.includes(x))
    )
      return false;
    if (words.length === 0) return true;
    const hay = `${productSearchText(p, opts.hi)} ${opts.categoryLabel?.(p.category) ?? ''}`.toLowerCase();
    return words.every((w) => hay.includes(w) || hay.includes(w.replace(/s$/, '')));
  });
  const sorted = [...list];
  if (opts.sort === 'price_asc') sorted.sort((a, b) => a.pricePaise - b.pricePaise);
  else if (opts.sort === 'price_desc') sorted.sort((a, b) => b.pricePaise - a.pricePaise);
  else if (words.length === 0) return mixByBrand(sorted);
  else sorted.sort((a, b) => Number(Boolean(b.popular)) - Number(Boolean(a.popular)));
  return sorted;
}

/**
 * The default demo order without search words, like the live mixed order (decision 2026-12-06): popular products
 * first, and inside each group the brands take turns (round-robin in catalogue order), so one brand never fills the
 * start of the list.
 */
export function mixByBrand<T extends { brand: string; popular?: boolean }>(list: readonly T[]): T[] {
  const turns = (group: readonly T[]): T[] => {
    const byBrand = new Map<string, T[]>();
    for (const p of group) byBrand.set(p.brand, [...(byBrand.get(p.brand) ?? []), p]);
    const queues = [...byBrand.values()];
    const out: T[] = [];
    for (let round = 0; out.length < group.length; round += 1)
      for (const q of queues) {
        const next = q[round];
        if (next) out.push(next);
      }
    return out;
  };
  return [...turns(list.filter((p) => p.popular === true)), ...turns(list.filter((p) => p.popular !== true))];
}

/** Delivery rule: free from the threshold, else the flat fee. Admin-set (demo: /admin/settings; spec 03 per city). */
export function deliveryFeePaise(
  subtotalPaise: number,
  rule: { deliveryFeePaise: number; freeDeliveryFromPaise: number } = {
    deliveryFeePaise: 4_900,
    freeDeliveryFromPaise: 99_900,
  },
): number {
  return subtotalPaise === 0 || subtotalPaise >= rule.freeDeliveryFromPaise ? 0 : rule.deliveryFeePaise;
}
