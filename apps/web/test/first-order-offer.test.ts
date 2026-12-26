/**
 * The first order offer on the Raipur page (founder 2026-12-23, spec 03 "First order offer"): the promise is the admin's
 * running coupon or nothing at all. The coupon itself is tested in packages/db/test/first-order-offer.test.ts.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CouponInputSchema, type AdminCoupon, type PublicOffer } from '@mechdost/shared/coupon-api';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import {
  CartOfferCard,
  offerMissingPaise,
  offerProgressPercent,
  type CartOffer,
} from '@/components/commerce/cart-offer-card';
import { OfferBand, OfferLine } from '@/components/offers/offer-spots';
import { UstaadTagSmall } from '@/components/home/ustaad-tag';
import { FirstOrderOfferBand } from '@/components/home/first-order-offer';
import { RaipurOffer } from '@/components/raipur/raipur-offer';
import { couponEnd, couponStatus, formEndsAt, formFromCoupon, inputFromForm } from '@/lib/coupon-view';
import { firstOrderOffer, offerEnd, type FirstOrderOffer } from '@/lib/first-order-offer';
import { OFFER_OVER_SCRIPT, offerOverTag } from '@/lib/offer-over';
import { REVALIDATE_TAGS, revalidateProfile, type RevalidateTag } from '@/lib/revalidate-request';

const ssrFetch = vi.hoisted(() => vi.fn());
vi.mock('@/lib/ssr-api', () => ({ ssrFetch }));

const running: PublicOffer = {
  id: '01790000-0000-7000-8000-000000000001',
  code: null,
  title: 'First order offer',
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
/** The offer as the pages get it. */
const offerOf = (over: Partial<FirstOrderOffer> = {}): FirstOrderOffer => ({
  id: running.id,
  title: 'Launch offer',
  terms: null,
  amountPaise: 10_000,
  minimumPaise: 200_000,
  endsAt: null,
  ...over,
});
const render = (locale: 'en' | 'hi', children: ReactNode) =>
  renderToStaticMarkup(
    createElement(NextIntlClientProvider, { locale, messages: locale === 'en' ? en : hi, children }),
  );
const html = (locale: 'en' | 'hi', offer: FirstOrderOffer | null) =>
  render(locale, createElement(RaipurOffer, { offer }));
const home = (locale: 'en' | 'hi', over: Partial<FirstOrderOffer> = {}) =>
  render(locale, createElement(FirstOrderOfferBand, { offer: offerOf(over) }));
const words = (markup: string) =>
  markup
    .replace(/<script>.*?<\/script>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
/** 5 January 2027, 11:59 pm in India, as the coupon form stores it. */
const END = '2027-01-05T18:29:59.999Z';

describe('which coupon may be advertised as "₹X off your first order"', () => {
  it('is the running automatic one, with the admin’s own amount and minimum', () => {
    expect(firstOrderOffer([{ ...running, terms: 'Once per account.' }])).toEqual({
      id: running.id,
      title: 'First order offer',
      terms: 'Once per account.',
      amountPaise: 10_000,
      minimumPaise: 200_000,
      endsAt: null,
    });
    expect(firstOrderOffer([{ ...running, value: 15_050, minSubtotalPaise: 0 }])).toMatchObject({
      amountPaise: 15_050,
      minimumPaise: 0,
      endsAt: null,
    });
  });

  it('is none when nothing runs or the list could not be read', () => {
    expect(firstOrderOffer([])).toBeNull();
    expect(firstOrderOffer(null)).toBeNull();
  });

  it('is none from the moment it ends, also when the list was read before that', () => {
    const ending = { ...running, endsAt: '2026-12-31T18:29:00.000Z' };
    expect(firstOrderOffer([ending], new Date('2026-12-31T18:28:59Z'))).toMatchObject({
      endsAt: ending.endsAt,
    });
    expect(firstOrderOffer([ending], new Date('2026-12-31T18:29:00Z'))).toBeNull();
  });

  it.each([
    ['needs a typed code', { automatic: false, code: 'FIRST100' }],
    ['is for every order', { firstOrderOnly: false }],
    ['is a percentage', { kind: 'percent', value: 10 }],
    ['is for one category', { categoryName: 'Batteries' }],
  ] as const)('is none when the coupon %s: the line would promise something else', (_why, over) => {
    expect(firstOrderOffer([{ ...running, ...over }])).toBeNull();
  });
});

describe('the list the pages read', () => {
  it('leaves the website’s memory at once when a coupon is paused or edited', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test');
    ssrFetch.mockResolvedValue(new Response(JSON.stringify({ offers: [running] })));
    const { fetchOffers } = await import('@/lib/offers-source');
    expect(await fetchOffers('en')).toHaveLength(1);
    const { tags } = (ssrFetch.mock.calls[0]?.[1] as { next: { tags: RevalidateTag[] } }).next;
    // The API asks for `catalogue` on every coupon write (apps/api/test/public-cache-rules.test.ts).
    expect(tags).toContain('catalogue');
    for (const tag of tags) expect(REVALIDATE_TAGS).toContain(tag);
    expect(revalidateProfile('catalogue')).toEqual({ expire: 0 });
  });
});

describe('the card on the page', () => {
  it('without an offer promises no money off, in either language', () => {
    for (const locale of ['en', 'hi'] as const) {
      expect(html(locale, null)).not.toMatch(/₹|first order|पहले ऑर्डर|छूट|\/offers/);
      expect(html(locale, null)).toContain(
        locale === 'en' ? 'GST bill on every order' : 'हर ऑर्डर पर GST बिल',
      );
    }
  });

  it('with an offer says the admin’s numbers, how it comes off and where the conditions are', () => {
    const page = html('en', offerOf({ amountPaise: 15_000, minimumPaise: 250_000 }));
    expect(page).toContain('₹150 off your first order');
    expect(page).toContain('On products worth ₹2,500 or more');
    expect(page).toContain('href="/offers"');
    const hindi = html('hi', offerOf({ amountPaise: 15_000, minimumPaise: 250_000 }));
    expect(hindi).toContain('पहले ऑर्डर पर ₹150 की छूट');
    expect(hindi).toContain('href="/hi/offers"');
    expect(html('en', offerOf({ minimumPaise: 0 }))).not.toMatch(/On products worth|Until/);
  });

  it('with an end says it (India time), so a page opened from an old copy is still true', () => {
    const offer = offerOf({ endsAt: '2026-12-31T18:29:00.000Z' });
    expect(html('en', offer)).toMatch(/Until 31 Dec 2026, 11:59\s?pm/i);
    expect(html('hi', offer)).toMatch(/31 दिस॰ 2026.*तक/);
  });

  it('no text of the page or its search description fixes an amount or promises the offer', () => {
    for (const m of [en, hi]) {
      expect(Object.values(m.raipur).join('\n')).not.toContain('₹');
      expect(m.seo.raipurDescription).not.toMatch(/₹|first order|पहले ऑर्डर/);
    }
  });
});

describe('the end in words, India time', () => {
  const on = (iso: string) => new Date(iso);
  it.each([
    ['en', { day: '5 January', time: null, today: false }],
    ['hi', { day: '5 जनवरी', time: null, today: false }],
  ] as const)('11:59 pm is the whole day (%s)', (locale, said) => {
    expect(offerEnd(END, locale, on('2026-12-26T10:00:00+05:30'))).toEqual(said);
  });

  it('is "today" from midnight to midnight in India, whatever the date is in London', () => {
    expect(offerEnd(END, 'en', on('2027-01-04T23:59:59+05:30')).today).toBe(false);
    expect(offerEnd(END, 'en', on('2027-01-05T00:00:00+05:30')).today).toBe(true);
    expect(offerEnd(END, 'en', on('2027-01-05T23:59:59+05:30')).today).toBe(true);
  });

  it('says the hour when the day is not whole, and the year when it is far away', () => {
    const evening = '2027-01-05T12:30:59.999Z'; // 6:00 pm
    expect(offerEnd(evening, 'en', on('2027-01-01T10:00:00+05:30')).time).toMatch(/^6:00\s?pm$/i);
    expect(offerEnd('2028-01-05T18:29:59.999Z', 'en', on('2027-01-01T10:00:00+05:30')).day).toBe(
      '5 January 2028',
    );
  });
});

describe('the block on the home page', () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  const at = (iso: string) => vi.useFakeTimers({ now: new Date(iso), toFake: ['Date'] });

  it('says everything from the coupon: name, saving, condition, end, conditions; one button to the shop', () => {
    at('2026-12-26T10:00:00+05:30');
    const page = home('en', { amountPaise: 15_000, minimumPaise: 250_000, endsAt: END, terms: 'Once.' });
    const text = words(page);
    expect(text).toContain('Launch offer');
    expect(text).toContain('₹150 off your first order');
    expect(text).toContain('On products worth ₹2,500 or more. It comes off by itself at checkout.');
    expect(text).toContain('Till 5 January');
    // What the minimum counts, before the coupon's own conditions.
    expect(text).toMatch(
      /Offer conditions What counts is the price of the products .*without the delivery charge\. Once\./,
    );
    // Drawn over the sentence when the offer ends in view; hidden until then (`first-order-offer.module.css`).
    expect(text).toContain('This offer has ended.');
    expect(page.match(/<a /g)).toHaveLength(1);
    expect(page).toContain('href="/shop"');
    const hindi = home('hi', { title: 'लॉन्च ऑफ़र', endsAt: END });
    expect(words(hindi)).toMatch(/पहले ऑर्डर पर ₹100 की छूट.*5 जनवरी तक.*₹2,000 या उससे ज़्यादा के सामान पर।/);
    expect(hindi).toContain('href="/hi/shop"');
  });

  it('draws any amount small enough for the tag, and a screen reader hears the sentence once', () => {
    const size = (amountPaise: number) =>
      Number(/font-size="(\d+)" letter-spacing="-\d+">₹/.exec(home('en', { amountPaise }))?.[1]);
    expect(size(10_000)).toBeGreaterThan(200);
    expect(size(150_050)).toBeLessThan(size(150_000));
    expect(size(150_000)).toBeLessThan(size(10_000));
    const page = home('en');
    expect(page).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(page.match(/₹100 off your first order/g)).toHaveLength(1);
  });

  it('on the last day says "Ends today"; without an end or a minimum says neither', () => {
    at('2027-01-05T09:00:00+05:30');
    expect(home('en', { endsAt: END })).toContain('Ends today');
    expect(home('hi', { endsAt: END })).toContain('आज आख़िरी दिन');
    expect(words(home('en', { minimumPaise: 0 }))).not.toMatch(/Till|Ends|worth/);
  });

  it('carries its own end: the script of the page marks it as over from the first moment after it', () => {
    const marked = (iso: string) => {
      const attributes: string[] = [];
      const end = /^<script data-end="(\d+)">/.exec(offerOverTag(END))?.[1];
      runInNewContext(OFFER_OVER_SCRIPT, {
        Date: { now: () => Date.parse(iso) },
        document: {
          currentScript: { dataset: { end } },
          documentElement: { setAttribute: (name: string) => attributes.push(name) },
        },
      });
      return attributes;
    };
    expect(marked('2027-01-05T23:59:59+05:30')).toEqual([]);
    expect(marked('2027-01-06T00:00:00+05:30')).toEqual(['data-offer-over']);
    at('2026-12-26T10:00:00+05:30');
    // Before the block, so nothing of it is drawn first.
    const page = home('en', { endsAt: END });
    expect(page.indexOf('<script data-end=')).toBeGreaterThan(-1);
    expect(page.indexOf('<script data-end=')).toBeLessThan(page.indexOf('<section'));
    expect(home('en')).not.toContain('<script');
  });

  it('is hidden by one rule when it is over, for an account that ordered before and for a shop account', () => {
    const css = readFileSync(join(__dirname, '../src/app/[locale]/globals.css'), 'utf8');
    expect(css).toContain("html:is([data-offer-over], [data-ordered], [data-partner~='shop']) .first-offer,");
    for (const markup of [home('en'), html('en', offerOf()), card(100_000)])
      expect(markup).toMatch(/class="[^"]*\bfirst-offer\b/);
  });
});

const cartOffer = (over: Partial<CartOffer> = {}): CartOffer => ({
  id: running.id,
  title: 'Launch offer',
  amountPaise: 10_000,
  minimumPaise: 200_000,
  endsAt: null,
  readAt: null,
  until: 'Till 5 January',
  below: 'Add {more} more to get ₹100 off',
  reached: '₹100 off your first order',
  progress: '{have} of ₹2,000 in products',
  taken: 'It is already in your total.',
  reachedLater: '₹100 off at checkout on your first order',
  takenLater: 'No code needed.',
  lineLater: '₹100 off at checkout',
  empty: '',
  art: createElement(UstaadTagSmall, { amountPaise: 10_000, off: 'OFF', hindi: false }),
  ...over,
});
const card = (subtotalPaise: number, over: Partial<CartOffer> = {}) =>
  render('en', createElement(CartOfferCard, { locale: 'en', subtotalPaise, offer: cartOffer(over) }));

/** The unseen words that keep the card at one height. */
const RESERVE = /<span aria-hidden="true" class="invisible[^"]*">(?:[^<]*|(?:<span>[^<]*<\/span>)+)<\/span>/g;

describe('the card in the cart', () => {
  it('counts what is missing to the minimum, to the paisa', () => {
    expect(offerMissingPaise(200_000, 164_950)).toBe(35_050);
    expect(offerMissingPaise(200_000, 199_999)).toBe(1);
    expect(offerMissingPaise(200_000, 200_000)).toBe(0);
    expect(offerMissingPaise(200_000, 350_000)).toBe(0);
    expect(offerMissingPaise(0, 100)).toBe(0);
  });

  it('the bar is never full before the minimum and never empty with something in the cart', () => {
    expect(offerProgressPercent(200_000, 100)).toBe(3);
    expect(offerProgressPercent(200_000, 100_000)).toBe(50);
    expect(offerProgressPercent(200_000, 199_999)).toBe(98);
    expect(offerProgressPercent(200_000, 200_000)).toBe(100);
    expect(offerProgressPercent(200_000, 900_000)).toBe(100);
    expect(offerProgressPercent(0, 100)).toBe(100);
  });

  it('says the missing sum and how far it is in words; the bar is only for the eye', () => {
    const below = card(164_950);
    expect(words(below)).toContain('Add ₹350.50 more to get ₹100 off');
    expect(words(below)).toContain('₹1,649.50 of ₹2,000 in products');
    expect(words(below)).toContain('Till 5 January');
    expect(below).toContain('data-cart-offer="below_minimum"');
    expect(below).toMatch(/<span aria-hidden="true" class="offer-bar[^"]*"><span style="width:82%">/);
  });

  it('from the minimum on it has the words for somebody we do not know, and for a first order we know of', () => {
    const page = card(200_000);
    expect(page).toContain('<span class="offer-unknown">₹100 off at checkout on your first order</span>');
    expect(page).toContain('<span class="offer-unknown">No code needed.</span>');
    expect(page).toContain('<span class="offer-known">₹100 off your first order</span>');
    expect(page).toContain('<span class="offer-known">It is already in your total.</span>');
    expect(words(page.replaceAll(RESERVE, ''))).not.toMatch(/Add |Till /);
  });

  it('is as high in every state: the longest words are there each time, for no eye and no reader', () => {
    for (const page of [card(5_000), card(164_950), card(200_000)])
      expect((page.match(RESERVE) ?? []).map((x) => words(x).trim())).toEqual([
        'Add ₹1,999.50 more to get ₹100 off',
        '₹100 off at checkout on your first order',
        '₹1,999.50 of ₹2,000 in products Till 5 January',
      ]);
  });

  it('an offer without a minimum has no bar', () => {
    expect(card(100, { minimumPaise: 0 })).not.toContain('offer-bar');
  });
});

describe('the offer on the shop and product pages', () => {
  const band = (locale: 'en' | 'hi', over: Partial<FirstOrderOffer> = {}) =>
    render(locale, createElement(OfferBand, { offer: offerOf(over), readAt: null }));

  it('one link to the conditions, with the coupon’s own name, numbers and end', () => {
    vi.useFakeTimers({ now: new Date('2026-12-26T10:00:00+05:30'), toFake: ['Date'] });
    try {
      const en = band('en', { amountPaise: 15_000, minimumPaise: 250_000, endsAt: END });
      expect(en.match(/<a /g)).toHaveLength(1);
      expect(en).toContain('href="/offers"');
      expect(words(en)).toMatch(
        /Launch offer .*₹150 off your first order.*₹2,500\+ of products · Till 5 January.*Offer conditions/,
      );
      const hindi = band('hi', { title: 'लॉन्च ऑफ़र', endsAt: END });
      expect(hindi).toContain('href="/hi/offers"');
      expect(words(hindi)).toMatch(/पहले ऑर्डर पर ₹100 की छूट.*₹2,000\+ के सामान पर · 5 जनवरी तक/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('carries its own end and goes with the other marks', () => {
    expect(band('en', { endsAt: END })).toContain(offerOverTag(END));
    expect(band('en')).toMatch(/^<div class="first-offer /);
  });

  it('the product page has one line of text and no link', () => {
    const line = render('en', createElement(OfferLine, { offer: offerOf(), readAt: null }));
    expect(words(line)).toContain(
      'Launch offer ₹100 off your first order, on products worth ₹2,000 or more.',
    );
    expect(line).not.toContain('<a ');
    expect(
      words(render('en', createElement(OfferLine, { offer: offerOf({ minimumPaise: 0 }), readAt: null }))),
    ).not.toContain('worth');
  });
});

describe('the admin’s coupon form', () => {
  it('a day alone is the whole day; an empty day is no end; the end reads as staff expect', () => {
    expect(formEndsAt({ endsDate: '2027-01-05', endsTime: '' })).toBe(END);
    expect(formEndsAt({ endsDate: '2027-01-05', endsTime: '18:00' })).toBe('2027-01-05T12:30:59.999Z');
    expect(formEndsAt({ endsDate: '', endsTime: '23:59' })).toBeNull();
    const before = new Date('2027-01-05T23:59:59+05:30');
    const after = new Date('2027-01-06T00:00:00+05:30');
    const text = (live: boolean, now: Date) => {
      const { key, date } = couponEnd({ endsAt: END, live }, now, 'en');
      return en.coupons[key].replace('{date}', date);
    };
    expect(text(true, before)).toMatch(/^Live until 5 Jan 2027, 11:59\s?pm \(IST\)$/i);
    expect(text(false, before)).toMatch(/^Set to end 5 Jan 2027/);
    expect(text(true, after)).toMatch(/^Ended 5 Jan 2027/);
    expect(couponEnd({ endsAt: null, live: true }, before, 'en').key).toBe('a_end_none');
  });

  it('opens the seeded row as paused and saves a new amount and minimum the API accepts', () => {
    const sql = readFileSync(
      join(__dirname, '../../../packages/db/drizzle/0181_first_order_offer.sql'),
      'utf8',
    );
    const [title, titleHi, terms, termsHi] = [...sql.matchAll(/^ {2}'([^']+)',$/gm)]
      .map((m) => m[1] ?? '')
      .slice(2);
    if (!title || !titleHi || !terms || !termsHi) throw new Error('the seeded texts moved in the migration');
    const row: AdminCoupon = {
      id: running.id,
      code: 'FIRSTORDER',
      title,
      titleHi,
      terms,
      termsHi,
      kind: 'flat',
      value: 10_000,
      minSubtotalPaise: 200_000,
      maxDiscountPaise: null,
      startsAt: '2026-12-24T04:30:00.000Z',
      endsAt: null,
      startsAtIst: '2026-12-24T10:00',
      endsAtIst: null,
      usageLimitTotal: null,
      usageLimitPerUser: 1,
      usedCount: 0,
      firstOrderOnly: true,
      cityCode: 'RPR',
      funder: 'mechdost',
      shop: null,
      shopTerms: null,
      isPublic: true,
      autoApply: true,
      category: null,
      active: false,
      pausedReason: 'Off until you switch it on (founder, 2026-12-23)',
      live: false,
      version: 1,
    };
    expect(couponStatus(row, new Date('2026-12-25T00:00:00Z'))).toBe('paused');
    const form = formFromCoupon(row);
    expect(form).toMatchObject({
      value: '100',
      minRupees: '2000',
      city: 'RPR',
      endsDate: '',
      endsTime: '23:59',
    });
    // Renamed, with a last day and no time chosen, as for the launch offer (founder 2026-12-25).
    const launch = inputFromForm({ ...form, title: 'Launch offer', endsDate: '2027-01-05' });
    if (!launch.ok) throw new Error(launch.error);
    expect(launch.input).toMatchObject({ title: 'Launch offer', endsAtIst: '2027-01-05T23:59' });
    expect(inputFromForm({ ...form, endsDate: '2026-12-01' })).toMatchObject({
      ok: false,
      error: 'f_err_dates',
    });
    const saved = inputFromForm({ ...form, value: '150', minRupees: '2500' });
    if (!saved.ok) throw new Error(`${saved.field}: ${saved.error}`);
    expect(CouponInputSchema.parse(saved.input)).toMatchObject({
      value: 15_000,
      minSubtotalPaise: 250_000,
      firstOrderOnly: true,
      autoApply: true,
      isPublic: true,
    });
  });
});
