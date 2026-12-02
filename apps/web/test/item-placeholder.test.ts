/**
 * The "no picture" system (founder 2026-12-02, decisions "One placeholder for items without a picture"): the icon
 * comes from the category code, never free text; a broken picture falls back to the placeholder before React runs.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { CATEGORY_KEYS, CATEGORY_SLUGS } from '../src/demo/categories';
import { INLINE_SCRIPT_HASHES } from '../src/lib/csp';
import { createHash } from 'node:crypto';
import {
  CATEGORY_SLUG_KIND,
  IMG_BROKEN_ATTR,
  IMG_FALLBACK_ATTR,
  IMG_FALLBACK_SCRIPT,
  PICTURE_FRAME,
  PLACEHOLDER_KINDS,
  placeholderKindFor,
  vehiclePlaceholderKind,
} from '../src/lib/item-placeholder';
import { CATEGORY_KEY_KIND } from '../src/lib/picture-frame';

const web = (p: string) => readFileSync(join(__dirname, '..', 'src', p), 'utf8');

/** Every category live on mechdost.com on 2026-12-02 (GET /v1/catalogue/categories), with its parent. */
const LIVE: readonly (readonly [string, string | null])[] = [
  ['tyres', null],
  ['car-suv-tyres', 'tyres'],
  ['two-wheeler-tyres', 'tyres'],
  ['truck-bus-tyres', 'tyres'],
  ['light-commercial-tyres', 'tyres'],
  ['farm-tyres', 'tyres'],
  ['otr-tyres', 'tyres'],
  ['three-wheeler-tyres', 'tyres'],
  ['tubes-flaps', 'tyres'],
  ['industrial-tyres', 'tyres'],
  ['lubricants', null],
  ['car-engine-oil', 'lubricants'],
  ['brake-fluid-fork-oil', 'lubricants'],
  ['tractor-agri-oils', 'lubricants'],
  ['coolants', 'lubricants'],
  ['diesel-engine-oil', 'lubricants'],
  ['gear-oils', 'lubricants'],
  ['greases', 'lubricants'],
  ['heavy-duty-oils', 'lubricants'],
  ['motorcycle-oil', 'lubricants'],
  ['speciality-oils', 'lubricants'],
  ['batteries', null],
  ['two-wheeler-batteries', 'batteries'],
  ['three-wheeler-batteries', 'batteries'],
  ['battery-accessories', 'batteries'],
  ['cv-batteries', 'batteries'],
  ['car-suv-batteries', 'batteries'],
  ['e-rickshaw-batteries', 'batteries'],
  ['genset-batteries', 'batteries'],
  ['inverter-ups', 'batteries'],
  ['inverter-batteries', 'batteries'],
  ['tractor-batteries', 'batteries'],
  ['earth-moving-batteries', 'batteries'],
  ['industrial-batteries', 'batteries'],
  ['bearings', null],
  ['filters', null],
  ['spare-parts', null],
  ['accessories', null],
  ['car-care-products', 'accessories'],
  ['cleaners-shampoos', 'accessories'],
  ['cloths-accessories', 'accessories'],
  ['coatings', 'accessories'],
  ['care-greases', 'accessories'],
  ['polishes-waxes', 'accessories'],
  ['aerosol-sprays', 'accessories'],
  ['workshop-tools', null],
  ['ev-essentials', null],
  ['home-power', null],
];

const FAMILY: Record<string, string> = {
  tyres: 'tyre',
  lubricants: 'lubricant',
  batteries: 'battery',
  accessories: 'accessory',
};

describe('category code → icon', () => {
  it('every live category is in the table, and a sub-category draws its family icon', () => {
    for (const [slug, parent] of LIVE) {
      expect(CATEGORY_SLUG_KIND[slug], slug).toBeDefined();
      if (parent) expect(placeholderKindFor({ slug }), slug).toBe(FAMILY[parent]);
    }
  });

  it('the live bug: "Motorcycle oil" draws the oil bottle, not the generic part', () => {
    expect(placeholderKindFor({ slug: 'motorcycle-oil' })).toBe('lubricant');
  });

  it('"Brake fluid & fork oil" is a lubricant (table first), not a brake', () => {
    expect(placeholderKindFor({ slug: 'brake-fluid-fork-oil' })).toBe('lubricant');
  });

  it('every demo category key has an icon that is not the generic part, except spare parts', () => {
    for (const key of CATEGORY_KEYS) {
      const kind = placeholderKindFor({ slug: CATEGORY_SLUGS[key] });
      expect(kind === 'part', key).toBe(key === 'spareParts');
    }
  });

  it('a parent slug, when a caller passes one, decides for an unknown sub-category', () => {
    expect(placeholderKindFor({ slug: 'premium-range-x', parentSlug: 'tyres' })).toBe('tyre');
    expect(placeholderKindFor({ slug: 'zz-new', parentSlug: 'lubricants' })).toBe('lubricant');
  });

  it('without a parent, the code words of the slug pick the family', () => {
    expect(placeholderKindFor({ slug: 'brake-pads' })).toBe('brake');
    expect(placeholderKindFor({ slug: 'spark-plugs-2w' })).toBe('sparkPlug');
    expect(placeholderKindFor({ slug: 'headlight-bulbs' })).toBe('lighting');
    expect(placeholderKindFor({ slug: 'chain-sprocket-kits' })).toBe('chain');
    expect(placeholderKindFor({ slug: 'cabin-filters' })).toBe('filter');
    expect(placeholderKindFor({ slug: 'scooter-tyres' })).toBe('tyre');
    expect(placeholderKindFor({ slug: 'agm-batteries' })).toBe('battery');
  });

  it("the cart's demo-key icons agree with the slug table", () => {
    for (const key of CATEGORY_KEYS)
      expect(CATEGORY_KEY_KIND[key], key).toBe(placeholderKindFor({ slug: CATEGORY_SLUGS[key] }));
  });

  it('only whole words count, and anything unknown is the generic part', () => {
    expect(placeholderKindFor({ slug: 'light-commercial-batteries' })).toBe('battery');
    expect(placeholderKindFor({ slug: 'light-truck-parts' })).toBe('part'); // "light" alone is not a bulb
    expect(placeholderKindFor({ slug: 'toolkit-bags' })).toBe('part'); // "toolkit" is not "tool"
    expect(placeholderKindFor({ slug: 'wiring' })).toBe('part');
    expect(placeholderKindFor({ slug: '' })).toBe('part');
    expect(placeholderKindFor({ slug: null })).toBe('part');
  });

  it('every kind in the table is a known kind, and the component draws every kind', () => {
    const comp = web('components/ui/item-placeholder.tsx');
    for (const kind of Object.values(CATEGORY_SLUG_KIND)) expect(PLACEHOLDER_KINDS).toContain(kind);
    for (const kind of PLACEHOLDER_KINDS) expect(comp, kind).toMatch(new RegExp(`\\n  ${kind}: \\(`));
  });

  it('vehicle type codes map to the 2W / 3W / 4W drawings', () => {
    expect(vehiclePlaceholderKind('2W')).toBe('vehicle2w');
    expect(vehiclePlaceholderKind('3W')).toBe('vehicle3w');
    expect(vehiclePlaceholderKind('4W')).toBe('vehicle4w');
    expect(vehiclePlaceholderKind(null)).toBe('vehicle4w');
  });

  it('client lists import only the light module (slug table and script stay out of their bundles)', () => {
    for (const f of [
      'components/commerce/cart-view.tsx',
      'components/catalogue/search-suggest.tsx',
      'components/account/wishlist-section-api.tsx',
      'components/catalogue/product-photo-viewer.tsx',
      'components/catalogue/product-gallery.tsx',
      'components/ui/item-placeholder.tsx',
    ])
      expect(web(f), f).not.toMatch(/lib\/item-placeholder'/);
  });

  it('the icon is never chosen from a translated name or other free text', () => {
    const src = web('lib/item-placeholder.ts');
    expect(src).not.toMatch(/\.name\b/);
  });
});

describe('placeholder and photo share one frame (no layout shift)', () => {
  it('ProductPhoto and ItemPlaceholder both size from PICTURE_FRAME', () => {
    expect(web('components/catalogue/product-photo.tsx')).toMatch(/PICTURE_FRAME\[size\]/);
    expect(web('components/ui/item-placeholder.tsx')).toMatch(/PICTURE_FRAME\[size\]/);
    expect(PICTURE_FRAME.card).toContain('aspect-[4/3]');
    expect(PICTURE_FRAME.hero).toContain('aspect-square');
    expect(PICTURE_FRAME.thumb).toContain('aspect-square');
  });

  it('a long brand never widens the card (audit SHOP-CARD-030: the nowrap caption pushed the grid open)', () => {
    expect(web('components/ui/item-placeholder.tsx')).toMatch(/\[contain:inline-size\]/);
  });

  it('the drawing is artwork, exempt from the UI icon-size gate (audit API-PDP-GALLERY-003: thumbnails in buttons)', () => {
    expect(web('components/ui/item-placeholder.tsx')).toMatch(/data-consistency-exempt="placeholder artwork/);
  });

  it('no "image coming soon" text and no emoji in the placeholder', () => {
    const comp = web('components/ui/item-placeholder.tsx');
    expect(comp).not.toMatch(/coming soon/i);
    expect(comp).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it('the old blueprint artwork is gone from the product screens', () => {
    for (const f of [
      'components/catalogue/product-card.tsx',
      'components/catalogue/compare-table.tsx',
      'components/catalogue/recommendations-core.tsx',
      'components/personalisation/recent-card.tsx',
      'components/commerce/cart-view.tsx',
      'app/[locale]/shop/[slug]/page.tsx',
    ])
      expect(web(f), f).not.toMatch(/ProductVisual/);
  });
});

/** Runs the pre-paint script against a fake document and returns its two capture listeners. */
function install() {
  const listeners: Record<string, { fn: (e: unknown) => void; capture: unknown }> = {};
  runInNewContext(IMG_FALLBACK_SCRIPT, {
    document: {
      addEventListener: (type: string, fn: (e: unknown) => void, capture: unknown) => {
        listeners[type] = { fn, capture };
      },
    },
  });
  return listeners;
}

function fakeImg(tag = 'IMG', marked = true) {
  const attrs = new Map<string, string>(marked ? [[IMG_FALLBACK_ATTR, '']] : []);
  return {
    tagName: tag,
    hasAttribute: (n: string) => attrs.has(n),
    setAttribute: (n: string, v: string) => attrs.set(n, v),
    removeAttribute: (n: string) => attrs.delete(n),
    attrs,
  };
}

describe('onError fallback (pre-paint script)', () => {
  it('listens to error and load in the capture phase (they do not bubble)', () => {
    const l = install();
    expect(l.error?.capture).toBe(true);
    expect(l.load?.capture).toBe(true);
  });

  it('a marked picture that fails is flagged, so the CSS shows the placeholder', () => {
    const l = install();
    const img = fakeImg();
    l.error?.fn({ type: 'error', target: img });
    expect(img.attrs.has(IMG_BROKEN_ATTR)).toBe(true);
  });

  it('a later source that loads clears the flag (a reused <img> in a gallery or list)', () => {
    const l = install();
    const img = fakeImg();
    l.error?.fn({ type: 'error', target: img });
    l.load?.fn({ type: 'load', target: img });
    expect(img.attrs.has(IMG_BROKEN_ATTR)).toBe(false);
  });

  it('unmarked pictures (Mechanic Network, tickets) and other elements are left alone', () => {
    const l = install();
    const plain = fakeImg('IMG', false);
    const script = fakeImg('SCRIPT', true);
    l.error?.fn({ type: 'error', target: plain });
    l.error?.fn({ type: 'error', target: script });
    l.error?.fn({ type: 'error', target: null });
    expect(plain.attrs.has(IMG_BROKEN_ATTR)).toBe(false);
    expect(script.attrs.has(IMG_BROKEN_ATTR)).toBe(false);
  });

  it('is in the root layout head and allowed by the CSP hash list', () => {
    expect(web('app/[locale]/layout.tsx')).toMatch(/__html: IMG_FALLBACK_SCRIPT/);
    const hash = `'sha256-${createHash('sha256').update(IMG_FALLBACK_SCRIPT).digest('base64')}'`;
    expect(INLINE_SCRIPT_HASHES).toContain(hash);
  });

  it('the CSS swaps a flagged picture for the placeholder right after it', () => {
    const css = web('app/[locale]/globals.css');
    expect(css).toMatch(/\[data-img-fallback-placeholder\]\s*\{\s*display: none;/);
    expect(css).toMatch(/img\[data-img-broken\]\s*\{\s*visibility: hidden;/);
    expect(css).toMatch(/img\[data-img-broken\] \+ \[data-img-fallback-placeholder\]\s*\{\s*display: flex;/);
  });

  it('every product picture carries the marker and its placeholder', () => {
    const photo = web('components/catalogue/product-photo.tsx');
    expect(photo).toMatch(/\[IMG_FALLBACK_ATTR\]: ''/);
    expect(photo).toMatch(/<ItemPlaceholder[^>]*fallback \/>/);
    const viewer = web('components/catalogue/product-photo-viewer.tsx');
    expect(viewer).toMatch(/\[IMG_FALLBACK_ATTR\]: ''/);
    expect(viewer).toMatch(
      /<ItemPlaceholder kind=\{fallbackKind\} size="hero" label=\{photo\.alt\} fallback \/>/,
    );
    for (const f of [
      'components/catalogue/search-suggest.tsx',
      'components/account/wishlist-section-api.tsx',
    ]) {
      const s = web(f);
      expect(s, f).toMatch(/\[IMG_FALLBACK_ATTR\]: ''/);
      expect(s, f).toMatch(/<ItemPlaceholder kind="part" size="thumb" fallback \/>/);
    }
  });
});
