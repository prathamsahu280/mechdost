import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { contentMax } from '@mechdost/shared/content';
import { OPERATIONAL_SETTINGS } from '@mechdost/shared/settings';

const page = vi.hoisted(() => ({ locale: 'en' }));
vi.mock('next-intl/server', () => ({ getLocale: () => Promise.resolve(page.locale) }));
vi.mock('next/image', () => ({ default: () => null }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useSelectedLayoutSegment: () => null,
}));
// Async Server Components with requests of their own; not what these tests are about.
vi.mock('../src/components/site/trust-line', () => ({ TrustLine: () => null }));
vi.mock('../src/components/home/orders-delivered-line', () => ({ OrdersDeliveredLine: () => null }));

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

describe('the reader, for the home page top picture', () => {
  it('asks for the four hero texts and cuts a text that is too long to the length the editor takes', async () => {
    vi.stubGlobal(
      'fetch',
      answer({ content: { 'hero.titleLine1': 'a'.repeat(200), 'hero.lead': 'b'.repeat(400) } }),
    );
    const { publishedContent, HERO_KEYS } = await load('api');
    expect(HERO_KEYS).toEqual(['hero.eyebrow', 'hero.titleLine1', 'hero.titleLine2', 'hero.lead']);
    const got = await publishedContent('en', HERO_KEYS);
    expect(got['hero.titleLine1']).toHaveLength(contentMax('hero.titleLine1'));
    expect(got['hero.lead']).toHaveLength(contentMax('hero.lead'));
  });
});

describe('the top picture of the home page', () => {
  const drawn = async (
    mode: 'api' | 'demo',
    locale: 'en' | 'hi',
    published?: Record<string, string>,
  ): Promise<string> => {
    await load(mode);
    const { Hero } = await import('../src/components/home/hero');
    const messages = locale === 'en' ? en : hi;
    const region = locale === 'en' ? 'Chhattisgarh' : 'छत्तीसगढ़';
    return renderToStaticMarkup(
      createElement(
        NextIntlClientProvider,
        { locale, messages, children: undefined },
        createElement(Hero, { region, ...(published ? { published } : {}) }),
      ),
    );
  };

  it('a published text wins, each one for itself, in one h1', async () => {
    const own = await drawn('api', 'en', {
      'hero.eyebrow': 'Winter is here',
      'hero.titleLine1': 'Batteries in stock.',
      'hero.lead': 'Fitted the same day.',
    });
    expect(own).toContain('Winter is here');
    expect(own).toContain('Batteries in stock.');
    expect(own).not.toContain(en.home.hero.titleLine1);
    // Not published: the built-in second line.
    expect(own).toContain(en.home.hero.titleLine2);
    expect(own).toContain('Fitted the same day.');
    expect(own.match(/<h1/g)).toHaveLength(1);
  });

  it('nothing published, or an empty answer: the built-in text of the page language', async () => {
    for (const page of [await drawn('api', 'en'), await drawn('api', 'en', {})]) {
      expect(page).toContain(en.home.hero.eyebrow);
      expect(page).toContain(en.home.hero.titleLine1);
    }
    const hindi = await drawn('api', 'hi', {});
    expect(hindi).toContain(hi.home.hero.titleLine1);
    expect(hindi).not.toContain(en.home.hero.titleLine1);
  });

  it('a failed or malformed answer leaves nothing to show over the built-in text', async () => {
    const { publishedContent, HERO_KEYS } = await load('api');
    for (const fetchMock of [
      answer({ error: {} }, 500),
      answer('text'),
      vi.fn(() => Promise.reject(new Error('timeout'))),
    ]) {
      vi.stubGlobal('fetch', fetchMock);
      expect(await publishedContent('hi', HERO_KEYS)).toEqual({});
    }
  });

  it('the demo build keeps showing its built-in text first', async () => {
    expect(await drawn('demo', 'en')).toContain(en.home.hero.titleLine1);
  });
});

describe('the first view of the workshop map', () => {
  const at = (value: string | undefined) =>
    ({ closest: () => (value === undefined ? null : { getAttribute: () => value }) }) as unknown as Element;

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is what the page was published with; missing or unknown means satellite', async () => {
    const { publishedMapMode } = await import('../src/lib/map-styles');
    expect(publishedMapMode(at('map'))).toBe('map');
    expect(publishedMapMode(at('satellite'))).toBe('satellite');
    expect(publishedMapMode(at('moon'))).toBe('satellite');
    expect(publishedMapMode(at(undefined))).toBe('satellite');
  });

  it("the visitor's own earlier choice still wins", async () => {
    vi.stubGlobal('window', { localStorage: { getItem: () => 'satellite' } });
    const { publishedMapMode, savedMapMode } = await import('../src/lib/map-styles');
    expect(savedMapMode(publishedMapMode(at('map')))).toBe('satellite');
  });
});

describe('the numbers inside public texts (Admin -> Settings)', () => {
  const shown = async (
    mode: 'api' | 'demo',
    setting: 'acceptMinutes' | 'bulkMinUnits',
    fallback: string,
  ): Promise<string> => {
    await load(mode);
    const { PublishedSetting } = await import('../src/components/site/published-setting');
    return renderToStaticMarkup(await PublishedSetting({ setting, fallback }));
  };

  it('the published value wins, from the public answer the home page already asks for', async () => {
    const fetchMock = answer({ ordersThisMonth: null, acceptMinutes: 25, bulkMinUnits: 40 });
    vi.stubGlobal('fetch', fetchMock);
    page.locale = 'hi';
    expect(await shown('api', 'acceptMinutes', '15')).toBe('25');
    expect(await shown('api', 'bulkMinUnits', '10')).toBe('40');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, { next: { revalidate: number } }];
    expect(url).toBe('https://api.example.test/v1/site/social-proof?city=RPR&locale=hi');
    expect(init.next).toMatchObject({ revalidate: 60, tags: ['catalogue'] });
  });

  it('an older API, a failed or an odd answer: the text keeps its own number', async () => {
    for (const fetchMock of [
      answer({ ordersThisMonth: null }),
      answer({ error: {} }, 500),
      answer({ ordersThisMonth: null, acceptMinutes: 'soon', bulkMinUnits: 0 }),
      vi.fn(() => Promise.reject(new Error('timeout'))),
    ]) {
      vi.stubGlobal('fetch', fetchMock);
      expect(await shown('api', 'acceptMinutes', '15')).toBe('15');
      expect(await shown('api', 'bulkMinUnits', '10')).toBe('10');
    }
  });

  it('the demo keeps its island and asks no API', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await shown('demo', 'acceptMinutes', '15')).toBe('15');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('the words stay right: neither setting can be 1, and the sentences carry the number in both languages', () => {
    expect(OPERATIONAL_SETTINGS['orders.acceptance_timeout_min'].min).toBeGreaterThan(1);
    expect(OPERATIONAL_SETTINGS['quotes.min_units'].min).toBeGreaterThan(1);
    for (const messages of [en, hi])
      for (const text of [
        messages.home.route.step3Body,
        messages.home.route.bulk,
        messages.pages.partners.sellerPoint2,
        messages.catalogue.bulkHint,
      ])
        expect(text).toMatch(/<min>\d+<\/min>/);
  });
});
