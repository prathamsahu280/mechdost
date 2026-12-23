/**
 * The first order offer on the Raipur page (founder 2026-12-23, spec 03 "First order offer"): the promise is the admin's
 * running coupon or nothing at all. The coupon itself is tested in packages/db/test/first-order-offer.test.ts.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import type { PublicOffer } from '@mechdost/shared/coupon-api';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import { RaipurOffer } from '@/components/raipur/raipur-offer';
import { firstOrderOffer, type FirstOrderOffer } from '@/lib/first-order-offer';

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
    expect(firstOrderOffer([running])).toEqual({ amountPaise: 10_000, minimumPaise: 200_000 });
    expect(firstOrderOffer([{ ...running, value: 15_050, minSubtotalPaise: 0 }])).toEqual({
      amountPaise: 15_050,
      minimumPaise: 0,
    });
  });

  it('is none when nothing runs or the list could not be read', () => {
    expect(firstOrderOffer([])).toBeNull();
    expect(firstOrderOffer(null)).toBeNull();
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
    const page = html('en', { amountPaise: 15_000, minimumPaise: 250_000 });
    expect(page).toContain('₹150 off your first order');
    expect(page).toContain('On orders of ₹2,500 or more');
    expect(page).toContain('href="/offers"');
    const hindi = html('hi', { amountPaise: 15_000, minimumPaise: 250_000 });
    expect(hindi).toContain('पहले ऑर्डर पर ₹150 की छूट');
    expect(hindi).toContain('href="/hi/offers"');
    expect(html('en', { amountPaise: 15_000, minimumPaise: 0 })).not.toContain('On orders of');
  });

  it('no text of the page or its search description fixes an amount or promises the offer', () => {
    for (const m of [en, hi]) {
      expect(Object.values(m.raipur).join('\n')).not.toContain('₹');
      expect(m.seo.raipurDescription).not.toMatch(/₹|first order|पहले ऑर्डर/);
    }
  });
});
