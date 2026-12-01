import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { avatarFace, createUrlCache, photoErrorKey, squareCrop } from '../src/lib/ustaad/avatar';

const src = (p: string) => readFileSync(resolve(__dirname, '../src', p), 'utf8');
const locale = (l: 'en' | 'hi') =>
  JSON.parse(readFileSync(resolve(__dirname, `../../../packages/shared/src/i18n/${l}.json`), 'utf8')) as {
    ustaad: { card: Record<string, string> };
  };

describe('avatar face', () => {
  it('shows the photo only when there is one and it loaded', () => {
    expect(avatarFace('11111111-1111-4111-8111-111111111111', false)).toBe('photo');
    expect(avatarFace('11111111-1111-4111-8111-111111111111', true)).toBe('initials');
    expect(avatarFace(null, false)).toBe('initials');
    expect(avatarFace(undefined, false)).toBe('initials');
  });
});

describe('square crop', () => {
  it('centres on the short side and zooms in', () => {
    expect(squareCrop(1600, 1200, 1)).toEqual({ sx: 200, sy: 0, side: 1200 });
    expect(squareCrop(1200, 1600, 2)).toEqual({ sx: 300, sy: 500, side: 600 });
  });
  it('clamps the zoom and stays inside the picture', () => {
    expect(squareCrop(800, 800, 0.2).side).toBe(800);
    expect(squareCrop(800, 800, 99).side).toBe(267);
    expect(squareCrop(800, 800, Number.NaN).side).toBe(800);
    const c = squareCrop(333, 777, 2.5);
    expect(c.sx).toBeGreaterThanOrEqual(0);
    expect(c.sy + c.side).toBeLessThanOrEqual(777);
  });
});

describe('error codes and strings', () => {
  it('maps every refusal to a locale key', () => {
    expect(photoErrorKey('PHOTO_FLAGGED')).toBe('photoErrFlagged');
    expect(photoErrorKey('PHOTOS_OFF')).toBe('photoErrOff');
    expect(photoErrorKey('MEDIA_TOO_LARGE')).toBe('photoErrBig');
    expect(photoErrorKey('SOMETHING')).toBe('photoErrGeneric');
  });
  it('has the strings in English and Hindi', () => {
    for (const l of ['en', 'hi'] as const)
      for (const k of [
        'photoTitle',
        'photoHelp',
        'photoAdd',
        'photoChange',
        'photoRemove',
        'photoUse',
        'photoCancel',
        'photoZoom',
        'photoCropHelp',
        'photoPreviewAlt',
        'photoSaved',
        'photoRemoved',
        'photoErrFlagged',
        'photoErrOff',
        'photoErrBig',
        'photoErrBusy',
        'photoErrGeneric',
        'photoErrRead',
      ])
        expect(locale(l).ustaad.card[k], `${l} ${k}`).toBeTruthy();
  });
});

describe('signed url cache', () => {
  it('asks once per photo within the lifetime, again after it, and never keeps a failure', async () => {
    let t = 0;
    const fetchUrl = vi.fn((id: string) => Promise.resolve(id === 'bad' ? null : `https://x/${id}`));
    const c = createUrlCache(fetchUrl, () => t, 1000);
    await Promise.all([c.get('a'), c.get('a'), c.get('a')]);
    expect(fetchUrl).toHaveBeenCalledTimes(1);
    t = 1500;
    await c.get('a');
    expect(fetchUrl).toHaveBeenCalledTimes(2);
    await c.get('bad');
    await Promise.resolve();
    await c.get('bad');
    expect(fetchUrl.mock.calls.filter(([id]) => id === 'bad')).toHaveLength(2);
  });
});

describe('Avatar everywhere (source guard)', () => {
  it('has a fixed box, a lazy photo, an empty alt, and the initials stay underneath', () => {
    const s = src('components/ustaad/feed/social-common.tsx');
    expect(s).toContain('avatarFace');
    expect(s).toContain('alt=""');
    expect(s).toContain('IntersectionObserver');
  });
  it('passes the photo from every place that shows a member', () => {
    for (const f of [
      'components/ustaad/feed/post-card.tsx',
      'components/ustaad/feed/comments-sheet.tsx',
      'components/ustaad/feed/story-row.tsx',
      'components/ustaad/discover/discover-view.tsx',
      'components/ustaad/messages/thread-list.tsx',
      'components/ustaad/messages/thread-view.tsx',
      'components/ustaad/messages/new-thread.tsx',
      'components/ustaad/network/network-view.tsx',
    ])
      expect(src(f), f).toMatch(/<Avatar[^>]*photoMediaId/);
  });
});
