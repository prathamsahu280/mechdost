import { describe, expect, it } from 'vitest';
import { finalizeOutgoing, type OutgoingContext } from '../src/assistant/outgoing';

/**
 * The safety net (review of 7dc949726): the output rules kept breaking good text ("Exide Industries Ltd. makes ..." cut after
 * "Ltd.", prices dropped with a promise clause). Normal replies, in English, Hindi and Hinglish, with abbreviations, prices,
 * lists, links, phone numbers and no final full stop, must pass through `finalizeOutgoing` unchanged; and whatever a rule
 * removes, the prices, phone numbers and links that were not part of it stay. A rule that cannot meet this is simplified or removed.
 */
const PINS = ['492001', '492004', '492006', '492007', '492099'];
const base: OutgoingContext = {
  style: 'en',
  oneDayPins: PINS,
  customerText: 'battery for my swift',
  registered: false,
  pin: '492001',
  hasProducts: true,
  unmatched: null,
};

const HANDWRITTEN: string[] = [
  // Words the talk-about-the-assistant check must not touch (live 2026-12-16).
  'Bosch tool kit for 2-wheelers is ₹1,200 and fits most bikes.',
  'The braking system pad set fits the Swift; fitting takes about an hour.',
  'The system you describe sounds like the exhaust system, which needs a gasket.',
  'Tum tool kit ke saath wheel spanner bhi le sakte ho, ₹450 mein.',
  'ब्रेक सिस्टम के लिए यह पैड सेट Swift पर फिट होता है।',
  'Our delivery partner will bring it to your door; show the 4-digit code when it arrives.',
  // Abbreviations and full stops inside a sentence.
  'Exide Industries Ltd. makes this battery, and it comes with a warranty from the maker.',
  'The price is approx. 4321 rupees for the pair, MRP ₹4,999.',
  'Prices are inclusive of GST, etc. Delivery charges are shown at checkout.',
  'Mr. Sharma asked about the Bosch brake pads, vs. the cheaper Valeo set.',
  'It fits the Maruti Swift (2012 onwards) i.e. the petrol and the diesel.',
  'See sec. 4 of the manual. Torque is about 25 Nm.',
  'The MRF tyre 90/90-17 is for 2-wheelers, e.g. Splendor and Shine.',
  // Prices in every shape.
  'The Exide Mileage ML38B20L 35Ah (12V) is ₹4,321, MRP ₹4,999, and it saves you ₹678.',
  'The pair costs ₹1,23,456 in total, which includes GST.',
  'Brake pad set: ₹650. Disc rotor: ₹2,100. Both together ₹2,750.',
  'Price ₹385 for 1 L, ₹1,420 for 3.5 L.',
  'It is ₹4,321 and available to order. Which model is it for?',
  // Lists and bullets.
  'Options:\n• Exide Mileage 35Ah ₹4,321\n• Amaron Go 35Ah ₹4,100\n• Tata Green 35Ah ₹3,980',
  'I found three batteries:\n1. Exide ₹4,321\n2. Amaron ₹4,100\n3. Tata Green ₹3,980',
  '*Exide Mileage ML38B20L*\n12V 35Ah · 1 L pack\n₹4,321\n🚚 Delivery in about 2 days',
  // Phone numbers.
  'For help, call MechDost on 7978776551.',
  'You can reach MechDost support on 7978776551, from 9 am to 8 pm.',
  'Call us on 7978776551 or type "agent" to talk to a person.',
  // No final full stop, a question, an exclamation.
  'The closest one is the SKF 6204, which is a slightly smaller bearing',
  'Which vehicle and model is it for',
  'Great choice!',
  'Is it for a petrol or diesel car?',
  // Delivery wording that is allowed with a PIN in the list and a shop product.
  'It is available to order with 1 day delivery.',
  'Delivery in 1 day for parts we have listed; other parts take 2-4 days.',
  'We deliver to 492001 in 1 day for parts we have listed.',
  // Offers the customer acts on (not promises).
  'You can call back on 7978776551 if the battery does not start.',
  'A mechanic can fit it at a workshop near you.',
  'Someone can fit it at a MechDost workshop; open Find workshops to book.',
  'Our team is available from 9 to 6 on the support number.',
  'Type "agent" and a person will reply here.'.replace('and a person will reply here', 'to talk to a person'),
  // Safety text.
  'Do not drive with failing brakes. Park safely and call roadside help.',
  'If you smell petrol, stop the engine and keep away from flames.',
  // Other facts.
  'A 12V 35Ah battery fits most small cars; check the terminal side before ordering.',
  '10W-30 is the oil grade; the 4T means a four-stroke engine.',
  '175/65 R14 means 175 mm wide, 65 % sidewall and a 14-inch rim.',
  'Refund in 1 day after we receive the report.'.replace('after we receive the report', 'once approved'),
  'The warranty is 24 months from the date of purchase.',
  'Orders placed before 4 pm are packed the same day.'.replace(
    'are packed the same day',
    'are packed the next working day',
  ),
  // Hinglish.
  'Exide Mileage 35Ah ka rate ₹4,321 hai, aur ye order ke liye available hai.',
  'Aapki gaadi ka model batayein to main fitment check karne mein madad kar sakta hoon.',
  'Support ke liye 7978776551 par call karein ya "agent" likhein.',
  'Brake pad ₹650 ka hai; disc rotor ₹2,100 ka.',
  'Delivery 1 din mein hogi, chune hue Raipur PIN code mein.'.replace(', chune hue Raipur PIN code mein', ''),
  'Ye bearing aam taur par wheel mein lagta hai, par fitment pakka nahi hai',
  'Kaunsi gaadi aur model ke liye chahiye?',
  // Hindi.
  'एक्साइड माइलेज 35Ah ₹4,321 का है और ऑर्डर के लिए उपलब्ध है।',
  'अपनी गाड़ी का मॉडल बताइए, मैं सही बैटरी देख लेता हूँ।',
  'सहायता के लिए 7978776551 पर कॉल करें या "एजेंट" लिखें।',
  'ब्रेक पैड ₹650 का है, और डिस्क रोटर ₹2,100 का।',
  'यह बेयरिंग आमतौर पर पहिये में लगता है, पर फिट पक्का नहीं है',
  'किस गाड़ी और मॉडल के लिए चाहिए?',
];

/** Generated variety: products x prices x sentence shapes in three languages. */
const PRODUCTS = [
  'Exide Mileage ML38B20L 35Ah',
  'Castrol Activ 4T 10W-30',
  'Bosch brake pad set',
  'MRF ZVTV 90/90-17',
  'SKF 6204 bearing',
  'HP Racer 4T Synth',
];
const PRICES = ['₹385', '₹4,321', '₹1,23,456', '₹650'];
const GENERATED: string[] = PRODUCTS.flatMap((p) =>
  PRICES.flatMap((price) => [
    `${p} is ${price} and available to order. Which vehicle is it for?`,
    `${p} ka rate ${price} hai, order ke liye available hai. Aapki gaadi kaunsi hai?`,
    `${p} ${price} का है और ऑर्डर के लिए उपलब्ध है। आपकी गाड़ी कौन-सी है?`,
    `${p} costs ${price}; you can order it on the website.`,
    `${p} ki keemat ${price} hai, aap website par order kar sakte hain.`,
  ]),
);
const CORPUS = [...HANDWRITTEN, ...GENERATED];

const urls = (t: string) => t.match(/https?:\/\/\S+/gu) ?? [];
const numbers = (t: string) =>
  (t.match(/\d[\d,]*/gu) ?? []).map((n) => n.replaceAll(',', '')).filter((n) => n.length >= 3);

describe('normal replies pass through the last outgoing check unchanged', () => {
  it('the corpus has at least 150 replies in English, Hindi and Hinglish', () => {
    expect(CORPUS.length).toBeGreaterThanOrEqual(150);
    expect(CORPUS.some((t) => /[ऀ-ॿ]/u.test(t))).toBe(true);
    expect(new Set(CORPUS).size).toBe(CORPUS.length);
  });
  it.each(CORPUS)('%s', (text) => {
    const out = finalizeOutgoing(text, { ...base, style: /[ऀ-ॿ]/u.test(text) ? 'hi' : 'en' });
    expect(out.text).toBe(text);
    expect(out.fixes).toEqual([]);
  });
});

describe('whatever a rule removes, the prices, phone numbers and links outside it stay', () => {
  const PROMISES = [
    'Our team will call you.',
    'We will check and let you know.',
    'हमारी टीम आपसे संपर्क करेगी।',
    'Hum pata karke batayenge.',
  ];
  it.each(CORPUS.filter((t) => /\d{3}/u.test(t)))('a promise next to it changes none of: %s', (text) => {
    for (const promise of PROMISES) {
      for (const joined of [
        `${text} ${promise}`,
        `${promise} ${text}`,
        text.replace(/([.।?!])$/u, `, and ${promise.toLowerCase().replace(/[.।]$/u, '')}$1`),
      ]) {
        const out = finalizeOutgoing(joined, { ...base, style: /[ऀ-ॿ]/u.test(joined) ? 'hi' : 'en' }).text;
        for (const n of numbers(text)) expect(numbers(out), `${n} in "${out}"`).toContain(n);
        for (const u of urls(text)) expect(out).toContain(u);
      }
    }
  });
  it('a rupee price written the old way keeps its amount', () => {
    for (const [from, digits] of [
      ['It is Rs 4321.', '4321'],
      ['Price: Rs. 12500.50 only', '12500'],
      ['MRP ₹4999, now ₹4321', '4999'],
      ['INR 100000 total', '100000'],
    ] as const) {
      const out = finalizeOutgoing(from, base).text;
      expect(out.replaceAll(',', '')).toContain(digits);
    }
  });
  it('a 1-day claim with no PIN known only adds words; every number stays', () => {
    const text = 'The Exide Mileage is ₹4,321 and available to order with 1 day delivery. Call 7978776551.';
    const out = finalizeOutgoing(text, { ...base, pin: null }).text;
    for (const n of numbers(text)) expect(numbers(out)).toContain(n);
  });
});
