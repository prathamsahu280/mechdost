import { describe, expect, it } from 'vitest';
import { finalizeOutgoing, pinsIn, type OutgoingContext } from '../src/assistant/outgoing';
import { guessPartKind } from '../src/assistant/part-kind';

const PINS = ['492001', '492004', '492006', '492007', '492099'];
const ctx = (over: Partial<OutgoingContext> = {}): OutgoingContext => ({
  style: 'en',
  oneDayPins: PINS,
  customerText: 'do you have bearing 6999?',
  registered: false,
  hasProducts: false,
  unmatched: { guess: null, nearShown: false, savedVehicle: null },
  ...over,
});
const none = (text: string) => {
  for (const p of PINS) expect(pinsIn(text)).not.toContain(p);
};

describe('PIN list: written any way, never printed', () => {
  it.each([
    [
      'plain list',
      'We deliver in 1 day to 492001, 492004, 492006, 492007 and 492099. Which vehicle is it for?',
    ],
    ['with spaces inside', 'Delivery in 1 day: 4 9 2 0 0 1, 49 20 04 and 492 006. Which vehicle?'],
    ['dashed', 'PINs 492-001, 492-004, 492-006 get 1 day. Which vehicle?'],
    ['a range', 'All of 492001 to 492099 get 1 day. Which vehicle?'],
    ['a dashed range', 'Delivery 492001-492099 in 1 day. Which vehicle?'],
    ['a Hindi range', '492001 से 492099 तक 1 दिन में। किस गाड़ी के लिए?'],
    ['Devanagari digits', '१ दिन में ४९२००१, ४९२००४ और ४९२००६ पर। किस गाड़ी के लिए?'],
    ['on separate lines', 'Delivery in 1 day:\n492001\n492004\n492006\nWhich vehicle?'],
  ])('%s', (_n, text) => {
    const out = finalizeOutgoing(text, ctx({ customerText: 'do you deliver?' }));
    none(out.text);
    expect(out.text.trim()).not.toBe('');
    expect(out.fixes).toContain('pin_list');
  });

  it("the customer's own PIN may be repeated back", () => {
    const text = 'Yes, we deliver to 492001 in 1 day for parts our shop has listed.';
    const out = finalizeOutgoing(text, ctx({ customerText: 'mera pin 492001 hai' }));
    expect(out.text).toBe(text);
    expect(out.fixes).toEqual([]);
  });
  it("the customer's own PIN in Devanagari digits is also theirs", () => {
    const text = '492001 mein 1 din mein delivery hoti hai.';
    expect(finalizeOutgoing(text, ctx({ style: 'hinglish', customerText: 'मेरा पिन ४९२००१' })).fixes).toEqual(
      [],
    );
  });
  it('two of the customer own PINs are fine, a third from the list is one PIN only', () => {
    const text = '492001 and 492004 both get 1 day.';
    expect(finalizeOutgoing(text, ctx({ customerText: '492001 or 492004?' })).fixes).toEqual([]);
  });
  it('keeps the rest of the reply: only the sentence with the list goes', () => {
    const out = finalizeOutgoing(
      'These may fit. We deliver in 1 day to 492001, 492004, 492006. Which vehicle is it for?',
      ctx({ hasProducts: true, unmatched: null }),
    );
    expect(out.text).toBe('These may fit. Which vehicle is it for?');
  });
});

describe('no stock claim, no denial, no claim of having an unmatched part', () => {
  it.each([
    ["We don't have bearing 6999. Which vehicle is it for?"],
    ['It is not in our catalogue.'],
    ['Yes, we have it in stock! Which vehicle?'],
    ['We can get it for you.'],
  ])('unmatched: "%s" never goes out', (text) => {
    const out = finalizeOutgoing(text, ctx());
    expect(out.text).toContain("couldn't find that exact one yet");
    expect(out.text).toMatch(/\?/u);
    expect(out.text).not.toMatch(/we don't have|in stock|not in our catalogue|we can get/iu);
  });
  it('a stock claim is dropped even when products were found', () => {
    const out = finalizeOutgoing(
      'The Exide battery is in stock. It fits your Swift.',
      ctx({ hasProducts: true, unmatched: null }),
    );
    expect(out.text).toBe('It fits your Swift.');
  });
  it('a reply that is only a stock claim becomes a short neutral line, never empty', () => {
    const out = finalizeOutgoing('In stock.', ctx({ hasProducts: true, unmatched: null }));
    expect(out.text).toBe('Here is what I found.');
  });
});

describe('no invite to a registered customer', () => {
  it.each([
    'Register free on the website to order this part. Which vehicle?',
    'You can sign up on the website to see all options.',
    'अपना खाता बनाने के लिए वेबसाइट पर रजिस्टर करें। किस गाड़ी के लिए?',
  ])('"%s" is dropped for a registered customer', (text) => {
    const out = finalizeOutgoing(text, ctx({ registered: true, hasProducts: true, unmatched: null }));
    expect(out.text).not.toMatch(/register|sign up|रजिस्टर/iu);
    expect(out.fixes).toContain('invite');
  });
  it('a sign-up link line is a bug for a registered customer and is removed', () => {
    const out = finalizeOutgoing(
      'Which vehicle is it for?\n\nRegister free to search: https://mechdost.com/login?next=%2Fshop&utm_content=signup',
      ctx({ registered: true, hasProducts: true, unmatched: null }),
    );
    expect(out.text).toBe('Which vehicle is it for?');
  });
  it('a guest keeps the invite', () => {
    const t = 'Which vehicle?\n\nRegister free to search: https://mechdost.com/login?utm_content=signup';
    expect(finalizeOutgoing(t, ctx({ hasProducts: true, unmatched: null })).text).toBe(t);
  });
});

describe('a guard never leaves an empty, cut-off or ungrammatical reply, in all three languages', () => {
  it.each(['en', 'hi', 'hinglish'] as const)('%s', (style) => {
    const bad = ['We deliver to 492001, 492004, 492006, 492007, 492099.', 'In stock.', '', '   '];
    // A denial only breaks a rule about a part nobody matched.
    const badUnmatched = [...bad, "We don't have it."];
    for (const text of badUnmatched)
      for (const unmatched of [
        ...(bad.includes(text) ? [null] : []),
        { guess: guessPartKind('6203'), nearShown: true, savedVehicle: null },
        { guess: null, nearShown: false, savedVehicle: 'Honda Activa' },
      ]) {
        const out = finalizeOutgoing(
          text,
          ctx({ style, hasProducts: unmatched === null, unmatched, customerText: 'x' }),
        );
        expect(out.text.trim().length).toBeGreaterThan(8);
        expect(/[.?!।]$/u.test(out.text.trim())).toBe(true);
        none(out.text);
        if (style === 'hi') expect(/[ऀ-ॿ]/u.test(out.text)).toBe(true);
        if (style === 'hinglish') expect(/[ऀ-ॿ]/u.test(out.text)).toBe(false);
      }
  });
});

describe('every outgoing WhatsApp message goes through the one function', () => {
  it('the autoreply has one place that sends, and it finalizes first', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../src/assistant/whatsapp-autoreply.ts', import.meta.url), 'utf8');
    expect(src.match(/deps\.send\(/gu)).toHaveLength(1);
    expect(src).toMatch(/finalizeOutgoing\(rawBody,/u);
    const web = readFileSync(new URL('../src/routes/assistant.ts', import.meta.url), 'utf8');
    expect(web).toMatch(/finalizeOutgoing\(r\.reply,/u);
  });
});

describe('"1 day" is only promised where a PIN is known to be in the list (founder 2026-12-15, review)', () => {
  const guest = (text: string, over: Partial<OutgoingContext> = {}) =>
    finalizeOutgoing(
      text,
      ctx({ hasProducts: true, unmatched: null, customerText: 'battery for swift', ...over }),
    );
  it.each([
    [
      'The Exide battery is ₹4,321, available to order with 1 day delivery. Which model?',
      'The Exide battery is ₹4,321, available to order with 1 day delivery in selected Raipur PIN codes. Which model?',
    ],
    ['Delivery in 1 day.', 'Delivery in 1 day in selected Raipur PIN codes.'],
    ['It reaches you in about 1 day.', 'It reaches you in about 1 day in selected Raipur PIN codes.'],
    ['Order now for one-day delivery.', 'Order now for one-day delivery in selected Raipur PIN codes.'],
  ])('en, no PIN known: "%s"', (text, expected) => {
    const out = guest(text);
    expect(out.text).toBe(expected);
    expect(out.fixes).toContain('one_day');
  });
  it('hinglish and Hindi say it in words too', () => {
    expect(
      guest('Ye order ke liye available hai, delivery 1 din mein hogi.', { style: 'hinglish' }).text,
    ).toBe('Ye order ke liye available hai, delivery 1 din mein hogi (chune hue Raipur PIN code mein).');
    expect(guest('डिलीवरी 1 दिन में होगी।', { style: 'hi' }).text).toContain('(चुने हुए रायपुर पिन कोड में)');
  });
  it('leaves it alone once the customer gave a PIN, or the account has a saved one', () => {
    const text = 'Available to order with 1 day delivery.';
    expect(guest(text, { customerText: 'pin 492001, battery' }).text).toBe(text);
    expect(guest(text, { savedPin: '492001' }).text).toBe(text);
  });
  it('is idempotent and never touches other day counts or the PIN words themselves', () => {
    const words = 'Delivery in 1 day in selected Raipur PIN codes.';
    expect(guest(words).text).toBe(words);
    expect(guest(words).fixes).toEqual([]);
    expect(guest('Delivery usually in 2-4 days.').text).toBe('Delivery usually in 2-4 days.');
    expect(guest('A 1 day warranty claim window.').text).toBe('A 1 day warranty claim window.');
  });
});

describe('prices always in Indian format with the rupee sign', () => {
  const price = (text: string) => finalizeOutgoing(text, ctx({ hasProducts: true, unmatched: null })).text;
  it.each([
    ['It is Rs 4321.', 'It is ₹4,321.'],
    ['Price: Rs. 12500.50 only', 'Price: ₹12,500.50 only'],
    ['MRP ₹4999, now ₹4321', 'MRP ₹4,999, now ₹4,321'],
    ['INR 100000 total', '₹1,00,000 total'],
    ['rs 450', '₹450'],
    ['₹1,00,000 and ₹4,321', '₹1,00,000 and ₹4,321'],
  ])('"%s"', (text, expected) => {
    expect(price(text)).toBe(expected);
  });
  it('never touches a web address or a code', () => {
    const t = 'More: https://mechdost.com/shop?q=Rs4321 and part RS4321.';
    expect(price(t)).toBe(t);
  });
});

describe("the 1-day promise needs the customer's real PIN in the list and a shop-listed product (review 2026-12-15)", () => {
  const claim = 'It is available to order with 1 day delivery.';
  const run = (text: string, over: Partial<OutgoingContext> = {}) =>
    finalizeOutgoing(
      text,
      ctx({ hasProducts: true, unmatched: null, customerText: 'battery for swift', ...over }),
    );
  const outside =
    'We deliver to 492010. The time depends on the part: the product page shows the exact days before you order.';

  it('a number that is not a PIN does not make the PIN known', () => {
    expect(run(claim, { customerText: 'bearing part number 620300' }).text).toContain(
      'in selected Raipur PIN codes',
    );
    expect(run(claim, { customerText: 'bearing 620300' }).text).toContain('in selected Raipur PIN codes');
    expect(run(claim, { customerText: '620300' }).text).toContain('1 day delivery');
  });
  it('a PIN in the list and a shop product: the model words stand', () => {
    expect(run(claim, { customerText: 'my pin 492001' }).text).toBe(claim);
    expect(run(claim, { customerText: 'my pin is 492001' }).text).toBe(claim);
    expect(run(claim, { customerText: 'mera pincode hai 492001' }).text).toBe(claim);
    expect(run(claim, { customerText: 'पिन कोड 492001' }).text).toBe(claim);
    expect(run(claim, { savedPin: '492004' }).text).toBe(claim);
  });
  it('a PIN outside the list: the claim is replaced by that PIN real answer', () => {
    const r = run(`Great. ${claim} Which model?`, { customerText: 'pin 492010', pinReplacement: outside });
    expect(r.text).toBe(`Great. ${outside} Which model?`);
    expect(r.fixes).toContain('one_day');
    expect(run(claim, { savedPin: '492010', pinReplacement: outside }).text).toBe(outside);
  });
  it('a PIN in the list but a product we order in: replaced too', () => {
    const r = run(claim, {
      customerText: 'pin 492001',
      onOrder: true,
      pinReplacement: 'Yes, 1 day for listed parts; other parts 2-4 days.',
    });
    expect(r.text).toBe('Yes, 1 day for listed parts; other parts 2-4 days.');
  });
  it('without a replacement the claim is qualified, never left bare', () => {
    expect(run(claim, { customerText: 'pin 492010' }).text).toContain('in selected Raipur PIN codes');
  });
  it.each([
    ['en', 'Delivery is next day.', 'next day'],
    ['en', 'We offer same-day delivery.', 'same-day'],
    ['en', 'It reaches you in 24 hours.', '24 hours'],
    ['en', 'Delivery tomorrow.', 'tomorrow'],
    ['hinglish', 'Delivery ek din mein hogi.', 'ek din'],
    ['hinglish', 'Delivery kal tak ho jayegi.', 'kal tak'],
    ['hinglish', 'Delivery agle din milegi.', 'agle din'],
    ['hi', 'डिलीवरी एक दिन में होगी।', 'एक दिन'],
    ['hi', 'डिलीवरी १ दिन में होगी।', '१ दिन'],
    ['hi', 'डिलीवरी अगले दिन होगी।', 'अगले दिन'],
  ] as const)('%s: "%s" is a 1-day claim and is said for the selected PIN codes', (style, text, _phrase) => {
    const r = run(text, { style });
    expect(r.fixes).toContain('one_day');
    expect(r.text).toMatch(/selected Raipur PIN codes|chune hue Raipur|चुने हुए रायपुर/u);
  });
  it.each([
    'Refund in 1 day.',
    'We reply within 24 hours.',
    'Refund within 24 hours of delivery.',
    'Support answers next day.',
    'Replacement in 1 day after we check it.',
  ])('not about delivery: "%s" is untouched', (text) => {
    expect(run(text).text).toBe(text);
  });
});

describe('prices are reformatted only when clearly one price', () => {
  const price = (text: string) => finalizeOutgoing(text, ctx({ hasProducts: true, unmatched: null })).text;
  it.each([
    ['₹499,599 for both', '₹499,599 for both'],
    ['Rs 499,599 for the pair', 'Rs 499,599 for the pair'],
    ['6203 RS 10', '6203 RS 10'],
    ['bearing 6203 Rs 10 each', 'bearing 6203 Rs 10 each'],
    ['Rs 10W-30 oil', 'Rs 10W-30 oil'],
    ['It is Rs 4321.', 'It is ₹4,321.'],
    ['₹1,23,456 total', '₹1,23,456 total'],
    ['₹4,321 and ₹4999', '₹4,321 and ₹4,999'],
  ])('%s', (text, expected) => {
    expect(price(text)).toBe(expected);
  });
});

describe('a reply that stops mid-sentence is cut to its last full sentence, on every path', () => {
  it('prose that stops: the last whole sentence stays', () => {
    const t =
      'I could not find that exact one yet, so I cannot confirm it for your Swift. You can browse the full range on the website for Swift parts, and the part can be checked there by vehicle. All products';
    expect(finalizeOutgoing(t, ctx({ hasProducts: true, unmatched: null })).text).toBe(
      'I could not find that exact one yet, so I cannot confirm it for your Swift. You can browse the full range on the website for Swift parts, and the part can be checked there by vehicle.',
    );
  });
  it('keeps the link lines after it', () => {
    const t =
      'Which vehicle and model is it for? The parts may fit your Swift and you can check the details on the product page and all\n\nMore options: https://mechdost.com/shop';
    const out = finalizeOutgoing(t, ctx({ hasProducts: true, unmatched: null })).text;
    expect(out).toBe('Which vehicle and model is it for?\n\nMore options: https://mechdost.com/shop');
  });
  it.each([
    '*Exide Mileage 35Ah*',
    '🚚 Delivery in about 2 days',
    'Price ₹4,321',
    'Hello Asha',
    '₹385 · 1 L · 10W-30',
  ])('a short or card line is never cut: %s', (t) => {
    expect(finalizeOutgoing(t, ctx({ hasProducts: true, unmatched: null })).text).toBe(t);
  });
  it('a single cut-off sentence with no whole sentence before it is kept as it is', () => {
    const t = 'The Exide Mileage 35Ah battery is a good fit for your Swift petrol and the';
    expect(finalizeOutgoing(t, ctx({ hasProducts: true, unmatched: null })).text).toBe(t);
  });
  it('Hindi: cut at the last purna viram', () => {
    const t =
      'यह पार्ट अभी हमारे पास नहीं मिला। आप वेबसाइट पर पूरा कैटलॉग देख सकते हैं और अपनी गाड़ी के हिसाब से खोज सकते हैं और फिर';
    expect(finalizeOutgoing(t, ctx({ style: 'hi', hasProducts: true, unmatched: null })).text).toBe(
      'यह पार्ट अभी हमारे पास नहीं मिला।',
    );
  });
});

describe('no promise of a follow-up that nobody keeps (lead 2026-12-16, conversation 12)', () => {
  const run = (text: string, over: Partial<OutgoingContext> = {}) =>
    finalizeOutgoing(
      text,
      ctx({ hasProducts: true, unmatched: null, customerText: 'part for my swift', ...over }),
    );
  it.each([
    'Please browse the site for Swift parts, and our team can help you match it.',
    "We'll check and tell you.",
    'We will check and let you know.',
    'Someone will call you back soon.',
    'Our team will contact you shortly.',
    'A person will get back to you.',
    'We will call you with the price.',
    'We will look into it and update you.',
    'Hum pata karke batayenge.',
    'Hum check karke bata denge.',
    'Hamari team aapko call karegi.',
    'Team aapse sampark karegi.',
    'Hum aapko wapas call karenge.',
    'हम पता करके बताएँगे।',
    'हमारी टीम आपसे संपर्क करेगी।',
    'हम आपको वापस कॉल करेंगे।',
    'हमारी टीम मिलान करने में मदद करेगी।',
  ])('"%s" is cut', (text) => {
    const out = run(`Useful sentence one. ${text} Useful sentence two.`);
    expect(out.text).toBe('Useful sentence one. Useful sentence two.');
    expect(out.fixes).toContain('follow_up');
  });
  it('the unmatched flow keeps its honest words and link', () => {
    const t =
      'I could not find that exact one yet. Please browse the site for Maruti Swift parts, and our team can help you match it.\n\nMore options on the website: https://mechdost.com/shop';
    const out = finalizeOutgoing(
      t,
      ctx({ unmatched: { guess: null, nearShown: false, savedVehicle: null } }),
    );
    expect(out.text).toBe(
      'I could not find that exact one yet.\n\nMore options on the website: https://mechdost.com/shop',
    );
    expect(out.text).not.toMatch(/team/iu);
  });
  it('a real hand-off (a person replies in this chat) is allowed', () => {
    const t = 'A person from the MechDost team will reply here.';
    expect(run(t, { teamReply: true }).text).toBe(t);
    expect(run('हमारी टीम का कोई व्यक्ति यहीं जवाब देगा।', { teamReply: true, style: 'hi' }).fixes).toEqual([]);
  });
  it('typing "agent" or calling is an offer, not a promise, and stays', () => {
    for (const t of [
      'Or type "agent" to talk to a person.',
      'For help, call MechDost on 7978776551.',
      'Please call us on 7978776551.',
    ])
      expect(run(t).text).toBe(t);
  });
  it('a sentence that is only a promise leaves a short neutral line, never an empty reply', () => {
    const out = run('Our team will contact you shortly.');
    expect(out.text.trim().length).toBeGreaterThan(8);
    expect(out.text).not.toMatch(/team will/iu);
  });
});
