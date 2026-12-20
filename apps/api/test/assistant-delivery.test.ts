import { describe, expect, it } from 'vitest';
import {
  asksDelivery,
  deliveryReply,
  guardPinList,
  mentionsPinList,
  pincodeIn,
} from '../src/assistant/delivery';

const ONE_DAY = ['492001', '492004', '492006', '492007', '492099'];
const ON_ORDER = { daysMin: 2, daysMax: 4 };
const facts = (over = {}) => ({
  promise: 'local' as const,
  reason: null,
  courier: null,
  onOrder: ON_ORDER,
  ...over,
});

describe('delivery question detector', () => {
  it.each([
    'do you deliver to Raipur?',
    'how many days will delivery take',
    'delivery kitne din mein hogi?',
    'kitne din mein aayega?',
    'kab tak delivery milegi',
    'कितने दिन में डिलीवरी होगी',
    'डिलीवरी कब तक होगी?',
    'can I get it tomorrow, same day delivery?',
    'mere area me delivery hoti hai kya',
    '492001 me delivery kab tak',
  ])('"%s" is a delivery question', (q) => {
    expect(asksDelivery(q)).toBe(true);
  });
  it.each([
    'my order is not delivered',
    'mera order abhi tak nahi aaya',
    'where is my order',
    'delivery delayed hai',
    'delivery code kya hai',
    'delivery charge kitna hai',
    'I want to become a delivery partner',
    'exide battery price',
    'hello',
    'मेरा ऑर्डर कहाँ है',
  ])('"%s" is not', (q) => {
    expect(asksDelivery(q)).toBe(false);
  });
});

describe('PIN code in a message', () => {
  it('finds a six-digit PIN, also in Devanagari digits', () => {
    expect(pincodeIn('492001')).toBe('492001');
    expect(pincodeIn('mera pin 492004 hai')).toBe('492004');
    expect(pincodeIn('४९२००१')).toBe('492001');
  });
  it('never takes a phone number, a longer number or a leading zero', () => {
    expect(pincodeIn('call 7978776551')).toBeNull();
    expect(pincodeIn('0492001')).toBeNull();
    expect(pincodeIn('4920011')).toBeNull();
    expect(pincodeIn('order 12')).toBeNull();
  });
});

describe('the delivery answer (founder 2026-12-15)', () => {
  it.each(['en', 'hi', 'hinglish'] as const)(
    '%s: with no PIN it says it in words and asks for the PIN',
    (style) => {
      const r = deliveryReply(style, null, null, ONE_DAY);
      expect(r.kind).toBe('ask');
      for (const pin of ONE_DAY) expect(r.text).not.toContain(pin);
      expect(r.text).toMatch(style === 'hi' ? /24 घंटे/u : style === 'en' ? /24 hours/u : /24 ghante/u);
    },
  );

  it.each(['en', 'hi', 'hinglish'] as const)(
    '%s: a PIN in the 1-day list gets 1 day, plus the on-order range',
    (style) => {
      const r = deliveryReply(style, '492001', facts(), ONE_DAY);
      expect(r.kind).toBe('one_day');
      expect(r.text).toContain('492001');
      expect(r.text).toContain('1 ');
      expect(r.text).toContain('2-4');
      for (const other of ONE_DAY.filter((p) => p !== '492001')) expect(r.text).not.toContain(other);
    },
  );

  it('a local PIN outside the list never gets a 1-day promise', () => {
    for (const style of ['en', 'hi', 'hinglish'] as const) {
      const r = deliveryReply(style, '492010', facts(), ONE_DAY);
      expect(r.kind).toBe('local');
      expect(r.text).not.toMatch(/\b1 (day|din)\b|1 दिन/u);
      expect(r.text).toContain('492010');
    }
  });

  it('a courier PIN gets the real window', () => {
    const r = deliveryReply(
      'en',
      '495001',
      facts({ promise: 'courier', courier: { daysMin: 4, daysMax: 6 } }),
      ONE_DAY,
    );
    expect(r.kind).toBe('courier');
    expect(r.text).toContain('4-6');
    expect(r.text).not.toMatch(/\b1 day\b/u);
  });

  it('an unserved or unknown PIN says so', () => {
    expect(
      deliveryReply('en', '110001', facts({ promise: 'unavailable', reason: 'outside_state' }), ONE_DAY).kind,
    ).toBe('none');
    expect(
      deliveryReply('en', '492555', facts({ promise: 'unavailable', reason: 'unknown' }), ONE_DAY).kind,
    ).toBe('unknown');
  });

  it('follows the list the admin sets: nothing is hard-coded', () => {
    expect(deliveryReply('en', '492001', facts(), ['492010']).kind).toBe('local');
    expect(deliveryReply('en', '492010', facts(), ['492010']).kind).toBe('one_day');
    expect(deliveryReply('en', null, null, []).text).not.toMatch(/\b1 day\b/u);
  });

  it('no reply to a delivery question contains the configured PIN list', () => {
    for (const style of ['en', 'hi', 'hinglish'] as const)
      for (const pin of [null, '492001', '492010', '110001'])
        for (const f of [facts(), facts({ promise: 'unavailable', reason: 'outside_state' }), null]) {
          const r = deliveryReply(style, pin, pin ? f : null, ONE_DAY);
          const shown = ONE_DAY.filter((p) => r.text.includes(p));
          expect(shown.filter((p) => p !== pin)).toEqual([]);
        }
  });
});

describe('PIN list guard on any reply (model text included)', () => {
  it('spots two or more of the configured PINs that the customer did not write', () => {
    expect(mentionsPinList('We deliver to 492001, 492004 and 492006 in 1 day', ONE_DAY, 'delivery?')).toBe(
      true,
    );
    expect(mentionsPinList('We deliver to 492001 in 1 day', ONE_DAY, '492001 delivery?')).toBe(false);
    expect(mentionsPinList('492001 and 492004', ONE_DAY, '492001 ya 492004?')).toBe(false);
  });
  it('swaps a reply that prints the list for the words-only answer', () => {
    const bad = 'Delivery in 1 day to 492001, 492004, 492006, 492007, 492099';
    const fixed = guardPinList(bad, 'en', ONE_DAY, 'delivery?');
    for (const p of ONE_DAY) expect(fixed).not.toContain(p);
    expect(guardPinList('Hello', 'en', ONE_DAY, 'x')).toBe('Hello');
  });
});
