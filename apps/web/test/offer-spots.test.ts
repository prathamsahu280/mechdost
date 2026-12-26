import { afterEach, describe, expect, it, vi } from 'vitest';
import { ALL_OFFER_SPOTS, isOfferSpotKey, OFFER_SPOTS } from '@mechdost/shared/offer-spots';
import { OPERATIONAL_SETTINGS } from '@mechdost/shared/settings';

const offer = {
  id: '01790000-0000-7000-8000-000000000001',
  code: null,
  title: 'Launch offer',
  terms: null,
  kind: 'flat',
  value: 10_000,
  minSubtotalPaise: 200_000,
  maxDiscountPaise: null,
  endsAt: null,
  firstOrderOnly: true,
  automatic: true,
  categoryName: null,
  funder: 'mechdost',
  shopName: null,
};
/** The data mode is read at import time, so each case loads a fresh copy. */
async function load(mode: 'api' | 'demo', body: unknown) {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_DATA_MODE', mode);
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://api.example.test');
  vi.stubGlobal('fetch', () => Promise.resolve(new Response(JSON.stringify(body), { status: 200 })));
  return (await import('../src/lib/offers-source')).offerForSpot;
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('where the first order offer is shown (Admin -> Settings, Catalogue)', () => {
  it('each place has its own switch, on by default and one for the whole site', () => {
    for (const key of Object.values(OFFER_SPOTS)) {
      expect(OPERATIONAL_SETTINGS[key]).toEqual({ kind: 'boolean', default: true, globalOnly: true });
      expect(isOfferSpotKey(key)).toBe(true);
    }
    expect(isOfferSpotKey('cart.count_animation')).toBe(false);
    expect(ALL_OFFER_SPOTS).toEqual({ shop: true, cart: true });
  });

  it('a place that is switched off gets no offer, the other one does; an older API means everywhere', async () => {
    const off = await load('api', { offers: [offer], spots: { shop: false, cart: true } });
    expect(await off('shop', 'en')).toBeNull();
    expect((await off('cart', 'en'))?.offer).toMatchObject({ title: 'Launch offer', amountPaise: 10_000 });
    const older = await load('api', { offers: [offer] });
    expect((await older('shop', 'en'))?.offer.minimumPaise).toBe(200_000);
  });

  it('nothing where no offer runs, and nothing in the demo', async () => {
    expect(
      await (
        await load('api', { offers: [], spots: { shop: true, cart: true } })
      )('cart', 'hi'),
    ).toBeNull();
    expect(await (await load('demo', { offers: [offer] }))('cart', 'en')).toBeNull();
  });
});
