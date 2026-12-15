import { describe, expect, it } from 'vitest';
import {
  alreadyInvited,
  declinesSales,
  hasTrouble,
  inviteTurn,
  salesAllowed,
  signupLink,
} from '../src/assistant-sales';
import { classifyTrafficSource } from '../src/growth';

describe('declinesSales', () => {
  it.each([
    'not interested',
    'No thanks',
    'please stop messaging me',
    "I don't want anything",
    'mujhe nahi chahiye',
    'interested nahi hu',
    'mat bhejo',
    'मुझे नहीं चाहिए',
    'बंद करो',
  ])('%s', (q) => {
    expect(declinesSales(q)).toBe(true);
  });
  it('does not fire on ordinary questions', () => {
    for (const q of [
      'price of 35Ah battery',
      'bike ke liye tyre batao',
      'exide battery kitne ka hai',
      'सस्ता इंजन ऑयल',
    ])
      expect(declinesSales(q)).toBe(false);
  });
});

describe('hasTrouble', () => {
  it.each([
    'I want a refund',
    'my order is not delivered',
    'this is a scam, worst service',
    'where is my order',
    'part damaged',
    'wrong part sent',
    'mera order abhi tak nahi aaya',
    'shikayat hai',
    'पैसे वापस चाहिए',
    'मेरा ऑर्डर कहाँ है',
  ])('%s', (q) => {
    expect(hasTrouble(q)).toBe(true);
  });
  it('does not fire on a shopping question', () => {
    for (const q of ['35Ah battery for Swift', 'oil change price', 'tyre ka rate'])
      expect(hasTrouble(q)).toBe(false);
  });
});

describe('trouble words that a buyer also uses (founder 2026-12-15)', () => {
  it.each([
    'I need to replace my brake pads',
    'my clutch cable is broken, need a new one',
    'mera belt toota hai, naya chahiye',
    'battery kharab ho gayi, nayi batao',
    'बैटरी खराब हो गई, नई चाहिए',
    'kitne din mein aayega?',
    'delivery kab tak hogi',
    'डिलीवरी कितने दिन में होगी',
    'delivery 1 din mein hogi?',
  ])('%s is not trouble', (q) => {
    expect(hasTrouble(q)).toBe(false);
    expect(salesAllowed(q, [])).toBe(true);
  });
  it.each([
    'the part I received is broken',
    'replace the part you sent',
    'mera order galat aaya',
    'order mein kharab part mila',
    'मुझे खराब पार्ट मिला',
    'my order is delayed',
  ])('%s is trouble', (q) => {
    expect(hasTrouble(q)).toBe(true);
  });
});

describe('inviteTurn (at most N in a conversation, never twice in a row)', () => {
  const link =
    'https://mechdost.com/login?utm_source=whatsapp&utm_medium=bot&utm_campaign=assistant&utm_content=signup';
  it('the first invite is attempt 1', () => {
    expect(inviteTurn(['hello', 'tyre?'], 3)).toEqual({ allowed: true, attempt: 1 });
  });
  it('never in two replies in a row', () => {
    expect(inviteTurn(['a', `b ${link}`], 3)).toEqual({ allowed: false, attempt: 2 });
    expect(inviteTurn([`a ${link}`, 'b'], 3)).toEqual({ allowed: true, attempt: 2 });
  });
  it('stops at the admin maximum', () => {
    expect(inviteTurn([`a ${link}`, 'b', `c ${link}`, 'd', `e ${link}`, 'f'], 3).allowed).toBe(false);
    expect(inviteTurn([`a ${link}`, 'b', `c ${link}`, 'd'], 3)).toEqual({ allowed: true, attempt: 3 });
    expect(inviteTurn([], 0).allowed).toBe(false);
  });
});

describe('signupLink (sign-up returns to the part, founder 2026-12-15)', () => {
  it('carries next to the exact product page and the sign-up tags', () => {
    const url = new URL(signupLink('https://mechdost.com', 'en', '/shop/exide-xplore-xltz4a'));
    expect(url.pathname).toBe('/login');
    expect(url.searchParams.get('next')).toBe('/shop/exide-xplore-xltz4a');
    expect(url.searchParams.get('utm_content')).toBe('signup');
    expect(url.searchParams.get('utm_source')).toBe('whatsapp');
  });
  it('keeps the Hindi locale in the page and in next', () => {
    const url = new URL(signupLink('https://mechdost.com/', 'hi', '/hi/shop/exide-xplore-xltz4a'));
    expect(url.pathname).toBe('/hi/login');
    expect(url.searchParams.get('next')).toBe('/hi/shop/exide-xplore-xltz4a');
  });
  it('first-touch attribution still reads the tags', () => {
    const url = signupLink('https://mechdost.com', 'en', '/shop/x');
    // The sign-in page is where the person lands: the tags in its address are what the first-touch capture reads.
    expect(
      classifyTrafficSource({ search: new URL(url).search, referrer: '', selfHost: 'mechdost.com' }),
    ).toMatchObject({
      srcGroup: 'whatsapp',
      utmSource: 'whatsapp',
      utmMedium: 'bot',
      utmCampaign: 'assistant',
      utmContent: 'signup',
    });
  });
  it.each([
    'https://evil.example/x',
    '//evil.example',
    '/shop/../admin',
    '/shop/UPPER',
    '/admin',
    '/shop/a b',
    '/login',
    'javascript:alert(1)',
    '',
  ])('refuses %s as a return page and signs up plainly', (next) => {
    const url = new URL(signupLink('https://mechdost.com', 'en', next));
    expect(url.searchParams.has('next')).toBe(false);
    expect(url.pathname).toBe('/login');
    expect(url.searchParams.get('utm_content')).toBe('signup');
  });
});

describe('salesAllowed', () => {
  it('remembers an earlier "no" for the whole conversation', () => {
    expect(salesAllowed('price of ceat tyre', [])).toBe(true);
    expect(salesAllowed('price of ceat tyre', ['not interested'])).toBe(false);
    expect(salesAllowed('price of ceat tyre', ['hello', 'where is my order'])).toBe(false);
  });
});

describe('alreadyInvited', () => {
  it('spots the sign-up link in an earlier reply', () => {
    expect(alreadyInvited(['hello'])).toBe(false);
    expect(
      alreadyInvited([
        'New here? https://mechdost.com/login?utm_source=whatsapp&utm_medium=bot&utm_campaign=assistant&utm_content=signup',
      ]),
    ).toBe(true);
  });
});
