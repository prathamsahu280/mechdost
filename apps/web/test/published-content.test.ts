import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';

vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useSelectedLayoutSegment: () => null,
}));

/** The data mode is read at import time, so each case loads a fresh copy. */
async function load(mode: 'api' | 'demo') {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_DATA_MODE', mode);
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.test/');
  return import('../src/lib/published-content');
}
const answer = (body: unknown, status = 200) =>
  vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status })));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('the texts staff published, for the strip at the top', () => {
  it('a published text wins; the page language and the city are asked for; other keys are left out', async () => {
    const fetchMock = answer({
      content: {
        'announcement.orders': '  Launch offer:  ₹100 off ',
        'hero.lead': 'x',
        'announcement.nope': 'y',
      },
    });
    vi.stubGlobal('fetch', fetchMock);
    const { publishedContent, ANNOUNCEMENT_KEYS } = await load('api');
    expect(ANNOUNCEMENT_KEYS).toEqual(['announcement.orders', 'announcement.workshops']);
    expect(await publishedContent('hi', ANNOUNCEMENT_KEYS)).toEqual({
      'announcement.orders': 'Launch offer: ₹100 off',
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      { next: { revalidate: number; tags: string[] } },
    ];
    expect(url).toBe('https://api.example.test/v1/content?locale=hi&city=RPR');
    // Publish in the admin renews this tag, so the text is there with the next visit.
    expect(init.next).toEqual({ revalidate: 60, tags: ['content'] });
  });

  it('nothing published, an empty text, the demo build, a failed, slow or malformed answer: the built-in text', async () => {
    const demo = vi.fn();
    vi.stubGlobal('fetch', demo);
    const inDemo = await load('demo');
    expect(await inDemo.publishedContent('en', inDemo.ANNOUNCEMENT_KEYS)).toEqual({});
    expect(demo).not.toHaveBeenCalled();
    const { publishedContent, ANNOUNCEMENT_KEYS } = await load('api');
    for (const fetchMock of [
      answer({ content: {} }),
      answer({ content: { 'announcement.orders': '   ', 'announcement.workshops': 7 } }),
      answer({ error: { code: 'INTERNAL' } }, 500),
      answer({ content: [1] }),
      answer('text'),
      vi.fn(() => Promise.reject(new Error('timeout'))),
    ]) {
      vi.stubGlobal('fetch', fetchMock);
      expect(await publishedContent('en', ANNOUNCEMENT_KEYS)).toEqual({});
    }
  });
});

describe('the strip', () => {
  const drawn = async (
    mode: 'api' | 'demo',
    locale: 'en' | 'hi',
    published?: Record<string, string>,
  ): Promise<string> => {
    await load(mode);
    const { AnnouncementBar } = await import('../src/components/site/header');
    const messages = locale === 'en' ? en : hi;
    const region = locale === 'en' ? 'Raipur' : 'रायपुर';
    return renderToStaticMarkup(
      createElement(
        NextIntlClientProvider,
        { locale, messages, children: undefined },
        createElement(AnnouncementBar, { region, ...(published ? { published } : {}) }),
      ),
    );
  };

  it('shows the published text, each one for itself, and the built-in one otherwise, in both languages', async () => {
    const own = await drawn('api', 'en');
    expect(own).toContain('Product orders by confirmation');
    expect(own).toContain('Workshop requests in Raipur');
    const one = await drawn('api', 'en', { 'announcement.orders': 'Free fitting this week' });
    expect(one).toContain('Free fitting this week');
    expect(one).not.toContain('Product orders by confirmation');
    expect(one).toContain('Workshop requests in Raipur');
    expect(await drawn('api', 'hi')).toContain('रायपुर में वर्कशॉप अनुरोध');
    // The demo has no published texts; the built-in ones are the first thing its page shows.
    expect(await drawn('demo', 'en')).toContain('Product orders by confirmation');
  });

  it('a long first text stands alone on a phone and in sentence case; a label keeps the small capitals', async () => {
    const long = await drawn('api', 'en', {
      'announcement.orders': 'Launch offer: ₹100 off your first order on products worth ₹2,000+, till 5 Jan',
    });
    expect(long).toContain('normal-case');
    expect(long).toContain('line-clamp-2');
    expect(long).toMatch(/hidden nav:inline-flex/);
    const short = await drawn('api', 'en');
    expect(short).not.toContain('normal-case');
    expect(short).not.toMatch(/hidden nav:inline-flex/);
    // One height for both: two lines on phones, one from 760 px.
    for (const page of [long, short]) expect(page).toContain('min-h-9');
    for (const page of [long, short]) expect(page).toContain('tab:min-h-4');
  });
});
