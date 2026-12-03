import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getImageProps } from 'next/image';
import { NextIntlClientProvider } from 'next-intl';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PRODUCT_PHOTO_WIDTHS } from '@mechdost/shared/product-photos';
import en from '../../../packages/shared/src/i18n/en.json';
import { ProductPhoto } from '../src/components/catalogue/product-photo';
import { ProductPhotoViewer } from '../src/components/catalogue/product-photo-viewer';
import { productPhotoLoader } from '../src/lib/product-photo-loader';
import { PHONE_PHOTO, PHOTO_SIZES } from '../src/lib/product-photo-sizes';

/**
 * Product photo `sizes` (Q-IMG-1, decision 2026-12-03): the `sizes` string tells the browser how wide each picture is
 * drawn, so it picks a file from the srcset `getImageProps` builds through the shop loader. Too wide a `sizes` made a
 * 390 px phone at 2x and every tablet load the 1600 px file for the product page's largest paint.
 *
 * The pick model is the plain one (the smallest candidate at least slot x DPR, else the largest), which is what Safari
 * does; Chrome can choose one step lower (geometric mean of neighbours), never higher. Real-device picks are not
 * proven here.
 *
 * Q-IMG-2 (founder 2026-12-03, "Cap phones at 800 px"): the product page's large photos are rendered for real and the
 * pick follows the `<picture>` the server sends (phone `<source>` under 768 px, else the `<img>`), so what ships is
 * what is tested, preloads included.
 */
const has800 = (PRODUCT_PHOTO_WIDTHS as readonly number[]).includes(800);
/** The file a phone at about 2x gets once the 800 px size is merged (perf/photo-800); 1600 before it. */
const MID = has800 ? 800 : 1600;

/** The slot width (CSS px) a `sizes` string gives at a viewport width: `(min-width: Npx) X, …, default`. */
function slot(sizes: string, viewport: number): number {
  for (const part of sizes.split(',').map((s) => s.trim())) {
    const m = /^(?:\((min|max)-width:\s*(\d+)px\)\s+)?(\d+(?:\.\d+)?)(vw|px)$/.exec(part);
    if (!m) throw new Error(`unparsed sizes part: ${part}`);
    const [, kind, bound, value, unit] = m;
    const matches =
      kind === undefined || (kind === 'min' ? viewport >= Number(bound) : viewport <= Number(bound));
    if (matches) return unit === 'vw' ? (Number(value) * viewport) / 100 : Number(value);
  }
  throw new Error('no default in sizes');
}

/** The stored file (px) the browser loads for a photo with these `sizes` at a viewport and device pixel ratio. */
function pick(sizes: string, viewport: number, dpr: number): number {
  const { props } = getImageProps({
    src: '0190a2b3-0000-7000-8000-000000000001',
    alt: '',
    width: 1600,
    height: 1600,
    sizes,
    loader: productPhotoLoader,
  });
  return pickFrom(props.srcSet ?? '', sizes, viewport, dpr);
}

/** The file (px) a browser picks from a `srcset`: the smallest candidate at least slot x DPR, else the largest. */
function pickFrom(srcSet: string, sizes: string, viewport: number, dpr: number): number {
  const candidates = srcSet
    .split(', ')
    .map((c) => {
      const [url = '', w = ''] = c.split(' ');
      return { file: Number(url.split('/').pop()), w: Number(w.replace('w', '')) };
    })
    .sort((a, b) => a.w - b.w);
  const need = slot(sizes, viewport) * dpr;
  const chosen = candidates.find((c) => c.w >= need) ?? candidates[candidates.length - 1];
  if (!chosen) throw new Error('empty srcset');
  return chosen.file;
}

const HERO_PHOTO = {
  path: '0190a2b3-0000-7000-8000-000000000001',
  alt: 'Front',
  width: 1600,
  height: 1600,
  lqip: null,
};

/** The product page main photo as the server renders it (a whole document, so React's hoisted preloads show). */
function heroHtml(priority: boolean): string {
  return renderToStaticMarkup(
    createElement(
      'html',
      null,
      createElement('head'),
      createElement(
        'body',
        null,
        createElement(ProductPhoto, {
          photo: HERO_PHOTO,
          size: 'hero',
          sizes: PHOTO_SIZES.hero,
          priority,
          phoneCap: true,
        }),
      ),
    ),
  );
}

/** An attribute of a tag (React writes `srcSet`, `imageSrcSet`; HTML attribute names are case-insensitive). */
function attr(tag: string, name: string): string | undefined {
  return new RegExp(`\\s${name}="([^"]*)"`, 'i').exec(tag)?.[1]?.replaceAll('&amp;', '&');
}

const tagOf = (html: string, name: string): string => new RegExp(`<${name}[^>]*>`, 'i').exec(html)?.[0] ?? '';

/**
 * What a browser loads for the rendered main photo: the `<source>` when its `(max-width: N px)` matches the viewport,
 * else the `<img>` (Q-IMG-2: phones under 768 px get a source that lists 320 / 640 / 800 only).
 */
function pickHero(viewport: number, dpr: number): number {
  const html = heroHtml(true);
  const source = tagOf(html, 'source');
  const max = /\(max-width:\s*(\d+)px\)/.exec(attr(source, 'media') ?? '')?.[1];
  const tag = source && max !== undefined && viewport <= Number(max) ? source : tagOf(html, 'img');
  return pickFrom(attr(tag, 'srcSet') ?? '', attr(tag, 'sizes') ?? '', viewport, dpr);
}

describe('product page main photo (the LCP image)', () => {
  it('phones never load more than the 800 px file, even at 3x (Q-IMG-2, founder 2026-12-03)', () => {
    expect(pickHero(390, 3)).toBe(800);
    expect(pickHero(430, 3)).toBe(800);
    expect(pickHero(412, 2.625)).toBe(800);
    expect(pickHero(744, 2)).toBe(800); // iPad mini portrait is under 768 px: capped too
    expect(pickHero(767, 3)).toBe(800);
  });
  it('a 390 px phone at 2x and Lighthouse mobile (412 px, 1.75x) load the 800 px file; 1.5x loads 640', () => {
    expect(pickHero(390, 2)).toBe(800);
    expect(pickHero(412, 1.75)).toBe(800);
    expect(pickHero(390, 1.5)).toBe(640);
  });
  it('from 768 px nothing changes: tablets in two columns and desktops pick as before', () => {
    for (const [vw, dpr] of [
      [768, 1],
      [768, 2],
      [820, 2],
      [844, 3], // a 3x phone in landscape is wider than 767 px: still 1600 (documented)
      [1024, 2],
      [1440, 1],
      [1440, 2],
    ] as const) {
      expect(pickHero(vw, dpr), `${String(vw)} px at ${String(dpr)}x`).toBe(pick(PHOTO_SIZES.hero, vw, dpr));
    }
    expect(pickHero(768, 1)).toBe(640);
    expect(pickHero(768, 2)).toBe(MID);
    expect(pickHero(820, 2)).toBe(MID);
    expect(pickHero(844, 3)).toBe(1600);
    expect(pickHero(1024, 2)).toBe(1600);
    expect(pickHero(1440, 1)).toBe(640);
    expect(pickHero(1440, 2)).toBe(1600);
  });
  it('the phone source lists only stored sizes up to 800, at the hero phone slot', () => {
    const source = tagOf(heroHtml(false), 'source');
    expect(attr(source, 'media')).toBe(PHONE_PHOTO.media);
    expect(attr(source, 'sizes')).toBe(PHONE_PHOTO.sizes);
    const widths = (attr(source, 'srcSet') ?? '')
      .split(', ')
      .map((c) => Number(c.split(' ')[1]?.replace('w', '')));
    expect(widths).toEqual([320, 640, 800]);
    for (const w of widths) expect(PRODUCT_PHOTO_WIDTHS as readonly number[]).toContain(w);
    // The phone `sizes` is the hero's own phone slot, so the source and the <img> agree on the drawn width.
    for (const vw of [360, 390, 430, 767])
      expect(slot(PHONE_PHOTO.sizes, vw)).toBe(slot(PHOTO_SIZES.hero, vw));
  });
  it('the first photo keeps high priority, eager loading and width/height (no CLS), in a layout-neutral <picture>', () => {
    const html = heroHtml(true);
    const img = tagOf(html, 'img');
    expect(attr(img, 'fetchPriority')).toBe('high');
    expect(attr(img, 'loading')).not.toBe('lazy');
    expect(attr(img, 'width')).toBe('1600');
    expect(attr(img, 'height')).toBe('1600');
    expect(html).toContain('<picture class="contents">');
  });
  it('preloads one file set per screen width, each equal to what the page then uses (no double download)', () => {
    const html = heroHtml(true);
    const links = html.match(/<link rel="preload" as="image"[^>]*>/gi) ?? [];
    expect(links).toHaveLength(2);
    const source = tagOf(html, 'source');
    const img = tagOf(html, 'img');
    const phone = links.find((l) => attr(l, 'media') === PHONE_PHOTO.media) ?? '';
    const wide = links.find((l) => attr(l, 'media') === PHONE_PHOTO.wideMedia) ?? '';
    expect(attr(phone, 'imageSrcSet')).toBe(attr(source, 'srcSet'));
    expect(attr(phone, 'imageSizes')).toBe(attr(source, 'sizes'));
    expect(attr(wide, 'imageSrcSet')).toBe(attr(img, 'srcSet'));
    expect(attr(wide, 'imageSizes')).toBe(attr(img, 'sizes'));
    for (const l of links) expect(attr(l, 'fetchPriority')).toBe('high');
  });
  it('the other gallery photos are capped too, but lazy and never preloaded', () => {
    const html = heroHtml(false);
    expect(html).not.toContain('rel="preload"');
    expect(tagOf(html, 'source')).not.toBe('');
    expect(attr(tagOf(html, 'img'), 'loading')).toBe('lazy');
  });
  it('a broken photo inside <picture> still shows the placeholder (globals.css sibling rule)', () => {
    const css = readFileSync(join(__dirname, '..', 'src', 'app', '[locale]', 'globals.css'), 'utf8');
    expect(css).toContain('picture:has(> img[data-img-broken]) + [data-img-fallback-placeholder]');
  });
  it('the product page passes phoneCap to the large gallery photos only', () => {
    const page = readFileSync(
      join(__dirname, '..', 'src', 'app', '[locale]', 'shop', '[slug]', 'page.tsx'),
      'utf8',
    );
    expect(page).toMatch(/sizes=\{PHOTO_SIZES\.hero\}\s+phoneCap/);
    expect(page).not.toMatch(/sizes=\{PHOTO_SIZES\.thumb\}\s+phoneCap/);
  });
});

describe('cards and small pictures never load a large file', () => {
  it('product and recommendation cards stay on 640 or less on phones, tablets and desktops', () => {
    for (const s of [PHOTO_SIZES.card, PHOTO_SIZES.reco]) {
      for (const [vw, dpr] of [
        [390, 3],
        [390, 2],
        [820, 2],
        [1024, 2],
        [1440, 2],
        [1440, 1],
      ] as const) {
        expect(pick(s, vw, dpr), `${s} at ${String(vw)} px, ${String(dpr)}x`).toBeLessThanOrEqual(640);
      }
    }
  });
  it('thumbnails take 320 and the compare column 640, even at 3x', () => {
    expect(pick(PHOTO_SIZES.thumb, 390, 3)).toBe(320);
    expect(pick(PHOTO_SIZES.recent, 390, 3)).toBe(320);
    expect(pick(PHOTO_SIZES.compare, 390, 3)).toBe(640);
    expect(pick(PHOTO_SIZES.compare, 1440, 1)).toBe(320);
  });
});

describe('every product photo uses the shared sizes', () => {
  const src = (...p: string[]) => readFileSync(join(__dirname, '..', 'src', ...p), 'utf8');
  it.each([
    [
      ['app', '[locale]', 'shop', '[slug]', 'page.tsx'],
      ['hero', 'thumb'],
    ],
    [['components', 'catalogue', 'product-card.tsx'], ['card']],
    [['components', 'catalogue', 'recommendations-core.tsx'], ['reco']],
    [['components', 'catalogue', 'compare-table.tsx'], ['compare']],
    [['components', 'personalisation', 'recent-card.tsx'], ['recent']],
  ])('%s', (path, keys) => {
    const code = src(...path);
    for (const k of keys) expect(code).toContain(`PHOTO_SIZES.${k}`);
    expect(code).not.toMatch(/sizes="[^"]*vw/);
  });
});

describe('full-photo viewer', () => {
  it('always loads the 1600 px copy (spec 02, decision 2026-11-24), with no srcset that could pick 800', () => {
    const html = renderToStaticMarkup(
      createElement(NextIntlClientProvider, {
        locale: 'en',
        timeZone: 'Asia/Kolkata',
        messages: en,
        children: createElement(ProductPhotoViewer, {
          photos: [{ path: 'p1', alt: 'Front', width: 1600, height: 1600, lqip: null }],
          fallbackKind: 'part',
          index: 0,
          onIndex: () => undefined,
          onClose: () => undefined,
        }),
      }),
    );
    const img = /<img[^>]*>/.exec(html)?.[0] ?? '';
    expect(img).toMatch(/src="[^"]*\/v1\/product-photos\/p1\/1600"/);
    expect(img.toLowerCase()).not.toContain('srcset');
  });
});
