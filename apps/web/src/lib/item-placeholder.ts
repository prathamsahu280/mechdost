/**
 * The "no picture" system (founder 2026-12-02: "we need a good placeholder for items with no images"; decisions
 * 2026-12-02 "One placeholder for items without a picture"). Pure data and functions, no React: the component
 * (`components/ui/item-placeholder.tsx`), its tests and the pre-paint fallback script all read from here.
 *
 * The icon follows the product's category CODE (its slug), never its translated name or any free text:
 * 1. the slug itself in the table below (every category live on 2026-12-02 plus the importers' glossary);
 * 2. else the parent's slug, when the caller knows it;
 * 3. else the slug's own code words (`*-tyres`, `*-batteries`, `brake-*`…), so a sub-category an admin adds later
 *    still gets its family's icon without anyone doing anything;
 * 4. else the generic part.
 */

export const PLACEHOLDER_KINDS = [
  'tyre',
  'battery',
  'lubricant',
  'brake',
  'filter',
  'sparkPlug',
  'lighting',
  'chain',
  'bearing',
  'accessory',
  'tool',
  'ev',
  'part',
  'workshop',
  'vehicle2w',
  'vehicle3w',
  'vehicle4w',
] as const;
export type PlaceholderKind = (typeof PLACEHOLDER_KINDS)[number];

/** Category slug → icon. Top-level slugs first, then every known sub-category. */
export const CATEGORY_SLUG_KIND: Readonly<Record<string, PlaceholderKind>> = {
  // Top level (demo keys' slugs and the live tree).
  tyres: 'tyre',
  lubricants: 'lubricant',
  batteries: 'battery',
  bearings: 'bearing',
  filters: 'filter',
  'spare-parts': 'part',
  accessories: 'accessory',
  'workshop-tools': 'tool',
  'ev-essentials': 'ev',
  'home-power': 'battery',
  brakes: 'brake',
  lighting: 'lighting',
  'spark-plugs': 'sparkPlug',
  'chain-sprockets': 'chain',
  // Tyres.
  'car-tyres': 'tyre',
  'suv-tyres': 'tyre',
  'car-suv-tyres': 'tyre',
  'two-wheeler-tyres': 'tyre',
  'three-wheeler-tyres': 'tyre',
  'light-commercial-tyres': 'tyre',
  'truck-bus-tyres': 'tyre',
  'farm-tyres': 'tyre',
  'otr-tyres': 'tyre',
  'otr-industrial-tyres': 'tyre',
  'industrial-tyres': 'tyre',
  'other-tyres': 'tyre',
  'tubes-flaps': 'tyre',
  // Lubricants.
  'motorcycle-oil': 'lubricant',
  'car-engine-oil': 'lubricant',
  'diesel-engine-oil': 'lubricant',
  'gear-oils': 'lubricant',
  'industrial-lubricants': 'lubricant',
  'tractor-agri-oils': 'lubricant',
  greases: 'lubricant',
  coolants: 'lubricant',
  'brake-fluid-fork-oil': 'lubricant',
  'speciality-oils': 'lubricant',
  'heavy-duty-oils': 'lubricant',
  // Batteries and power.
  'car-suv-batteries': 'battery',
  'cv-batteries': 'battery',
  'inverter-ups': 'battery',
  'inverter-batteries': 'battery',
  'e-rickshaw-batteries': 'battery',
  'tractor-batteries': 'battery',
  'two-wheeler-batteries': 'battery',
  'three-wheeler-batteries': 'battery',
  'genset-batteries': 'battery',
  'lithium-batteries': 'battery',
  'solar-batteries': 'battery',
  'earth-moving-batteries': 'battery',
  'industrial-batteries': 'battery',
  'power-electronics': 'battery',
  'battery-accessories': 'battery',
  'brand-ranges': 'battery',
  'ev-chargers': 'ev',
  // Filters.
  'air-filters': 'filter',
  'oil-filters': 'filter',
  'fuel-filters': 'filter',
  'coolant-filters': 'filter',
  'hydraulic-filters': 'filter',
  'other-filters': 'filter',
  // Car care and accessories.
  'car-care-products': 'accessory',
  'aerosol-sprays': 'accessory',
  'cleaners-shampoos': 'accessory',
  'polishes-waxes': 'accessory',
  'cloths-accessories': 'accessory',
  coatings: 'accessory',
  'care-greases': 'accessory',
};

/**
 * Code words inside a slug, checked in this order (the first hit wins), for slugs not in the table. Only whole
 * hyphen-separated words count, so `brake-fluid…` is caught by the table above, not mistaken here.
 */
const SLUG_WORD_KIND: readonly (readonly [readonly string[], PlaceholderKind])[] = [
  [['tyre', 'tyres', 'tire', 'tires', 'tube', 'tubes', 'flaps'], 'tyre'],
  [['battery', 'batteries', 'inverter', 'inverters'], 'battery'],
  [['charger', 'chargers', 'ev'], 'ev'],
  [['oil', 'oils', 'lubricant', 'lubricants', 'grease', 'greases', 'coolant', 'coolants'], 'lubricant'],
  [['brake', 'brakes', 'pad', 'pads', 'disc', 'discs', 'shoe', 'shoes'], 'brake'],
  [['filter', 'filters'], 'filter'],
  [['spark', 'plug', 'plugs', 'ignition'], 'sparkPlug'],
  [['bulb', 'bulbs', 'light', 'lights', 'lighting', 'lamp', 'lamps', 'headlight', 'headlights'], 'lighting'],
  [['chain', 'chains', 'sprocket', 'sprockets'], 'chain'],
  [['bearing', 'bearings'], 'bearing'],
  [['tool', 'tools'], 'tool'],
  [['accessory', 'accessories', 'care', 'polish', 'wax', 'cleaner', 'cleaners'], 'accessory'],
];

function kindFromWords(slug: string): PlaceholderKind | null {
  const words = new Set(slug.split('-'));
  for (const [list, kind] of SLUG_WORD_KIND) if (list.some((w) => words.has(w))) return kind;
  return null;
}

/** The icon for a product of this category (see the module comment for the order). */
export function placeholderKindFor(category: {
  slug: string | null | undefined;
  parentSlug?: string | null | undefined;
}): PlaceholderKind {
  const slug = category.slug ?? '';
  const parent = category.parentSlug ?? '';
  return (
    CATEGORY_SLUG_KIND[slug] ??
    CATEGORY_SLUG_KIND[parent] ??
    kindFromWords(slug) ??
    kindFromWords(parent) ??
    'part'
  );
}

/** Vehicle type code (`2W`, `3W`, `4W`, as stored on vehicles and fitment) → its placeholder. */
export function vehiclePlaceholderKind(type: string | null | undefined): PlaceholderKind {
  return type === '2W' ? 'vehicle2w' : type === '3W' ? 'vehicle3w' : 'vehicle4w';
}

/**
 * The frame of a picture and of its placeholder: one table, so the two can never differ in shape (no layout
 * shift when a placeholder stands in, or when a broken photo falls back to one).
 */
export const PICTURE_FRAME = {
  hero: 'aspect-square rounded-card',
  card: 'aspect-[4/3] rounded-inset',
  thumb: 'aspect-square rounded-inset',
} as const;
export type PictureSize = keyof typeof PICTURE_FRAME;

/** Marks an `<img>` whose failure should show the placeholder placed right after it (globals.css). */
export const IMG_FALLBACK_ATTR = 'data-img-fallback';
/** Set by the script below on such an `<img>` once it failed; removed again when a later source loads. */
export const IMG_BROKEN_ATTR = 'data-img-broken';

/**
 * Pre-paint script in the root layout `<head>` (CSP hash in `lib/csp.ts`). Image `error` and `load` events do not
 * bubble, so one capture listener on the document sees every marked picture, including those that fail before
 * React hydrates and those rendered later by client components. No React code, nothing in the page bundles.
 */
export const IMG_FALLBACK_SCRIPT = `(function(){function f(e){var t=e.target;if(!t||t.tagName!=='IMG'||!t.hasAttribute('${IMG_FALLBACK_ATTR}'))return;if(e.type==='error')t.setAttribute('${IMG_BROKEN_ATTR}','');else t.removeAttribute('${IMG_BROKEN_ATTR}');}document.addEventListener('error',f,true);document.addEventListener('load',f,true);})();`;
