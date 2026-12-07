/**
 * Ustaad of the Month image route (security review 2026-12-08): the PNG is never cached by a shared cache
 * (`next/og` sets a lowercase public, immutable cache header that must be replaced, not merged), the photo is fetched
 * only from the media origins (no redirects, 5 s timeout), bad input is refused before any call.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const AWARD = '0190a000-0000-7000-8000-000000000001';
const SHARE = {
  awardId: AWARD,
  month: '2026-11',
  monthNameEn: 'November 2026',
  monthNameHi: 'नवंबर 2026',
  city: { code: 'RPR', name: 'Raipur', nameHi: 'रायपुर' },
  shownName: 'R. S.',
  shownNameHi: null,
  initialsOnly: true,
  photoUrl: null as string | null,
  captionEn: 'x',
  captionHi: 'y',
};

let GET: (req: Request) => Promise<Response>;
const calls: string[] = [];

beforeAll(async () => {
  process.env.NEXT_PUBLIC_API_URL = 'https://api.example.test';
  process.env.NEXT_PUBLIC_USTAAD_MEDIA_ORIGINS = 'https://media.example.test';
  ({ GET } = await import('../src/app/api/ustaad-month-image/route'));
});
afterEach(() => {
  vi.unstubAllGlobals();
  calls.length = 0;
});

function stubFetch(share: typeof SHARE) {
  vi.stubGlobal('fetch', (url: string | URL) => {
    calls.push(String(url));
    if (String(url).startsWith('https://api.example.test/'))
      return Promise.resolve(
        new Response(JSON.stringify(share), { headers: { 'content-type': 'application/json' } }),
      );
    return Promise.resolve(new Response('no', { status: 404 }));
  });
}

const req = (q: string, auth = 'Bearer t') =>
  new Request(`https://www.example.test/api/ustaad-month-image?${q}`, {
    headers: auth ? { authorization: auth } : {},
  });

describe('image route', () => {
  it('refuses bad input before any call', async () => {
    stubFetch(SHARE);
    expect((await GET(req('award=x&format=portrait'))).status).toBe(400);
    expect((await GET(req(`award=${AWARD}&format=story`))).status).toBe(400);
    expect((await GET(req(`award=${AWARD}&format=square`, ''))).status).toBe(401);
    expect(calls).toEqual([]);
  });

  it('answers a private, never-stored PNG', async () => {
    stubFetch(SHARE);
    const res = await GET(req(`award=${AWARD}&format=square`));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(res.headers.get('cache-control')).not.toContain('public');
  }, 60_000);

  it('never fetches a photo from outside the media origins', async () => {
    stubFetch({ ...SHARE, initialsOnly: false, photoUrl: 'https://evil.example.test/p.jpg' });
    const res = await GET(req(`award=${AWARD}&format=portrait`));
    expect(res.status).toBe(200);
    expect(calls.some((u) => u.includes('evil.example.test'))).toBe(false);
  }, 60_000);
});
