/**
 * The home page layout the admin controls (hard rule 8; spec 08 "Content", design 2026-11-15 item 6): section order
 * and visibility, which category tiles show (3 to 6) with their emoji, and the workshop map's default view. One
 * pure module for the API (validation), the admin editor and the server-rendered home page. The same shape as the
 * demo editor's browser store (`apps/web/src/demo/site-config.ts`), so demo and real mode agree (L58); a web test
 * pins the lists to the demo's.
 */
export const HOME_SECTIONS = [
  // The running first order offer (founder 2026-12-25, "Launch offer"; spec 03): right below the hero, only while its coupon runs.
  'offer',
  // "Stuck on the road?" band (spec 22, 2026-11-24): shown only where roadside is on.
  'roadside',
  'audiences',
  // "For mechanics" band (founder 2026-11-30: promote the Mechanic Network): a join pitch to signed-out visitors,
  // an "Open Mechanic Network" card to members; nothing for signed-in customers.
  'mechanics',
  'trust',
  'categories',
  'vehicles',
  // "Recently viewed" (shopping personalisation phase 2, 2026-11-26): only once this browser has 2+ products.
  'recent',
  'products',
  'route',
  'service',
  'workshops',
  'faq',
  'partners',
] as const;
export type HomeSection = (typeof HOME_SECTIONS)[number];

/** The nine category tiles of the home page, by key (the web maps key to slug, name and emoji). */
export const HOME_CATEGORY_KEYS = [
  'tyres',
  'lubricants',
  'batteries',
  'bearings',
  'filters',
  'spareParts',
  'accessories',
  'workshopTools',
  'evEssentials',
] as const;
export type HomeCategory = (typeof HOME_CATEGORY_KEYS)[number];

/** Tiles shown when the admin has not chosen (the concept's six). */
export const DEFAULT_FEATURED: readonly HomeCategory[] = [
  'tyres',
  'lubricants',
  'batteries',
  'bearings',
  'spareParts',
  'accessories',
];
export const FEATURED_MIN = 3;
export const FEATURED_MAX = 6;
export const MAP_MODES = ['satellite', 'map'] as const;
export type MapMode = (typeof MAP_MODES)[number];

/**
 * The drawings of the site's duotone icon set (decisions 2026-12-02 "No emoji as icons"; the web draws them,
 * `apps/web/src/lib/picture-frame.ts` `PLACEHOLDER_KINDS`, pinned equal by a web test). An admin may give a home
 * category tile another drawing of the set; by default each category draws its own.
 */
export const HOME_ICON_KEYS = [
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
export type HomeIcon = (typeof HOME_ICON_KEYS)[number];
const isHomeIcon = (v: unknown): v is HomeIcon => HOME_ICON_KEYS.some((k) => k === v);

/**
 * `featured` null = the default six; `icons` holds only the admin's choices of drawing per category. `emoji` is the
 * legacy per-category emoji (before 2026-12-02): still accepted so old rows read back, never shown, and always saved
 * empty by the editor now.
 */
export interface HomeLayout {
  order: HomeSection[];
  hidden: HomeSection[];
  featured: HomeCategory[] | null;
  emoji: Partial<Record<HomeCategory, string>>;
  icons: Partial<Record<HomeCategory, HomeIcon>>;
  mapDefault: MapMode;
}

export const DEFAULT_HOME_LAYOUT: HomeLayout = {
  order: [...HOME_SECTIONS],
  hidden: [],
  featured: null,
  emoji: {},
  icons: {},
  mapDefault: 'satellite',
};

export type HomeLayoutProblem = 'shape' | 'section' | 'featured_count' | 'emoji' | 'icon';

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isSection = (v: unknown): v is HomeSection => HOME_SECTIONS.some((s) => s === v);
const isCategory = (v: unknown): v is HomeCategory => HOME_CATEGORY_KEYS.some((k) => k === v);

/** One emoji (ZWJ sequences and variation selectors allowed); no letters, digits, spaces or markup. */
export function isEmoji(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= 16 &&
    /\p{Extended_Pictographic}/u.test(value) &&
    !/[\p{L}\p{N}\s<>]/u.test(value)
  );
}

/**
 * Every section exactly once: the given order, with any section it left out put back at its default place (right after
 * the section that precedes it in `HOME_SECTIONS`, or first). A layout saved before a section existed (roadside,
 * 2026-11-24) therefore gets the new section where the default puts it, not at the end of the page.
 */
export function completeOrder(order: readonly HomeSection[]): HomeSection[] {
  const out = [...new Set(order)];
  HOME_SECTIONS.forEach((section, i) => {
    if (out.includes(section)) return;
    const before = HOME_SECTIONS.slice(0, i)
      .reverse()
      .find((s) => out.includes(s));
    out.splice(before === undefined ? 0 : out.indexOf(before) + 1, 0, section);
  });
  return out;
}
const fullOrder = completeOrder;

/** Check a layout from an editor. Strict: unknown or repeated entries are refused, not dropped. */
export function cleanHomeLayout(
  input: unknown,
): { ok: true; layout: HomeLayout } | { ok: false; problem: HomeLayoutProblem } {
  if (!isRecord(input) || !Array.isArray(input.order) || !Array.isArray(input.hidden))
    return { ok: false, problem: 'shape' };
  const { order, hidden, featured, emoji, icons, mapDefault } = input;
  if (!order.every(isSection) || !hidden.every(isSection)) return { ok: false, problem: 'section' };
  if (new Set(order).size !== order.length || new Set(hidden).size !== hidden.length)
    return { ok: false, problem: 'section' };
  if (mapDefault !== 'map' && mapDefault !== 'satellite') return { ok: false, problem: 'shape' };
  let featuredOut: HomeCategory[] | null = null;
  if (featured !== null) {
    if (!Array.isArray(featured) || !featured.every(isCategory) || new Set(featured).size !== featured.length)
      return { ok: false, problem: 'shape' };
    if (featured.length < FEATURED_MIN || featured.length > FEATURED_MAX)
      return { ok: false, problem: 'featured_count' };
    featuredOut = featured;
  }
  const emojiOut: Partial<Record<HomeCategory, string>> = {};
  if (!isRecord(emoji)) return { ok: false, problem: 'shape' };
  for (const [key, raw] of Object.entries(emoji)) {
    if (!isCategory(key) || typeof raw !== 'string') return { ok: false, problem: 'shape' };
    const text = raw.trim();
    if (text === '') continue;
    if (!isEmoji(text)) return { ok: false, problem: 'emoji' };
    emojiOut[key] = text;
  }
  // `icons` is optional (layouts saved before 2026-12-02 have none).
  const iconsOut: Partial<Record<HomeCategory, HomeIcon>> = {};
  if (icons !== undefined) {
    if (!isRecord(icons)) return { ok: false, problem: 'shape' };
    for (const [key, raw] of Object.entries(icons)) {
      if (!isCategory(key)) return { ok: false, problem: 'shape' };
      if (raw === '' || raw === undefined) continue;
      if (!isHomeIcon(raw)) return { ok: false, problem: 'icon' };
      iconsOut[key] = raw;
    }
  }
  return {
    ok: true,
    layout: {
      order: fullOrder(order),
      hidden,
      featured: featuredOut,
      emoji: emojiOut,
      icons: iconsOut,
      mapDefault,
    },
  };
}

/** A stored value read back: anything that does not pass is the default layout (a hand-edited row never breaks the page). */
export function readHomeLayout(value: unknown): HomeLayout {
  const r = cleanHomeLayout(value);
  return r.ok ? r.layout : DEFAULT_HOME_LAYOUT;
}

/** The sections to render, in order, without the hidden ones. */
export function visibleSections(layout: HomeLayout): HomeSection[] {
  return layout.order.filter((s) => !layout.hidden.includes(s));
}

/** The category tiles to render: the admin's choice or the default six. */
export function featuredCategories(layout: HomeLayout): readonly HomeCategory[] {
  return layout.featured ?? DEFAULT_FEATURED;
}
