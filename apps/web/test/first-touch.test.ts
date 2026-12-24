/**
 * First campaign touch (founder 2026-12-14, WhatsApp bot conversion): consent first, codes only, 30 days, deleted when
 * consent ends. Runs against a tiny fake window (no jsdom here).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let allowed = false;
/** Null = no answer yet; `allowed` = the visitor pressed Allow. */
let refused = false;
vi.mock('../src/lib/consent', () => ({
  analyticsAllowed: () => allowed,
  consentChoice: () => (allowed || refused ? { analytics: allowed } : null),
}));

const store = new Map<string, string>();
function fakeWindow(search: string) {
  vi.stubGlobal('window', {
    location: { search },
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
  });
}
const BOT = '?utm_source=whatsapp&utm_medium=bot&utm_campaign=assistant&utm_content=signup';

beforeEach(() => {
  store.clear();
  allowed = false;
  refused = false;
  vi.resetModules();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('first touch', () => {
  it('writes nothing to device storage before consent, but the touch is still usable in this tab', async () => {
    fakeWindow(BOT);
    const m = await import('../src/lib/first-touch');
    m.rememberFirstTouch();
    expect(store.size).toBe(0);
    expect(m.firstTouchProps()).toMatchObject({ ftSource: 'whatsapp', ftContent: 'signup' });
  });

  it('after "Essential only" nothing is remembered, not even in memory', async () => {
    fakeWindow(BOT);
    const m = await import('../src/lib/first-touch');
    m.rememberFirstTouch();
    refused = true;
    m.rememberFirstTouch();
    expect(m.firstTouchProps()).toEqual({});
    expect(store.size).toBe(0);
  });

  it('after consent it is stored once (first touch wins) and attached to later events', async () => {
    fakeWindow(BOT);
    allowed = true;
    const m = await import('../src/lib/first-touch');
    m.rememberFirstTouch();
    expect(store.has(m.FIRST_TOUCH_KEY)).toBe(true);
    fakeWindow('?utm_source=newsletter');
    const again = await import('../src/lib/first-touch');
    again.rememberFirstTouch();
    expect(again.firstTouchProps()).toEqual({
      ftSource: 'whatsapp',
      ftMedium: 'bot',
      ftCampaign: 'assistant',
      ftContent: 'signup',
    });
  });

  it('ignores landings without a valid UTM source and expires after 30 days', async () => {
    fakeWindow('?x=1');
    allowed = true;
    const m = await import('../src/lib/first-touch');
    m.rememberFirstTouch();
    expect(m.firstTouchProps()).toEqual({});
    store.set(m.FIRST_TOUCH_KEY, JSON.stringify({ ftSource: 'whatsapp', at: Date.now() - 31 * 86_400_000 }));
    expect(m.firstTouchProps()).toEqual({});
  });

  it('is deleted when consent is withdrawn', async () => {
    fakeWindow(BOT);
    allowed = true;
    const m = await import('../src/lib/first-touch');
    m.rememberFirstTouch();
    m.forgetFirstTouch();
    expect(store.size).toBe(0);
    allowed = false;
    expect(m.firstTouchProps()).toEqual({});
  });
});
