import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { lightboxItem } from '../src/components/ustaad/media/lightbox';

const src = (p: string) => readFileSync(resolve(__dirname, '../src', p), 'utf8');
const json = (l: 'en' | 'hi') =>
  JSON.parse(readFileSync(resolve(__dirname, `../../../packages/shared/src/i18n/${l}.json`), 'utf8')) as {
    ustaad: { messages: Record<string, string>; feed: Record<string, string> };
  };

/** Founder video 2026-12-01: "tapping a photo in a conversation does nothing". */
describe('photos outside posts open the shared viewer', () => {
  it('builds viewer items from ids, in order', () => {
    expect(lightboxItem('a', 0)).toMatchObject({ mediaId: 'a', kind: 'image', position: 0 });
    expect(lightboxItem('b', 1).position).toBe(1);
  });
  it('the lightbox reuses the feed viewer (no second viewer) and returns focus to the opener', () => {
    const l = src('components/ustaad/media/lightbox.tsx');
    expect(l).toContain("import('../feed/photo-viewer')");
    // After the modal viewer has unmounted (the page behind it is inert until then), not in the same tick.
    expect(l).toContain('requestAnimationFrame');
    expect(l).toContain('el?.focus()');
  });
  it('a chat photo is a button named "Open photo" over all photos of the conversation', () => {
    const v = src('components/ustaad/messages/thread-view.tsx');
    expect(v).toContain('useLightbox(photoIds)');
    expect(v).toContain("aria-label={t('openPhoto')}");
    expect(v).toContain('data-photo-open');
    expect(v).toContain('{lightbox.viewer}');
  });
  it('a post photo returns focus a frame after the modal viewer closes', () => {
    const p = src('components/ustaad/feed/post-media.tsx');
    expect(p).toMatch(
      /setViewing\(null\);[\s\S]{0,260}requestAnimationFrame\(\(\) => \{\s*opener\.current\?\.focus\(\)/,
    );
  });
  it('a photo in a reply opens it too (through the lightbox, which restores focus the same way)', () => {
    const c = src('components/ustaad/feed/comments-sheet.tsx');
    expect(c).toContain('useLightbox(');
    expect(c).toContain("aria-label={t('openPhotoOne')}");
  });
  it('the new names exist in English and Hindi', () => {
    for (const l of ['en', 'hi'] as const) {
      expect(json(l).ustaad.messages.openPhoto).toBeTruthy();
      expect(json(l).ustaad.feed.openPhotoOne).toBeTruthy();
    }
  });
});
