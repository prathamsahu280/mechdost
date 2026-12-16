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

describe('signupLink keeps its destination when the search is long (security review 2026-12-15)', () => {
  const nextOf = (url: string) => new URL(url).searchParams.get('next');
  it('a long query is cut at a word boundary, never dropped', () => {
    const long =
      '/shop?q=' +
      encodeURIComponent('exide amaron bearing clutch brake pad belt gasket horn shocker absorber');
    const next = nextOf(signupLink('https://mechdost.com', 'en', long));
    expect(next).not.toBeNull();
    expect(next).toMatch(/^\/shop\?q=[A-Za-z0-9%._-]{1,80}$/u);
    expect(decodeURIComponent(next ?? '')).toBe(
      '/shop?q=exide amaron bearing clutch brake pad belt gasket horn shocker',
    );
  });
  it('the same in Hindi keeps /hi', () => {
    const long =
      '/hi/shop?q=' +
      encodeURIComponent('exide amaron bearing clutch brake pad belt gasket horn shocker absorber');
    expect(nextOf(signupLink('https://mechdost.com', 'hi', long))).toMatch(/^\/hi\/shop\?q=exide/u);
  });
  it('a query that cannot be shortened falls back to the shop, never to the home page', () => {
    expect(nextOf(signupLink('https://mechdost.com', 'en', '/shop?q=' + 'x'.repeat(200)))).toBe('/shop');
    expect(nextOf(signupLink('https://mechdost.com', 'hi', '/hi/shop?q=%%%'))).toBe('/hi/shop');
  });
  it('a huge query is not scanned word by word: it goes to the shop at once', () => {
    const huge = '/shop?q=' + encodeURIComponent('word '.repeat(5000));
    const t0 = performance.now();
    expect(nextOf(signupLink('https://mechdost.com', 'en', huge))).toBe('/shop');
    expect(performance.now() - t0).toBeLessThan(25);
  });
  it('other pages that are refused still sign up plainly', () => {
    expect(nextOf(signupLink('https://mechdost.com', 'en', '/admin'))).toBeNull();
  });
});

describe('upset or buying: one table (security review 2026-12-15)', () => {
  const TROUBLE_CASES = [
    'paisa wapas karo',
    'mera paisa wapas chahiye',
    'product kharab nikla',
    'please replace this faulty one',
    'tuta hua aaya',
    'tuta hua part aaya hai',
    'galat part bheja',
    'galat product mila mujhe',
    'wrong one delivered',
    'I got a broken part',
    'the battery you sent is dead',
    'this part is not working, send a new one',
    'refund chahiye',
    'पैसे वापस करो',
    'खराब निकला',
    'टूटा हुआ आया',
    'गलत पार्ट भेजा',
    'यह खराब निकला, बदल दो',
    'मुझे गलत प्रोडक्ट मिला',
    'I want my money back',
    'I am not happy with this',
    'very disappointed',
    'bad service yaar',
    'ghatiya part diya',
    'order nahi pahuncha',
    'delivery late hui, late delivery',
    'I will go to consumer court',
    'police mein complaint karunga',
    'मैं नाखुश हूँ',
    'बहुत निराश हूँ',
    'घटिया सर्विस',
    'खराब सर्विस है',
    'ऑर्डर नहीं पहुँचा',
    'पुलिस में जाऊँगा',
    'कंज्यूमर कोर्ट जाऊँगा',
    'पैसे वापस चाहिए',
    'I am very upset',
    'this is a waste of money',
    'I am fed up',
    'never buying again',
    'bad experience overall',
    'poor service',
    'awful part',
    'horrible',
    'this is disappointing',
    'I will take legal action',
    'my lawyer will write',
    'nahi aya abhi tak',
    'delivery nahi hui',
    'order late ho gaya',
    'mujhe gussa aa raha hai',
    'तुम लोग चोर हो',
    'मैं बहुत परेशान हूँ',
    'mera paisa barbaad ho gaya',
    'paisa barbaad',
    'मेरे पैसे कट गए',
    'kab aayega mera parcel',
    'nakli part aaya hai',
    'I am furious',
    'I am furious with this',
    'no one answers my calls',
    'nobody answers my calls',
  ];
  const BUYING_CASES = [
    'brake pad kharab ho gaya, naya chahiye',
    'replace karna hai, rate?',
    'broken mirror ka price',
    'battery kharab ho gayi, nayi batao',
    'mera belt toota hai, naya chahiye',
    'I need to replace my brake pads',
    'my clutch cable is broken, need a new one',
    'बैटरी खराब हो गई, नई चाहिए',
    'ब्रेक पैड बदलना है, रेट?',
    'kitne din mein aayega?',
    'mera order kaise karu',
    'mera order kaise place karu?',
    'not satisfied with old brand, suggest another',
    'I am not satisfied with my current tyres, which brand is better?',
    'पुरानी बैटरी बर्बाद हो गई, नई चाहिए',
    'original hai ya nakli battery?',
    'nakli parts se kaise bache',
    'mera order kab karu',
    'how do I avoid fake parts?',
    'असली है या नकली बैटरी?',
    'old battery barbaad ho gayi, nayi chahiye',
    'मेरा ऑर्डर कैसे करूँ',
  ];
  it.each(TROUBLE_CASES)('"%s" is trouble: no pitch, no invite', (q) => {
    expect(hasTrouble(q)).toBe(true);
    expect(salesAllowed(q, [])).toBe(false);
  });
  it.each(BUYING_CASES)('"%s" is a buyer: sales stay on', (q) => {
    expect(hasTrouble(q)).toBe(false);
    expect(salesAllowed(q, [])).toBe(true);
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
