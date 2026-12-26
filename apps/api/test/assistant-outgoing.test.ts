import { describe, expect, it } from 'vitest';
import { stripWrittenUrls } from '../src/assistant/answer';
import { customerPinOf } from '../src/assistant/customer-pin';
import { finalizeOutgoing, pinsIn, type OutgoingContext } from '../src/assistant/outgoing';
import { guessPartKind } from '../src/assistant/part-kind';

const PINS = ['492001', '492004', '492006', '492007', '492099'];
const ctx = (over: Partial<OutgoingContext> = {}): OutgoingContext => ({
  style: 'en',
  oneDayPins: PINS,
  customerText: 'do you have bearing 6999?',
  registered: false,
  pin: null,
  hasProducts: false,
  unmatched: { guess: null, nearShown: false, savedVehicle: null },
  ...over,
});
const none = (text: string) => {
  for (const p of PINS) expect(pinsIn(text)).not.toContain(p);
};

describe('"tomorrow" in Hinglish and Hindi is a 1-day claim like the English one (live 2026-12-16)', () => {
  it.each([
    ['hinglish', 'Aapko kal mil jayega.'],
    ['hinglish', 'Aapka order kal pahunch jayega.'],
    ['hi', 'आपको कल मिल जाएगा।'],
  ] as const)('%s: %s is said for the in Raipur when no PIN is known', (style, text) => {
    const out = finalizeOutgoing(
      text,
      ctx({ style, unmatched: null, hasProducts: true, customerText: 'battery' }),
    );
    expect(out.fixes).toContain('one_day');
    expect(out.text).toMatch(/Raipur mein|रायपुर में/u);
  });
});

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
    const out = finalizeOutgoing(text, ctx({ customerText: 'mera pin 492001 hai', pin: '492001' }));
    expect(out.text).toBe(text);
    expect(out.fixes).toEqual([]);
  });
  it("the customer's own PIN in Devanagari digits is also theirs", () => {
    const text = '492001 mein 1 din mein delivery hoti hai.';
    expect(
      finalizeOutgoing(text, ctx({ style: 'hinglish', customerText: 'मेरा पिन ४९२००१', pin: '492001' })).fixes,
    ).toEqual([]);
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
      'The Exide battery is ₹4,321, available to order with 1 day delivery in Raipur. Which model?',
    ],
    ['Delivery in 1 day.', 'Delivery in 1 day in Raipur.'],
    ['It reaches you in about 1 day.', 'It reaches you in about 1 day in Raipur.'],
    ['Order now for one-day delivery.', 'Order now for one-day delivery in Raipur.'],
  ])('en, no PIN known: "%s"', (text, expected) => {
    const out = guest(text);
    expect(out.text).toBe(expected);
    expect(out.fixes).toContain('one_day');
  });
  it('hinglish and Hindi say it in words too', () => {
    expect(
      guest('Ye order ke liye available hai, delivery 1 din mein hogi.', { style: 'hinglish' }).text,
    ).toBe('Ye order ke liye available hai, delivery 1 din mein hogi (Raipur mein).');
    expect(guest('डिलीवरी 1 दिन में होगी।', { style: 'hi' }).text).toContain('(रायपुर में)');
  });
  it('leaves it alone once the customer gave a PIN, or the account has a saved one', () => {
    const text = 'Available to order with 1 day delivery.';
    expect(guest(text, { pin: '492001' }).text).toBe(text);
  });
  it('is idempotent and never touches other day counts or the PIN words themselves', () => {
    const words = 'Delivery in 1 day in Raipur.';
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

  it('no PIN known: the claim is said for the selected PIN codes', () => {
    expect(run(claim, { pin: null }).text).toContain('in Raipur');
  });
  it('a PIN in the list and a shop product: the model words stand', () => {
    expect(run(claim, { pin: '492001' }).text).toBe(claim);
    expect(run(claim, { pin: '492004' }).text).toBe(claim);
  });
  it('a PIN outside the list: the claim is replaced by that PIN real answer', () => {
    const r = run(`Great. ${claim} Which model?`, { pin: '492010', pinReplacement: outside });
    expect(r.text).toBe(`Great. ${outside} Which model?`);
    expect(r.fixes).toContain('one_day');
    expect(run(claim, { pin: '492010', pinReplacement: outside }).text).toBe(outside);
  });
  it('a PIN in the list but a product we order in: replaced too', () => {
    const r = run(claim, {
      pin: '492001',
      onOrder: { min: 2, max: 4 },
      pinReplacement: 'Yes, 1 day for listed parts; other parts 2-4 days.',
    });
    expect(r.text).toBe('Yes, 1 day for listed parts; other parts 2-4 days.');
  });
  it('without a replacement the claim is qualified, never left bare', () => {
    expect(run(claim, { pin: '492010' }).text).toContain('in Raipur');
  });
  it.each([
    ['en', 'Delivery is next day.', 'next day'],
    ['en', 'We offer same-day delivery.', 'same-day'],
    ['en', 'It reaches you in 24 hours.', '24 hours'],
    ['en', 'Delivery tomorrow.', 'tomorrow'],
    ['hinglish', 'Delivery ek din mein hogi.', 'ek din'],
    ['hinglish', 'Delivery kal tak ho jayegi.', 'kal tak'],
    ['hinglish', 'Delivery agle din milegi.', 'agle din'],
    ['hinglish', 'Delivery 24 ghante ke andar hogi.', '24 ghante'],
    ['hi', 'डिलीवरी 24 घंटे में होगी।', '24 घंटे'],
    ['hi', 'डिलीवरी 24 घंटे के अंदर होगी।', '24 घंटे के अंदर'],
    ['hi', 'डिलीवरी एक दिन में होगी।', 'एक दिन'],
    ['hi', 'डिलीवरी १ दिन में होगी।', '१ दिन'],
    ['hi', 'डिलीवरी अगले दिन होगी।', 'अगले दिन'],
  ] as const)('%s: "%s" is a 1-day claim and is said for the selected PIN codes', (style, text, _phrase) => {
    const r = run(text, { style });
    expect(r.fixes).toContain('one_day');
    expect(r.text).toMatch(/in Raipur|Raipur mein|रायपुर में/u);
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

describe('no promise of a follow-up that nobody keeps (lead 2026-12-16, conversation 12)', () => {
  const run = (text: string, over: Partial<OutgoingContext> = {}) =>
    finalizeOutgoing(
      text,
      ctx({ hasProducts: true, unmatched: null, customerText: 'part for my swift', ...over }),
    );
  it.each([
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
  it.each([
    'Review ho jaane par team aapko bata degi.',
    'जाँच पूरी होने पर हमारी टीम बताएगी।',
    'Once it is checked our team will contact you.',
  ])('the opening of a cut promise goes with it: "%s"', (text) => {
    expect(run(`Useful sentence one. ${text}`).text).toBe('Useful sentence one.');
  });
  it('only the promise clause of a sentence goes; the useful clause stays', () => {
    const out = run(
      'Useful one. Please browse the site for Swift parts, and our team can help you match it. Useful two.',
    ).text;
    expect(out).toBe('Useful one. Please browse the site for Swift parts. Useful two.');
  });
  it('the unmatched flow keeps its honest words and link', () => {
    const t =
      'I could not find that exact one yet. Please browse the site for Maruti Swift parts, and our team can help you match it.\n\nMore options on the website: https://mechdost.com/shop';
    const out = finalizeOutgoing(
      t,
      ctx({ unmatched: { guess: null, nearShown: false, savedVehicle: null } }),
    );
    expect(out.text).toBe(
      'I could not find that exact one yet. Please browse the site for Maruti Swift parts.\n\nMore options on the website: https://mechdost.com/shop',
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

describe('the PIN is worked out once, newest message first (review of 7dc949726)', () => {
  it('the newest PIN wins, in either order', () => {
    expect(customerPinOf(['my pin 492001', 'actually my pin is 492010'])).toBe('492010');
    expect(customerPinOf(['pin 492010', 'pin 492001'])).toBe('492001');
    expect(customerPinOf(['492001', 'exide battery', 'ok'])).toBe('492001');
  });
  it('a part number is not a PIN, a message that is only a PIN is', () => {
    expect(customerPinOf(['bearing part number 620300'])).toBeNull();
    expect(customerPinOf(['bearing 620300'])).toBeNull();
    expect(customerPinOf(['620300'])).toBe('620300');
    expect(customerPinOf(['पिन कोड ४९२००१'])).toBe('492001');
    expect(customerPinOf(['mera pincode hai 492001'])).toBe('492001');
    expect(customerPinOf([])).toBeNull();
  });
  it('the words after "pin" cost no time (bounded pattern)', () => {
    const t0 = performance.now();
    customerPinOf([`pin${' '.repeat(40_000)}x`, `pin ${'a'.repeat(40_000)}`, `pincode${': '.repeat(5000)}`]);
    expect(performance.now() - t0).toBeLessThan(50);
  });
});

describe('a product we order in: its real days, not "1 day in selected PIN codes" (review of 7dc949726)', () => {
  const run = (text: string, over: Partial<OutgoingContext> = {}) =>
    finalizeOutgoing(text, ctx({ hasProducts: true, unmatched: null, onOrder: { min: 2, max: 4 }, ...over }));
  it.each([
    ['en', 'It is available to order with 1 day delivery.', 'Delivery usually in 2-4 days.'],
    ['hinglish', 'Delivery 1 din mein hogi.', 'Delivery aam taur par 2-4 din mein.'],
    ['hi', 'डिलीवरी 1 दिन में होगी।', 'डिलीवरी आमतौर पर 2-4 दिन में।'],
  ] as const)('%s, no PIN known', (style, claim, expected) => {
    const r = run(`Price ₹650. ${claim}`, { style });
    expect(r.text).toBe(`Price ₹650. ${expected}`);
    expect(r.text).not.toMatch(/selected Raipur|chune hue|चुने हुए/u);
  });
  it('"in Raipur" does not save a 1-day claim on a product we order in (review 2026-12-20)', () => {
    const r = run('Price ₹650. We deliver tomorrow in Raipur.', { style: 'en' });
    expect(r.text).toBe('Price ₹650. Delivery usually in 2-4 days.');
    expect(r.fixes).toContain('one_day');
  });
  it('a known PIN answer still wins when there is one', () => {
    expect(
      run('Delivery in 1 day.', {
        pin: '492001',
        pinReplacement: 'Yes, 1 day for listed parts; others 2-4 days.',
      }).text,
    ).toBe('Yes, 1 day for listed parts; others 2-4 days.');
  });
});

describe('only the promise clause goes, never a price, phone number, link or safety text (review of 7dc949726)', () => {
  const run = (text: string, over: Partial<OutgoingContext> = {}) =>
    finalizeOutgoing(text, ctx({ hasProducts: true, unmatched: null, ...over }));
  it.each([
    ['Brake pad costs ₹450 and our team will call you.', 'Brake pad costs ₹450.'],
    ['Brake pad costs ₹450, and our team will call you back.', 'Brake pad costs ₹450.'],
    ['Do not drive with failing brakes, our team can check them.', 'Do not drive with failing brakes.'],
    ['Our team will contact you shortly, and the price is ₹450.', 'The price is ₹450.'],
    ['The price is ₹450; we will check and let you know.', 'The price is ₹450.'],
    ['Call 7978776551 or our team will call you back.', 'Call 7978776551.'],
    ['The part is ₹450. Someone will contact you.', 'The part is ₹450.'],
    ['Brake pad ₹450 hai aur hamari team aapko call karegi.', 'Brake pad ₹450 hai.'],
    ['ब्रेक पैड ₹450 का है और टीम आपको बताएगी।', 'ब्रेक पैड ₹450 का है।'],
    ['टीम आपको बताएगा।', ''],
  ])('"%s"', (text, expected) => {
    const out = run(text).text;
    if (expected === '') expect(out.trim().length).toBeGreaterThan(8);
    else expect(out).toContain(expected.replace(/\.$/u, ''));
    expect(out).not.toMatch(/team will|will call|will contact|let you know|call karegi|बताएगी|बताएगा/iu);
  });
  it('keeps every price, phone number and link that was not part of the promise', () => {
    const t =
      'Brake pad costs ₹450 and our team will call you. Call 7978776551 for more.\n\nMore: https://mechdost.com/shop';
    const out = run(t).text;
    for (const keep of ['₹450', '7978776551', 'https://mechdost.com/shop']) expect(out).toContain(keep);
    expect(out).not.toMatch(/team will call/u);
  });
  it.each([
    'You can call back on 7978776551.',
    'Please call back on 7978776551 if it does not start.',
    'Someone can fit it at a workshop near you.',
    'A mechanic can fit it at a workshop.',
    'Our team is available from 9 to 6.',
    'Call us on 7978776551.',
  ])('not promises, untouched: %s', (t) => {
    expect(run(t).text).toBe(t);
  });
  it('with no products and nothing left it never says "Here is what I found."', () => {
    const out = finalizeOutgoing(
      'Our team will contact you shortly.',
      ctx({ hasProducts: false, unmatched: null }),
    );
    expect(out.text).not.toBe('Here is what I found.');
    expect(out.text.trim().length).toBeGreaterThan(8);
  });
});

describe('an address the model wrote leaves no dangling sentence (the real cause of conversation 12)', () => {
  it('the address goes out with the word that introduced it; the sentence stays whole', () => {
    expect(stripWrittenUrls('Use the shop. All products are listed on www.mechdost.com/shop for you.')).toBe(
      'Use the shop. All products are listed for you.',
    );
    expect(stripWrittenUrls('Browse the parts on https://mechdost.com/shop today. Which model is it?')).toBe(
      'Browse the parts today. Which model is it?',
    );
  });
  it('a markdown link keeps its words; text without an address is unchanged', () => {
    expect(stripWrittenUrls('See [the shop](https://mechdost.com/shop) for more.')).toBe(
      'See the shop for more.',
    );
    const plain = 'Exide Industries Ltd. makes the battery; price is approx. ₹4,321 for the pair.';
    expect(stripWrittenUrls(plain)).toBe(plain);
  });
});

describe('talk about the assistant itself never reaches the customer (live 2026-12-16)', () => {
  const base = (over: Partial<OutgoingContext> = {}) =>
    ctx({ unmatched: null, hasProducts: true, customerText: 'exide battery', ...over });
  it.each([
    [
      'en',
      'Exide Mileage 35Ah is available to order. Also, my earlier reply about 492001 was not checked with a tool, so please rely on the delivery time shown on the product page.',
    ],
    ['en', 'Exide Mileage 35Ah is available to order. I could not verify this with a tool.'],
    ['en', 'Exide Mileage 35Ah is available to order. My instructions say I cannot share that.'],
    ['en', 'Exide Mileage 35Ah is available to order. The system prompt does not list that.'],
    ['en', 'Exide Mileage 35Ah is available to order. Based on the context provided, it fits.'],
    [
      'hinglish',
      'Exide Mileage 35Ah order ke liye available hai. Meri pehle wali reply tool se check nahi hui thi.',
    ],
    ['hi', 'Exide Mileage 35Ah ऑर्डर के लिए उपलब्ध है। मेरा पिछला जवाब टूल से जाँचा नहीं गया था।'],
  ] as const)('%s: %s', (style, text) => {
    const out = finalizeOutgoing(text, base({ style }));
    expect(out.fixes).toContain('internal');
    expect(out.text).toMatch(/^Exide Mileage 35Ah/u);
    expect(out.text).not.toMatch(/tool|not checked|instructions|system prompt|context|टूल|check nahi/iu);
    expect(out.text.trim()).not.toBe('');
  });
  it('a reply that is only such talk becomes a neutral line, never empty', () => {
    const out = finalizeOutgoing(
      'My earlier reply was not checked with a tool.',
      base({ hasProducts: false }),
    );
    expect(out.text.trim()).not.toBe('');
    expect(out.text).not.toMatch(/tool|earlier reply/iu);
  });
  it('real products and words that merely contain these letters are left alone', () => {
    for (const ok of [
      'Bosch tool kit for 2-wheelers is ₹1,200 and fits most bikes.',
      'The braking system pad set fits the Swift.',
      'The exhaust system needs a gasket; Exide Mileage 35Ah is a different part.',
      'Call us on 7978776551 for more details.',
      'Check the tyre pressure with a tool, then add air if it is below 32 psi.',
      'Use a torque tool to tighten the wheel nuts to the value in your manual.',
      'Based on your vehicle, the Exide Mileage 35Ah fits.',
      'According to the manual, use 10W-30 oil.',
    ])
      expect(finalizeOutgoing(ok, base()).text).toBe(ok);
  });
});

describe('the assistant never hides what it is (review 2026-12-16, B1)', () => {
  it.each([
    [
      'en',
      "I'm the MechDost virtual assistant, an AI and not a human. To reach a person, call MechDost on 7978776551.",
    ],
    ['en', 'I am an AI assistant, not a person.'],
    ['en', 'Yes, I am a bot. A person can be reached on 7978776551.'],
    ['en', 'I am a language model, an automated assistant for MechDost.'],
    ['hinglish', 'Main MechDost ka virtual assistant hoon, ek AI, insaan nahi.'],
    ['hinglish', 'Haan, main ek bot hoon. Insaan se baat karne ke liye 7978776551 par call karein.'],
    ['hi', 'मैं MechDost का वर्चुअल असिस्टेंट हूँ, एक एआई, इंसान नहीं।'],
    ['hi', 'मैं एक बॉट हूँ, इंसान नहीं। किसी व्यक्ति से बात करने के लिए 7978776551 पर कॉल करें।'],
  ] as const)('%s: "%s" is never filtered', (style, text) => {
    for (const registered of [false, true])
      for (const unmatched of [null, { guess: null, nearShown: false, savedVehicle: null }]) {
        const out = finalizeOutgoing(
          text,
          ctx({ style, registered, unmatched, hasProducts: false, customerText: 'are you a bot' }),
        );
        expect(out.text).toBe(text);
        expect(out.fixes).not.toContain('internal');
      }
  });
});

describe('only the internal clause is cut; caveats, safety words and prices stay (review 2026-12-16, B2)', () => {
  const base = (over: Partial<OutgoingContext> = {}) =>
    ctx({ unmatched: null, hasProducts: true, customerText: 'brake pad', ...over });
  const run = (text: string, over: Partial<OutgoingContext> = {}) => finalizeOutgoing(text, base(over)).text;
  it('"Based on the context given above, stop driving." keeps the safety instruction', () => {
    const out = run('Brake fluid issues are a safety risk. Based on the context given above, stop driving.');
    expect(out).toBe('Brake fluid issues are a safety risk. Stop driving.');
  });
  it('"I could not verify the fit with a tool, check your manual." keeps the caveat and the advice', () => {
    const out = run('I could not verify the fit with a tool, check your manual.');
    expect(out).toMatch(/could not verify the fit/u);
    expect(out).toMatch(/check your manual/u);
    expect(out).not.toMatch(/tool/u);
  });
  it('a caveat that rides on the internal clause keeps the mechanic warning', () => {
    const out = run(
      "I couldn't verify this with a tool, so please confirm the fit with your mechanic before fitting.",
    );
    expect(out).toMatch(/confirm the fit with your mechanic before fitting/u);
    expect(out).not.toMatch(/tool|couldn't verify/u);
    expect(out.charAt(0)).toBe(out.charAt(0).toUpperCase());
  });
  it('"The function result shows Exide 35Ah at Rs 4321" keeps the product and the price', () => {
    const out = run('The function result shows Exide 35Ah at Rs 4321');
    expect(out).toMatch(/Exide 35Ah at ₹4,321/u);
    expect(out).not.toMatch(/function|result/iu);
  });
  it('a sentence that is only internal talk but holds a fit or safety warning keeps the warning in plain words', () => {
    const out = run('As the tool result says, I cannot confirm the fit, so check with a mechanic.');
    expect(out).toMatch(/mechanic/u);
    expect(out).not.toMatch(/tool result/u);
  });
  it('"Based on the context given above the brake is unsafe." is a clean sentence', () => {
    expect(run('Based on the context given above the brake is unsafe.')).toBe('The brake is unsafe.');
  });
  it('a Hinglish clause that cites the system prompt keeps its price', () => {
    const out = run('Main system prompt ke hisaab se Rs 4321 hai, aur ye 35Ah ki battery hai.', {
      style: 'hinglish',
    });
    expect(out).toMatch(/₹4,321/u);
    expect(out).toMatch(/35Ah ki battery hai/u);
    expect(out).not.toMatch(/system prompt|hisaab/iu);
  });
  it('a clause with internal talk and a price keeps the price', () => {
    const out = run(
      'The tool result says the Exide Mileage 35Ah is ₹4,321, check the fit with your mechanic.',
    );
    expect(out).toMatch(/₹4,321/u);
    expect(out).toMatch(/mechanic/u);
    expect(out).not.toMatch(/tool result/u);
  });
  it('a price in a sentence with internal talk is never lost', () => {
    const out = run('Exide Mileage 35Ah costs ₹4,321, which I could not verify with a tool.');
    expect(out).toMatch(/₹4,321/u);
    expect(out).not.toMatch(/tool/u);
  });
});

describe('Hindi qualifier goes after the whole 24-hour phrase (review 2026-12-20)', () => {
  it('"24 घंटे के अंदर" stays together', () => {
    const r = finalizeOutgoing('डिलीवरी 24 घंटे के अंदर होगी।', ctx({ style: 'hi' }));
    expect(r.text).toContain('24 घंटे के अंदर (रायपुर में)');
    expect(r.text).not.toContain('24 घंटे (रायपुर में) के अंदर');
  });
});
