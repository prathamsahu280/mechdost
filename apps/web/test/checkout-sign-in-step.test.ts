/**
 * The checkout asks to sign in before the first field (founder 2026-12-23, spec 03 "Sign in before the form"): a new buyer
 * is one tap from "Create account", a returning one one tap from "Sign in", and both come back to the checkout. The whole
 * round trip runs in a browser in `e2e/checkout-sign-in.api.ts`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { CLIENT_EVENT_SCHEMAS } from '@mechdost/shared/analytics';
import en from '../../../packages/shared/src/i18n/en.json';
import hi from '../../../packages/shared/src/i18n/hi.json';
import CheckoutSignInStep from '@/components/commerce/checkout-sign-in-step';

const html = (locale: 'en' | 'hi', over: { ended?: boolean; typed?: boolean } = {}) =>
  renderToStaticMarkup(
    createElement(NextIntlClientProvider, {
      locale,
      messages: locale === 'en' ? en : hi,
      children: createElement(CheckoutSignInStep, {
        prefix: locale === 'hi' ? '/hi' : '',
        ended: false,
        typed: false,
        ...over,
      }),
    }),
  );
const links = (page: string) =>
  [...page.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => [
    m[2],
    (m[1] ?? '').replaceAll('&amp;', '&'),
  ]);

describe('a visitor with a cart', () => {
  it('gets "Create account" first, straight to that step, and "Sign in"; both return to the checkout', () => {
    expect(links(html('en'))).toEqual([
      ['Create account', '/login?mode=signup&next=%2Fcheckout'],
      ['Sign in', '/login?next=%2Fcheckout'],
    ]);
    expect(links(html('hi'))).toEqual([
      ['अकाउंट बनाएँ', '/hi/login?mode=signup&next=%2Fhi%2Fcheckout'],
      ['साइन इन करें', '/hi/login?next=%2Fhi%2Fcheckout'],
    ]);
  });

  it('has one filled button and no field to fill in', () => {
    expect(html('en').match(/bg-accent-button /g)).toHaveLength(1);
    expect(html('en')).not.toMatch(/<input|<form/);
  });
});

describe('someone whose sign-in ended while they were ordering', () => {
  it('only signs in again, and hears that what they typed is kept when it is', () => {
    expect(links(html('en', { ended: true }))).toEqual([['Sign in', '/login?next=%2Fcheckout']]);
    expect(html('en', { ended: true })).not.toContain(en.checkout.signInTyped);
    expect(html('en', { ended: true, typed: true })).toContain(en.checkout.signInTyped);
  });
});

describe('around it', () => {
  const src = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

  it('the keys written inline are the ones their modules use', () => {
    const form = src('src/components/commerce/checkout-form.tsx');
    expect(src('src/lib/cart-sync.ts')).toContain("const SYNC_KEY = 'mechdost-cart-sync'");
    expect(form).toContain("getItem('mechdost-cart-sync')");
  });

  it('the events carry codes only', () => {
    const { checkout_sign_in_chosen: chosen, checkout_draft_restored: restored } = CLIENT_EVENT_SCHEMAS;
    expect(chosen.safeParse({ choice: 'create_account', reason: 'guest' }).success).toBe(true);
    expect(chosen.safeParse({ choice: 'sign_in', reason: 'guest', phone: '98' }).success).toBe(false);
    expect(restored.safeParse({ address: true, business: false }).success).toBe(true);
    expect(restored.safeParse({ address: 'C-605' }).success).toBe(false);
  });

  it('the PIN line promises no list of PIN codes: delivery is wider than 4920', () => {
    for (const m of [en, hi])
      expect(m.checkout.pincodeHint + m.checkout.errService).not.toMatch(/\d|Raipur|रायपुर/);
  });
});
