import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { USTAAD_CLIENT_EVENT_SCHEMAS } from '@mechdost/shared/ustaad/analytics';
import { DOUBLE_TAP_MS } from '@/lib/ustaad/reactions';
import {
  PHOTO_OPEN_DELAY_MS,
  ZOOM_MAX,
  clampPan,
  clampZoom,
  isSwipeDownClose,
  nextPhotoIndex,
  photoOpenDelay,
  pinchScale,
  swipeStep,
  zoomStep,
} from '@/lib/ustaad/photo-viewer';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// Founder 2026-11-30: tapping a photo on a Mechanic Network post did nothing; it could not be opened.
describe('full-screen post photos', () => {
  it('every feed photo is a button named "Open photo N of M" that opens the viewer', () => {
    const media = read('../src/components/ustaad/feed/post-media.tsx');
    expect(media).toContain('data-photo-open');
    expect(media).toContain("t('openPhoto', { n: i + 1, total })");
    expect(media).toContain('<PhotoViewer');
    expect(media).toContain("track('ustaad_photo_opened'");
    expect(en.ustaad.feed.openPhoto).toBe('Open photo {n} of {total}');
    expect(hi.ustaad.feed.openPhoto).toContain('{n}');
    expect(hi.ustaad.feed.closePhoto.length).toBeGreaterThan(0);
  });

  it('a double tap still likes: the open waits past the double-tap window, the second tap cancels it', () => {
    expect(PHOTO_OPEN_DELAY_MS).toBeGreaterThan(DOUBLE_TAP_MS);
    expect(photoOpenDelay(1)).toBe(PHOTO_OPEN_DELAY_MS);
    expect(photoOpenDelay(0)).toBe(0); // keyboard Enter / Space
    const media = read('../src/components/ustaad/feed/post-media.tsx');
    // The photo button is part of the photo for the double-tap wrapper, not a control that blocks it (redesign
    // 2026-11-30: the card's `useDoubleTap` covers the words and the photos).
    const hook = read('../src/components/ustaad/feed/use-double-tap.ts');
    expect(hook).toContain("const SKIP = 'button:not([data-photo-open]),a,input,label");
    expect(read('../src/components/ustaad/feed/post-card.tsx')).toMatch(/\{\.\.\.bodyTap\}/);
    expect(media).toMatch(/if \(pendingOpen\.current\) \{\s*clearTimeout\(pendingOpen\.current\);/);
  });

  it('moves between photos without wrapping and closes on a downward swipe only', () => {
    expect(nextPhotoIndex(0, -1, 3)).toBe(0);
    expect(nextPhotoIndex(1, 1, 3)).toBe(2);
    expect(nextPhotoIndex(2, 1, 3)).toBe(2);
    expect(isSwipeDownClose(10, 120)).toBe(true);
    expect(isSwipeDownClose(0, 40)).toBe(false);
    expect(isSwipeDownClose(150, 100)).toBe(false); // a sideways swipe moves photos
    expect(isSwipeDownClose(0, -200)).toBe(false);
  });

  it('the viewer is a modal dialog that closes by X, Escape and Back and gives focus back', () => {
    const viewer = read('../src/components/ustaad/feed/photo-viewer.tsx');
    expect(viewer).toContain('showModal()');
    expect(viewer).toContain('onCancel=');
    expect(viewer).toContain("t('closePhoto')");
    expect(viewer).toContain("window.addEventListener('popstate'");
    expect(viewer).toContain('history.pushState');
    const media = read('../src/components/ustaad/feed/post-media.tsx');
    expect(media).toContain('opener.current?.focus()');
  });

  it('the open is tracked with the photo count only', () => {
    const schema = USTAAD_CLIENT_EVENT_SCHEMAS.ustaad_photo_opened;
    expect(schema.safeParse({ photos: 3 }).success).toBe(true);
    expect(schema.safeParse({ photos: 3, mediaId: 'x' }).success).toBe(false);
  });
});

// Approved redesign 2026-11-30: "2 / 4" counter, pinch zoom 1–3×, swipe down follows the finger, desktop lightbox
// with arrows, keys and zoom buttons, double tap likes inside the viewer too.
describe('redesigned photo viewer', () => {
  it('zoom stays between fit and 3× for pinch and buttons', () => {
    expect(clampZoom(0.4)).toBe(1);
    expect(clampZoom(9)).toBe(ZOOM_MAX);
    expect(clampZoom(Number.NaN)).toBe(1);
    expect(pinchScale(1, 100, 200)).toBe(2);
    expect(pinchScale(2, 100, 400)).toBe(3);
    expect(pinchScale(2, 0, 50)).toBe(2);
    expect(zoomStep(1, 1)).toBe(1.5);
    expect(zoomStep(3, 1)).toBe(3);
    expect(zoomStep(1, -1)).toBe(1);
    expect(zoomStep(1.7, -1)).toBe(1);
  });

  it('a zoomed photo moves only as far as it sticks out', () => {
    expect(clampPan({ x: 500, y: -500 }, 2, { width: 200, height: 100 })).toEqual({ x: 100, y: -50 });
    expect(clampPan({ x: 30, y: 10 }, 1, { width: 200, height: 100 })).toEqual({ x: 0, y: 0 });
  });

  it('sideways swipes move photos, short or downward ones do not', () => {
    expect(swipeStep(-80, 10)).toBe(1);
    expect(swipeStep(80, 10)).toBe(-1);
    expect(swipeStep(40, 0)).toBe(0);
    expect(swipeStep(70, 120)).toBe(0);
  });

  it('shows the "2 / 4" counter, zoom buttons and a hint in both languages', () => {
    const viewer = read('../src/components/ustaad/feed/photo-viewer.tsx');
    expect(viewer).toContain("t('photoCount', { n: index + 1, total })");
    expect(viewer).toContain("t('zoomIn')");
    expect(viewer).toContain("t('zoomOut')");
    expect(viewer).toContain('u-bigheart');
    expect(viewer).toContain('prefers-reduced-motion');
    for (const b of [en, hi]) {
      expect(b.ustaad.feed.photoCount).toContain('{n}');
      expect(b.ustaad.feed.zoomIn.length).toBeGreaterThan(0);
      expect(b.ustaad.feed.zoomOut.length).toBeGreaterThan(0);
      expect(b.ustaad.feed.viewerHintTouch.length).toBeGreaterThan(0);
      expect(b.ustaad.feed.viewerHintKeys.length).toBeGreaterThan(0);
    }
  });
});
