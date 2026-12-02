import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getImageProps } from 'next/image';
import { NextIntlClientProvider } from 'next-intl';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PRODUCT_PHOTO_WIDTHS } from '@mechdost/shared/product-photos';
import en from '../../../packages/shared/src/i18n/en.json';
import { ProductPhotoViewer } from '../src/components/catalogue/product-photo-viewer';
import { productPhotoLoader } from '../src/lib/product-photo-loader';
import { PHOTO_SIZES } from '../src/lib/product-photo-sizes';

/**
 * Product photo `sizes` (Q-IMG-1, decision 2026-12-03): the `sizes` string tells the browser how wide each picture is
 * drawn, so it picks a file from the srcset `getImageProps` builds through the shop loader. Too wide a `sizes` made a
 * 390 px phone at 2x and every tablet load the 1600 px file for the product page's largest paint.
 *
 * The pick model is the plain one (the smallest candidate at least slot x DPR, else the largest), which is what Safari
 * does; Chrome can choose one step lower (geometric mean of neighbours), never higher. Real-device picks are not
 * proven here.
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
  const candidates = (props.srcSet ?? '')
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

describe('product page main photo (the LCP image)', () => {
  const s = PHOTO_SIZES.hero;
  it('a 390 px phone at 2x and Lighthouse mobile (412 px, 1.75x) load the 800 px file once it exists', () => {
    expect(pick(s, 390, 2)).toBe(MID);
    expect(pick(s, 412, 1.75)).toBe(MID);
    expect(pick(s, 390, 1.5)).toBe(640);
  });
  it('a 3x phone still loads 1600 (Q-IMG-2, founder default: leave it)', () => {
    expect(pick(s, 390, 3)).toBe(1600);
  });
  it('a tablet in two columns no longer loads 1600 at 2x', () => {
    expect(pick(s, 820, 2)).toBe(MID);
    expect(pick(s, 768, 1)).toBe(640);
  });
  it('desktop keeps 640 at 1x and 1600 at 2x', () => {
    expect(pick(s, 1440, 1)).toBe(640);
    expect(pick(s, 1440, 2)).toBe(1600);
    expect(pick(s, 1024, 2)).toBe(1600);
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
