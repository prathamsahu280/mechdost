/**
 * The `sizes` of every product photo (Q-IMG-1, decision 2026-12-03): how wide each picture is drawn, so the browser
 * picks the right stored file (320 / 640 / 800 / 1600) from the srcset the shop loader builds. One table, checked by
 * `test/product-photo-sizes.test.ts` (slot x DPR per viewport). Page gutters are 5 % each side (`PageWidth`); the
 * `tab` breakpoint is 760 px and `nav` 1024 px (tokens.css). Strings only: no client code.
 */
export const PHOTO_SIZES = {
  /**
   * Product page main photo, the page's largest paint: one column on phones (90vw), two columns from the tablet width
   * (45vw), about 620 px beside the buying area on desktop. The same string as `fix/audit-batch-a`.
   */
  hero: '(min-width: 1024px) 620px, (min-width: 768px) 45vw, 90vw',
  /** Gallery thumbnails under the main photo. */
  thumb: '80px',
  /**
   * Product cards: one column under 480 px, two to 760 px, three (shop) or two (home, similar) to 1024 px, four
   * after. The 4:3 frame draws a square photo at three quarters of the card width, so 50vw / 30vw are generous.
   */
  card: '(min-width: 1024px) 280px, (min-width: 760px) 30vw, 50vw',
  /** Recommendation cards (same grid as the home and similar rows). */
  reco: '(min-width: 1024px) 240px, (min-width: 760px) 30vw, 50vw',
  /** Compare table column (max-w 13rem). */
  compare: '208px',
  /** Recently viewed strip: about 2.7 / 5 / 6 tiles across (founder 2026-12-13, tiles up to ~202 px). */
  recent: '(min-width: 1024px) 210px, (min-width: 640px) 20vw, 85px',
} as const;

/**
 * Phones never load more than the 800 px file (Q-IMG-2, founder 2026-12-03: "Cap phones at 800 px"). Under 768 px the
 * product page's large photos sit in a `<picture>` whose phone `<source>` lists only these stored widths, so a 3x phone
 * (slot x DPR about 1050-1160 px) takes 800 instead of 1600; from 768 px the `<img>` and its full srcset are unchanged.
 * `sizes` is the hero's own phone slot (90vw). `wideMedia` is the complement, for the large-screen preload.
 */
export const PHONE_PHOTO = {
  media: '(max-width: 767px)',
  wideMedia: '(min-width: 768px)',
  sizes: '90vw',
  widths: [320, 640, 800],
} as const;
