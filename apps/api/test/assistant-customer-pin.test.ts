import { describe, expect, it } from 'vitest';
import { hasTrouble, salesAllowed } from '@mechdost/shared/assistant-sales';
import { customerPinOf, resolvePin } from '../src/assistant/customer-pin';
import { asksDelivery } from '../src/assistant/delivery';
import { finalizeOutgoing, type OutgoingContext } from '../src/assistant/outgoing';

const IN = '492001';
const ONE_DAY = ['492001', '492004', '492006', '492007', '492099'];
const ctx = (over: Partial<OutgoingContext> = {}): OutgoingContext => ({
  style: 'en',
  oneDayPins: ONE_DAY,
  customerText: '',
  registered: false,
  pin: null,
  pinReplacement: null,
  teamReply: false,
  onOrder: null,
  hasProducts: true,
  unmatched: null,
  ...over,
});

describe("the customer's PIN is one value, and doubt never gives a 1-day promise (final review 2026-12-16)", () => {
  it.each([
    'Exide battery for activa, deliver to 560001?',
    'pincode 560 001 par chahiye',
    'pin: 560-001 hai',
    '560001 mein delivery hoti hai?',
    'क्या ५६०००१ पर डिलीवरी होगी',
    'I live in 560001',
    'my pin is 560001',
    '560001',
    '560001 bangalore',
  ])('a newer PIN in a plain sentence beats the older one and the saved one: %s', (message) => {
    expect(customerPinOf([`pin ${IN}`, message])).toBe('560001');
    expect(resolvePin([`pin ${IN}`, message], IN)).toBe('560001');
    expect(resolvePin([message], IN)).toBe('560001');
  });

  it('a later correction to a PIN in the list wins as well', () => {
    expect(resolvePin(['deliver to 560001?', `sorry, ${IN} mein bhejna hai`])).toBe(IN);
  });

  it.each(['bearing 620300', 'part number 620300 chahiye', 'order 620300', 'बेयरिंग 620300'])(
    'a part or order number is not a PIN and keeps the known one: %s',
    (message) => {
      expect(customerPinOf([message])).toBeNull();
      expect(resolvePin([message], IN)).toBe(IN);
    },
  );

  it.each([
    'bearing 620300 deliver kab hoga',
    'I was looking at something with 620300 written on the old box yesterday',
  ])('six digits that could be either leave the PIN unknown, never the saved one: %s', (message) => {
    expect(resolvePin([message], IN)).toBeNull();
    const out = finalizeOutgoing(
      'It will be delivered in 1 day.',
      ctx({ pin: resolvePin([message], IN) }),
    ).text;
    expect(out).toContain('selected Raipur PIN codes');
  });

  it.each(['bearing 6309 hai? deliver to 560001', 'Exide battery 35Ah ka rate? deliver to 560001'])(
    'a number after "to" is the PIN even beside a part word: %s',
    (message) => {
      expect(resolvePin([message], IN)).toBe('560001');
    },
  );

  it.each([
    'ship parts up to 150000',
    'deliver up to 150000',
    'ship up to 150000',
    'courier 120000 pieces',
    'send 100000 units',
    'deliver upto 200000 pcs',
    'ship up to 120000 items',
  ])('a quantity or a limit is not a PIN: %s', (message) => {
    expect(resolvePin([message], '492001')).toBe('492001');
  });

  it.each(['deliver up to 492001', 'deliver upto 492001', 'ship up to 492001 by tomorrow'])(
    'a delivery word before "up to" makes the number the PIN: %s',
    (message) => {
      expect(resolvePin([message], '560001')).toBe('492001');
    },
  );

  it.each([
    'compare to 620300',
    'change to 628901',
    'up to 150000 rs',
    'upto 150000',
    'upto150000',
    'up-to 150000 chahiye',
    'upgrade to 625001 model',
    'delivery at 100000 km',
    'budget 150000 rs',
    'switch to 620300',
  ])('a number that is not a place never replaces the known PIN: %s', (message) => {
    expect(resolvePin([message], IN)).toBe(IN);
  });

  it.each([
    'please ship it to 560001',
    'send the battery to 560001',
    'courier at 560001 ok?',
    'ship up to 560001 by tomorrow',
    'delivery upto560001 please',
  ])('a delivery word before "to" makes the number the PIN: %s', (message) => {
    expect(resolvePin([message], IN)).toBe('560001');
  });

  it.each(['battery for 560001 and 492001 both', 'pin 492001 ya 560001?'])(
    'two different PINs in one message are not one PIN: %s',
    (message) => {
      expect(resolvePin([message], IN)).toBeNull();
    },
  );

  it('no PIN in the thread: the saved one, then the one chosen on the site', () => {
    expect(resolvePin(['battery chahiye'], null, '492004')).toBe('492004');
    expect(resolvePin(['battery chahiye'], IN, '492004')).toBe(IN);
    expect(resolvePin([], null, undefined)).toBeNull();
  });

  it('stays fast on hostile input', () => {
    const t0 = performance.now();
    resolvePin([`pin${' '.repeat(40_000)}x`, '1 '.repeat(20_000), 'deliver '.repeat(5000)], IN);
    expect(performance.now() - t0).toBeLessThan(200);
  });
});

describe('removing a promise never leaves a broken sentence', () => {
  it.each([
    'For an order problem I cannot see orders from this number. Type "agent" and a person will reply here.',
    'Type "agent" and a person will reply here within a few minutes.',
    'Type agent and someone will reply here. Meanwhile the Amaron is ₹4,000.',
    'Order ki dikkat ke liye "agent" likhiye, ek person yahin jawab dega.',
  ])('the real hand-off keyword stays whole: %s', (reply) => {
    expect(finalizeOutgoing(reply, ctx()).text).toBe(reply);
  });

  it.each([
    'Brake pad costs ₹450 and our team will call you.',
    'Send us the label photo and our team will call you.',
    'Please share your bike model, our team will get back to you.',
    'Yes, our team will contact you. The Amaron is ₹4,000.',
  ])('no dangling "and", comma or joined sentence: %s', (reply) => {
    const out = finalizeOutgoing(reply, ctx()).text;
    expect(out).not.toMatch(/(?:\band|\bor|\bbut|\baur|और|,)\s*(?:[.!?।]|$|\s[A-Z])/u);
    expect(out).not.toMatch(/team will/iu);
  });

  it('the keyword does not excuse a promised phone call', () => {
    const out = finalizeOutgoing(
      'Type "agent" and our team will call you back. The Amaron is ₹4,000.',
      ctx(),
    ).text;
    expect(out).not.toMatch(/call you/iu);
    expect(out).toContain('₹4,000');
  });

  it('an offer to check is not a follow-up promise', () => {
    const reply = 'We can check the fitment if you tell me your bike model.';
    expect(finalizeOutgoing(reply, ctx()).text).toBe(reply);
  });
});

describe('other ways to promise a day, for a product we order in', () => {
  it.each([
    'It will be delivered within a day.',
    'Delivery in 1 working day.',
    'It will reach you in 24 hrs.',
    'We ship it overnight, delivery is free.',
    'Aapki battery kal mil jayegi, delivery free hai.',
  ])('%s', (reply) => {
    const out = finalizeOutgoing(reply, ctx({ onOrder: { min: 2, max: 4 } })).text;
    expect(out).toMatch(/2-4/u);
  });
});

describe('a late or lost order is never answered with "we deliver in 1 day" or a sales pitch', () => {
  it.each([
    'order kahan hai',
    'mera ऑर्डर कहाँ है',
    'डिलीवरी नहीं हुई',
    'सर्विस बहुत खराब है',
    'bahut bura laga delivery kab hogi',
    'पैसा बर्बाद',
    'my money got deducted',
    'not satisfied with the product',
    'this is a fake product',
    'nobody replied to me',
    'I paid but nothing came, when is delivery',
  ])('%s', (message) => {
    expect(hasTrouble(message)).toBe(true);
    expect(asksDelivery(message)).toBe(false);
    expect(salesAllowed(message, [])).toBe(false);
  });

  it.each([
    'delivery kab hogi',
    'kya Raipur mein delivery hai',
    'battery kitne din mein milegi',
    'fog lamp chahiye',
    'order kahan se karun',
  ])('a buyer is still a buyer: %s', (message) => {
    expect(hasTrouble(message)).toBe(false);
  });
});
