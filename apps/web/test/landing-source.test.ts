/**
 * The link a visitor came through survives the privacy choice (links report, 2026-12-24): before the answer it is held in
 * memory only, "Allow analytics" sends the page on screen with it exactly once, "Essential only" sends and stores nothing.
 * The real consent, transport, first-touch and engagement modules run here against a small fake window.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const POSTER = '?utm_source=poster&utm_medium=qr&utm_campaign=battery';

class Store {
  readonly map = new Map<string, string>();
  getItem = (k: string) => this.map.get(k) ?? null;
  setItem = (k: string, v: string) => void this.map.set(k, v);
  removeItem = (k: string) => void this.map.delete(k);
}
interface Sent {
  event: string;
  page: string;
  props: Record<string, unknown>;
}
let local: Store;
let tab: Store;
let location: { pathname: string; search: string; hostname: string };
let sent: Sent[];
let win: EventTarget;

/** A document load: the browser's storage stays, every module starts afresh. */
async function openPage(search: string, referrer = '') {
  vi.resetModules();
  location = { pathname: '/shop', search, hostname: 'mechdost.com' };
  win = Object.assign(new EventTarget(), { localStorage: local, sessionStorage: tab, location });
  vi.stubGlobal('window', win);
  vi.stubGlobal(
    'document',
    Object.assign(new EventTarget(), {
      referrer,
      visibilityState: 'visible',
      querySelectorAll: () => [],
      querySelector: () => null,
    }),
  );
  const engagement = await import('../src/lib/engagement');
  const consent = await import('../src/lib/consent');
  const firstTouch = await import('../src/lib/first-touch');
  /** What `analytics-listener.tsx` does for a page view. */
  const view = (path: string, at: string = location.search) => {
    location.pathname = path;
    location.search = at;
    firstTouch.rememberFirstTouch();
    engagement.sendPageView({ path, locale: 'en' }, {}, at);
  };
  return { ...consent, ...firstTouch, sendPageView: engagement.sendPageView, view };
}
/** Everything the transport would send, now (it batches for five seconds and flushes when the page is left). */
const flush = () => {
  vi.advanceTimersByTime(6000);
  win.dispatchEvent(new Event('pagehide'));
};
const views = () => sent.filter((e) => e.event === 'page_view');
const tagged = () => views().filter((e) => e.props.utmSource !== undefined);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.test');
  local = new Store();
  tab = new Store();
  sent = [];
  vi.stubGlobal('fetch', (_url: string, init: { body: string }) => {
    sent.push(...(JSON.parse(init.body) as { events: Sent[] }).events);
    return Promise.resolve(new Response('{}'));
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('the landing link and the privacy choice', () => {
  it('Allow on the landing page sends that page view once, with the link, and keeps the first touch', async () => {
    const p = await openPage(POSTER);
    p.view('/shop');
    flush();
    expect(sent).toEqual([]);
    expect([...local.map.keys(), ...tab.map.keys()]).toEqual([]);

    p.saveConsent(true);
    flush();
    expect(views()).toHaveLength(1);
    expect(views()[0]?.props).toEqual({
      path: '/shop',
      locale: 'en',
      srcGroup: 'campaign',
      utmSource: 'poster',
      utmMedium: 'qr',
      utmCampaign: 'battery',
    });
    expect(JSON.parse(local.getItem(p.FIRST_TOUCH_KEY) ?? '{}')).toMatchObject({
      ftSource: 'poster',
      ftMedium: 'qr',
      ftCampaign: 'battery',
    });

    // Allow pressed again from "Privacy choices", and the next pages: no second visit through the link.
    p.saveConsent(true);
    p.view('/shop/exide', '');
    flush();
    expect(views()).toHaveLength(2);
    expect(tagged()).toHaveLength(1);
  });

  it('Allow two pages later sends the page on screen with the landing link, not the pages before it', async () => {
    const p = await openPage(POSTER);
    p.view('/shop');
    p.view('/shop/exide', '');
    p.saveConsent(true);
    flush();
    expect(views().map((e) => [e.props.path, e.props.utmCampaign])).toEqual([['/shop/exide', 'battery']]);
    expect(p.firstTouchProps()).toMatchObject({ ftCampaign: 'battery' });
  });

  it('"Essential only" or no answer: no request, nothing stored but the choice itself, nothing kept for later', async () => {
    const p = await openPage(POSTER);
    p.view('/shop');
    p.view('/shop/exide', '');
    flush();
    expect([...local.map.keys(), ...tab.map.keys()]).toEqual([]);
    p.saveConsent(false);
    p.view('/cart', '');
    flush();
    expect(sent).toEqual([]);
    expect([...local.map.keys()]).toEqual([p.CONSENT_KEY]);
    expect([...tab.map.keys()]).toEqual([]);

    // A change of mind on an untagged page: that page is counted, the forgotten link is not.
    p.saveConsent(true);
    flush();
    expect(views()).toHaveLength(1);
    expect(tagged()).toEqual([]);
    expect(p.firstTouchProps()).toEqual({});
  });

  it('somebody who refused on an earlier visit: a new link is not kept, a later Allow counts the page without it', async () => {
    let p = await openPage('');
    p.saveConsent(false);
    p = await openPage(POSTER, 'https://l.instagram.com/');
    p.view('/shop');
    expect(p.firstTouchProps()).toEqual({});
    p.view('/cart', '');
    p.saveConsent(true);
    flush();
    expect(views().map((e) => e.props)).toEqual([{ path: '/cart', locale: 'en', srcGroup: 'direct' }]);
    expect(local.getItem(p.FIRST_TOUCH_KEY)).toBeNull();
  });

  it('"Essential only" pressed before the page-view code has arrived drops the link too', async () => {
    const p = await openPage(POSTER, 'https://l.instagram.com/');
    p.rememberFirstTouch();
    p.saveConsent(false);
    p.sendPageView({ path: '/shop', locale: 'en' }, {}, POSTER);
    expect(p.firstTouchProps()).toEqual({});
    p.view('/cart', '');
    p.saveConsent(true);
    flush();
    expect(views().map((e) => e.props)).toEqual([{ path: '/cart', locale: 'en', srcGroup: 'direct' }]);
    expect(local.getItem(p.FIRST_TOUCH_KEY)).toBeNull();
  });

  it('a refusal drops the site the visitor came from as well: a later Allow does not bring it back', async () => {
    const p = await openPage('', 'https://l.instagram.com/');
    p.view('/shop');
    p.saveConsent(false);
    p.saveConsent(true);
    flush();
    expect(views().map((e) => e.props)).toEqual([{ path: '/shop', locale: 'en', srcGroup: 'direct' }]);
  });

  it('a change of mind while the link is still in the address counts it: that is what is on screen', async () => {
    const p = await openPage(POSTER, 'https://l.instagram.com/');
    p.view('/shop');
    p.saveConsent(false);
    p.saveConsent(true);
    flush();
    expect(tagged()).toHaveLength(1);
    expect(tagged()[0]?.props).not.toHaveProperty('refHost');
    expect(p.firstTouchProps()).toMatchObject({ ftCampaign: 'battery' });
  });

  it('a reload before the answer keeps the link while it is still in the address, and loses it afterwards', async () => {
    let p = await openPage(POSTER);
    p.view('/shop');
    p = await openPage(POSTER);
    p.view('/shop');
    p.saveConsent(true);
    flush();
    expect(tagged()).toHaveLength(1);

    // Moved on inside the site first: the address has no link any more, and nothing was stored to remember it.
    local = new Store();
    tab = new Store();
    sent = [];
    p = await openPage(POSTER);
    p.view('/shop');
    p.view('/cart', '');
    p = await openPage('');
    p.view('/cart');
    p.saveConsent(true);
    flush();
    expect(views()).toHaveLength(1);
    expect(tagged()).toEqual([]);
  });

  it('a visitor who already allowed: one page view with the link, none after withdrawing', async () => {
    let p = await openPage('');
    p.saveConsent(true);
    p = await openPage(POSTER);
    p.view('/shop');
    p.view('/cart', '');
    flush();
    expect(views()).toHaveLength(2);
    expect(tagged()).toHaveLength(1);

    p.saveConsent(false);
    sent = [];
    p.view('/shop', '');
    flush();
    expect(sent).toEqual([]);
    expect([...local.map.keys()]).toEqual([p.CONSENT_KEY]);
    expect([...tab.map.keys()]).toEqual([]);
  });

  it('Allow pressed in another tab sends this tab’s landing too', async () => {
    const p = await openPage(POSTER);
    p.view('/shop');
    local.setItem(
      p.CONSENT_KEY,
      JSON.stringify({ analytics: true, version: p.CONSENT_VERSION, at: new Date().toISOString() }),
    );
    win.dispatchEvent(Object.assign(new Event('storage'), { key: p.CONSENT_KEY }));
    flush();
    expect(tagged()).toHaveLength(1);
  });

  it('Allow pressed before the page-view code has arrived: the visit and the first touch both keep the link', async () => {
    const p = await openPage(POSTER);
    // The listener reads the address at once and waits for the module; the answer comes in between.
    p.rememberFirstTouch();
    p.saveConsent(true);
    p.sendPageView({ path: '/shop', locale: 'en' }, {}, POSTER);
    flush();
    expect(tagged()).toHaveLength(1);
    expect(local.getItem(p.FIRST_TOUCH_KEY) ?? '').toContain('"ftCampaign":"battery"');
  });

  it('the address of the page view counts, not the one the browser shows when the code arrives', async () => {
    const p = await openPage(POSTER);
    location.search = '?category=batteries';
    p.view('/shop', POSTER);
    location.search = '';
    p.saveConsent(true);
    flush();
    expect(tagged()).toHaveLength(1);
  });

  it('a build with an API clears the event log earlier versions kept on the device', async () => {
    local.setItem('mechdost-demo-events', '[{"event":"page_view"}]');
    const p = await openPage('');
    p.view('/shop');
    expect([...local.map.keys()]).toEqual([]);
  });
});
