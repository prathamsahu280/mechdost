/**
 * The first order offer on the Raipur page (founder 2026-12-23, spec 03 "First order offer"): the promise is the admin's
 * running coupon or nothing at all. The coupon itself is tested in packages/db/test/first-order-offer.test.ts.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import { CouponInputSchema, type AdminCoupon, type PublicOffer } from '@mechdost/shared/coupon-api';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { RaipurOffer } from '@/components/raipur/raipur-offer';
import { couponStatus, formFromCoupon, inputFromForm } from '@/lib/coupon-view';
import { firstOrderOffer, type FirstOrderOffer } from '@/lib/first-order-offer';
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
const html = (locale: 'en' | 'hi', offer: FirstOrderOffer | null) =>
  renderToStaticMarkup(
    createElement(NextIntlClientProvider, {
      locale,
      messages: locale === 'en' ? en : hi,
      children: createElement(RaipurOffer, { offer }),
    }),
  );

describe('which coupon may be advertised as "₹X off your first order"', () => {
  it('is the running automatic one, with the admin’s own amount and minimum', () => {
    expect(firstOrderOffer([running])).toEqual({
      amountPaise: 10_000,
      minimumPaise: 200_000,
      endsAt: null,
    });
    expect(firstOrderOffer([{ ...running, value: 15_050, minSubtotalPaise: 0 }])).toEqual({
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
    const page = html('en', { amountPaise: 15_000, minimumPaise: 250_000, endsAt: null });
    expect(page).toContain('₹150 off your first order');
    expect(page).toContain('On orders of ₹2,500 or more');
    expect(page).toContain('href="/offers"');
    const hindi = html('hi', { amountPaise: 15_000, minimumPaise: 250_000, endsAt: null });
    expect(hindi).toContain('पहले ऑर्डर पर ₹150 की छूट');
    expect(hindi).toContain('href="/hi/offers"');
    expect(html('en', { amountPaise: 15_000, minimumPaise: 0, endsAt: null })).not.toMatch(
      /On orders of|Until/,
    );
  });

  it('with an end says it (India time), so a page opened from an old copy is still true', () => {
    const offer = { amountPaise: 10_000, minimumPaise: 200_000, endsAt: '2026-12-31T18:29:00.000Z' };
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

describe('the admin’s coupon form', () => {
  it('opens the seeded row as paused and saves a new amount and minimum the API accepts', () => {
    const sql = readFileSync(
      join(__dirname, '../../../packages/db/drizzle/0179_first_order_offer.sql'),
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
    expect(form).toMatchObject({ value: '100', minRupees: '2000', city: 'RPR' });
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
