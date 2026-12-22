/**
 * What a customer reads when the model provider fails (review 2026-12-22). Code alone then decides between showing products
 * and giving the support number, so this is a table of real-sounding messages with the answer each must get, on WhatsApp and
 * on the website. The catalogue here is the worst case on purpose: any product word finds five products. The vehicle names
 * and the stored FAQ answers are the real seed files.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { seedFaqs } from '@mechdost/db/repo';
import type { VehicleIndexItem } from '@mechdost/shared/vehicle-index';
import type { AiMeter } from '../src/ai-usage/meter';
import { answerQuestion, type AnswerResult, type AnswerTurn } from '../src/assistant/answer';
import { AssistantUnavailableError, type AssistantModel } from '../src/assistant/provider';
import { createAssistantRuntime, type AssistantRuntime } from '../src/assistant/runtime';
import { looksLikeProductQuery } from '../src/assistant/presearch';
import { normaliseSpoken } from '../src/assistant/part-kind';
import { cardsAsked, isStranded, readShopping } from '../src/assistant/shopping';
import type { AssistantData, ProductHit } from '../src/assistant/tools';
import { MemoryRateLimiter } from '../src/rate-limit/limiter';
import { testDb } from './helpers';

const seed = (file: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../../packages/db/seed/${file}`, import.meta.url), 'utf8'));

const catalogue = seed('vehicle-catalogue.json') as {
  makes: { name: string; nameHi: string | null; aliases: string[] }[];
  models: {
    make: string;
    name: string;
    nameHi: string | null;
    aliases: string[];
    type: string;
    body: string;
  }[];
};
const VEHICLES = catalogue.models.map((m, i) => {
  const make = catalogue.makes.find((x) => x.name === m.make);
  return {
    ...m,
    id: `v${String(i)}`,
    slug: `v${String(i)}`,
    makeId: m.make,
    makeHi: make?.nameHi ?? null,
    makeAliases: make?.aliases ?? [],
    fuels: ['petrol'],
    yearFrom: 2000,
    yearTo: null,
    yearsApprox: false,
    discontinued: false,
    popular: false,
    sort: 1,
  };
}) as unknown as VehicleIndexItem[];

const p = (
  brand: string,
  brandSlug: string,
  category: string,
  name: string,
  spec: string | null,
  priceRupees = 1500,
): ProductHit => ({
  name,
  brand,
  brandSlug,
  category,
  priceRupees,
  mrpRupees: 1800,
  orderableNow: true,
  fitsVehicleTypes: ['2W', '4W'],
  spec,
  slug: `${brandSlug}-${name.toLowerCase().replace(/[^a-z0-9]+/gu, '-')}`,
});
const PRODUCTS: ProductHit[] = [
  p('Exide', 'exide', 'Batteries', 'Mileage ML38B20L', '12V 35Ah', 4200),
  p('Exide', 'exide', 'Batteries', 'Xplore XLTZ4A', '12V 3Ah'),
  p('Exide', 'exide', 'Batteries', 'Bike Rider BR5', '12V 5Ah'),
  p('Amaron', 'amaron', 'Batteries', 'Flo 45B20L', '12V 35Ah', 5100),
  p('Amaron', 'amaron', 'Batteries', 'Pro Bike Rider', '12V 4Ah'),
  p('MRF', 'mrf', 'Tyres', 'Zapper 90/90-12', 'Tubeless'),
  p('MRF', 'mrf', 'Tyres', 'Nylogrip 80/100-17', 'Tube type'),
  p('MRF', 'mrf', 'Tyres', 'Zapper Q 190/100-10', 'Tubeless'),
  p('CEAT', 'ceat', 'Tyres', 'Milaze 185/65 R15 88H', 'Tubeless'),
  p('Apollo', 'apollo', 'Tyres', 'Alnac 4G 165/80 R14', 'Tubeless'),
  p('HP', 'hp', 'Engine oils', 'Racer 4 20W-40', '900 ml'),
  p('HP', 'hp', 'Engine oils', 'Milcy Turbo 15W-40', '1 L'),
  p('Servo', 'servo', 'Engine oils', '4T 20W-40', '1 L'),
  p('Castrol', 'castrol', 'Engine oils', 'Activ 4T 20W-40', '1 L'),
  p('Bosch', 'bosch', 'Filters', 'Oil Filter F002H234', null),
  p('Bosch', 'bosch', 'Filters', 'Air Filter F026400', null),
  p('Bosch', 'bosch', 'Brakes', 'Brake Pad 0986AB', null),
];
const BEARING = p('SKF', 'skf', 'Bearings', 'Deep groove ball bearing', '17 mm');

const KINDS: readonly [RegExp, RegExp][] = [
  [/filter|फ़?िल्टर/iu, /filter/iu],
  [/batter|बैटरी/iu, /batter/iu],
  [/tyre|tire|टायर/iu, /tyre/iu],
  [/pad|पैड/iu, /brake/iu],
  [/oil|lubricant|ऑयल|तेल|लुब्रिकेंट/iu, /oil/iu],
];
class FakeData implements AssistantData {
  searchProducts(q: { query: string }) {
    const kind = KINDS.find(([asked]) => asked.test(q.query))?.[1];
    const brand = /exide|एक्साइड/iu.test(q.query) ? 'exide' : /mrf|एमआरएफ/iu.test(q.query) ? 'mrf' : null;
    if (!kind && !brand) return Promise.resolve([]);
    return Promise.resolve(
      PRODUCTS.filter(
        (x) => (kind ? kind.test(x.category) : true) && (!brand || x.brandSlug === brand),
      ).slice(0, 5),
    );
  }
  matchPartNumbers(q: { numbers: string[] }) {
    return Promise.resolve(q.numbers.includes('6203') ? [BEARING] : []);
  }
  vehicleIndex() {
    return Promise.resolve(VEHICLES);
  }
  deliveryFacts() {
    return Promise.resolve({
      promise: 'local' as const,
      reason: null,
      courier: null,
      onOrder: { daysMin: 2, daysMax: 4 },
    });
  }
  findWorkshops() {
    return Promise.resolve([]);
  }
  myOrders() {
    return Promise.resolve([]);
  }
  myServiceRequests() {
    return Promise.resolve([]);
  }
  policy() {
    return Promise.resolve(null);
  }
}

const down: AssistantModel = {
  model: 'claude-haiku-5-5',
  create: () => Promise.reject(new AssistantUnavailableError('provider_error', 529)),
};
const meter: AiMeter = () => 1_000;
let runtime: AssistantRuntime;
beforeAll(async () => {
  const db = await testDb();
  await seedFaqs(db, seed('assistant-faqs.json') as Parameters<typeof seedFaqs>[1], {
    update: false,
    dryRun: false,
  });
  runtime = createAssistantRuntime(db, { meter, concurrency: 8 });
}, 240_000);

const ask = (channel: 'web' | 'whatsapp', ...texts: string[]) => askWith(runtime, channel, texts);
const askWith = (
  runtime: AssistantRuntime,
  channel: 'web' | 'whatsapp',
  texts: readonly string[],
): Promise<AnswerResult> =>
  answerQuestion(
    { model: down, runtime, data: new FakeData(), limiter: new MemoryRateLimiter() },
    {
      channel,
      turns: texts.flatMap((text, i): AnswerTurn[] => [
        ...(i > 0 ? [{ role: 'assistant' as const, text: 'Ok.' }] : []),
        { role: 'user', text },
      ]),
      locale: 'en',
      pincode: null,
      userId: null,
      dailyKey: null,
      partnerRoles: [],
      navRoles: [],
      requestId: 'test',
    },
  );

/**
 * products: "here is what I found"; fit: suggestions for a named vehicle; miss: "couldn't find that exact one"; contact: the
 * support number, as before; roadside: the roadside answer with the number; stored: an FAQ that answers before the model.
 */
type Outcome = 'products' | 'fit' | 'miss' | 'contact' | 'roadside' | 'stored';
const outcomeOf = (r: AnswerResult): Outcome | 'other' => {
  if (r.kind === 'faq') return r.reply.includes(PHONE) ? 'roadside' : 'stored';
  if (r.unavailable) return 'contact';
  if (r.unmatched) return 'miss';
  if (r.cards.length > 0)
    return /closest options for your type|sabse kareeb ye options|सबसे क़?क़रीब|सबसे करीब/u.test(r.reply)
      ? 'fit'
      : 'products';
  return 'other';
};

/** Release 2 (2026-12-22): fewer false refusals, and a puncture is not a Tata Punch. */
const RELEASE_2: readonly (readonly [string, Outcome])[] = [
  ['tyre punch', 'roadside'],
  ['bike tyre punch', 'roadside'],
  ['टायर पंच', 'roadside'],
  ['gaadi ka tyre puncture ho gaya', 'roadside'],
  ['टायर पंचर हो गया', 'roadside'],
  ['punch tyre price', 'roadside'],
  ['tata punch tyre price', 'fit'],
  ['tyre for punch', 'fit'],
  ['punch battery price', 'fit'],
  ['punch ki battery chahiye', 'fit'],
  ['my punch battery', 'contact'],
  ['punch ke liye tyre chahiye', 'fit'],
  ['टाटा पंच के लिए टायर चाहिए', 'fit'],
  ['meri tata punch ki battery ki warranty hai kya', 'contact'],
  ['sabse sasti battery', 'products'],
  ['सबसे अच्छी बैटरी कौन सी है', 'products'],
  ['exide battery ka rate btao', 'products'],
  ['mrf tyer price', 'products'],
  ['mrf ke tyers dikhao', 'products'],
  ['tayar chahiye', 'products'],
  ['एक्साइड बैट्री चाहिए', 'products'],
  ['बेटरी की कीमत बताओ', 'products'],
  ['activa mein kaunsi battery lagti hai', 'fit'],
  ['meri activa me konsi battery lagegi', 'fit'],
  ['which tyre fits my swift', 'fit'],
  ['एक्टिवा में कौन सी बैटरी लगेगी', 'fit'],
  ['activa mein kaun sa oil dalta hai', 'fit'],
  ['battery lagegi kya', 'contact'],
  ['kaunsi battery lagegi', 'contact'],
  ['ye battery activa mein lagegi', 'contact'],
  ['battery par offer hai kya', 'products'],
  ['exide battery discount', 'products'],
  ['discount on battery', 'products'],
  ['battery par koi offer hai', 'products'],
  ['बैटरी पर कोई ऑफर है', 'products'],
  ['mrf tyre ka mrp', 'products'],
  ['show all batteries', 'products'],
  ['saari battery dikhao', 'products'],
  ['aage ka tyre chahiye', 'products'],
  ['dono tyre ka rate, aage piche', 'products'],
  ['brake pad set price', 'products'],
  ['good quality battery chahiye', 'products'],
  ['17 inch tyre price', 'products'],
  ['12 inch mrf tyre', 'products'],
  ['19 inch tyre price', 'miss'],
  ['air filter price', 'products'],
  ['raipur mein battery chahiye', 'products'],
  ['exide battery under 2000', 'products'],
  ['2000 tak ki battery', 'products'],
  ['battery 2,000 ke andar', 'products'],
  ['2000 से कम की बैटरी', 'products'],
  ['mera budget 2000 hai battery chahiye', 'products'],
  ['exide battery under 1000', 'miss'],
  ['battery 1000 to 2000', 'miss'],
  ['battery delivery 492001 tak', 'contact'],
  ['bearing 6203 tak chahiye', 'contact'],
  ['mrf zapper price', 'products'],
  ['exide mileage battery', 'products'],
  ['mrf wanderer price', 'contact'],
  ['battery urgent chahiye', 'contact'],
  ['battery aaj chahiye', 'contact'],
  ['home delivery battery', 'contact'],
  ['battery fitting ke saath price', 'contact'],
  ['battery mil jayegi kya', 'contact'],
  ['offer wali battery nahi aayi', 'contact'],
  ['sab battery kharab nikli', 'contact'],
  ['mera order tayar hai kya', 'contact'],
];

const PHONE = '7978776551';

const REVIEW: readonly (readonly [string, Outcome])[] = [
  ['my battery order has not arrived, I want a refund', 'contact'],
  ['मेरी बैटरी का ऑर्डर नहीं आया, मुझे रिफंड चाहिए', 'contact'],
  ['mera battery ka order nahi aaya, refund chahiye', 'contact'],
  ['I want to talk to a person about my Exide battery warranty', 'contact'],
  ['मुझे अपनी Exide बैटरी की वारंटी के बारे में किसी व्यक्ति से बात करनी है', 'contact'],
  ['mujhe apni exide battery ki warranty ke baare mein kisi insaan se baat karni hai', 'contact'],
  ['you sent the wrong tyre', 'contact'],
  ['आपने गलत टायर भेजा', 'contact'],
  ['aapne galat tyre bheja', 'contact'],
  ['my car battery died and I am stuck on the highway, please help', 'roadside'],
  ['मेरी गाड़ी की बैटरी डेड हो गई, हाईवे पर फँसा हूँ, मदद करो', 'roadside'],
  ['meri gaadi ki battery dead ho gayi highway pe fasa hoon madad karo', 'roadside'],
  ['engine oil filter 90915-YZZD3', 'miss'],
  ['इंजन ऑयल फिल्टर 90915-YZZD3 चाहिए', 'miss'],
  ['engine oil filter 90915-YZZD3 chahiye', 'miss'],
  ['mrf tyre 90/100-10', 'miss'],
  ['एमआरएफ टायर 90/100-10 चाहिए', 'miss'],
  ['mrf tyre 90/100-10 ka rate batao', 'miss'],
];

const NOT_SHOPPING: readonly (readonly [string, Outcome])[] = [
  ['the castrol oil you sent is leaking from the pack', 'contact'],
  ['where is my battery', 'contact'],
  ['meri battery kahan hai', 'contact'],
  ['battery 2 din se nahi aayi', 'contact'],
  ['my amaron battery stopped working in 3 months', 'contact'],
  ['can I return the tyre I bought yesterday', 'contact'],
  ['paise kat gaye par battery ka order confirm nahi hua', 'stored'],
  ['please cancel my tyre order', 'stored'],
  ['invoice chahiye exide battery ka', 'contact'],
  ['mrf tyre me bubble aa gaya', 'contact'],
  ['बैटरी का वारंटी कार्ड नहीं मिला', 'contact'],
  ['टायर बदलवाना है', 'contact'],
  ['engine oil change karwana hai', 'contact'],
  ['battery charge nahi ho rahi kya karu', 'contact'],
  ['is exide battery better than amaron', 'contact'],
  ['I have an exide battery', 'contact'],
  ['meri gaadi mein exide battery hai', 'contact'],
  ['purani battery exchange mein kitna milega', 'contact'],
  ['who will fit the battery at home', 'contact'],
  ['battery 😡', 'contact'],
  ['hello sir my bike engine is making noise, oil is new', 'contact'],
  ['call me about mrf tyre price', 'contact'],
  ['tyre delivered but wrong size, need exchange', 'contact'],
  ['exide battery warranty kitne saal ki hai', 'contact'],
  ['battery ka bill nahi mila bhai', 'contact'],
  ['मेरी एक्टिवा की बैटरी बार बार डिस्चार्ज हो रही है', 'contact'],
  ['tyre lene ke baad bhi gaadi hil rahi hai', 'contact'],
  ['exide battery 2000 wapas', 'contact'],
  ['scooty start nahi ho rahi battery kharab hai', 'roadside'],
  ['raste me gaadi band ho gayi battery khatam', 'stored'],
];

const SHOPPING: readonly (readonly [string, Outcome])[] = [
  ['exide battery', 'products'],
  ['hi, do you have exide batteries?', 'products'],
  ['hello bhai exide battery ka rate batao', 'products'],
  ['good morning sir, MRF tyre price please', 'products'],
  ['namaste ji, hp ka engine oil chahiye', 'products'],
  ['bhaiya kaise ho? amaron battery dikhao', 'products'],
  ['show me hp lubricants', 'products'],
  ['how much is an exide battery', 'products'],
  ['just tell me how i can get hp lubricants', 'products'],
  ['which is the best battery', 'products'],
  ['meri gaadi ke liye exide battery chahiye', 'products'],
  ['2 mrf tyres chahiye', 'products'],
  ['mrf tyre 90/90-12 hai kya', 'products'],
  ['hp engine oil 20w40 price', 'products'],
  ['exide battery 35 ah', 'products'],
  ['bearing 6203 ka rate', 'products'],
  ['brake pad milega kya', 'products'],
  ['नमस्ते, एक्साइड बैटरी की कीमत बताइए', 'products'],
  ['मुझे एचपी का इंजन ऑयल चाहिए', 'products'],
  ['भैया टायर दिखाओ', 'products'],
  ['exide battery for my activa', 'fit'],
  ['activa 6g ke liye battery chahiye', 'fit'],
  ['price of mrf tyre for swift 2018', 'fit'],
  ['एक्टिवा के लिए बैटरी चाहिए', 'fit'],
  ['ceat tyre 185/65 R14', 'miss'],
  ['exide battery 100ah price', 'miss'],
  ['castrol engine oil 5w30', 'miss'],
];

const TEXT = {
  one: /Here is what I found\. Open it below to see the price and order\.|Mujhe ye mila\. Daam dekhne|मुझे यह मिला। कीमत देखने/u,
  many: /Here is what I found\. Open a product below to see its price and order\.|Mujhe ye products mile\. Daam dekhne aur order karne ke liye neeche koi product kholein\.|मुझे ये प्रोडक्ट मिले। कीमत देखने और ऑर्डर करने के लिए नीचे कोई प्रोडक्ट खोलें।/u,
  miss: /couldn't find that exact one yet|exact wala abhi mujhe nahi mila|नहीं मिला/u,
  road: /Or call MechDost on|या MechDost को|Ya MechDost ko/u,
  help: /Need anything else\? Call MechDost on|Koi aur madad chahiye to MechDost ko|कोई और मदद चाहिए तो MechDost को/u,
};

describe.each(['web', 'whatsapp'] as const)('the provider is down, %s', (channel) => {
  it.each([...REVIEW, ...NOT_SHOPPING, ...SHOPPING, ...RELEASE_2])('"%s" → %s', async (text, expected) => {
    const r = await ask(channel, text);
    if (process.env.TABLE && channel === 'web')
      (await import('node:fs')).appendFileSync(
        process.env.TABLE,
        `| ${text} | ${outcomeOf(r)} | ${r.reply.replace(/\n+/gu, ' // ')} | ${String(r.cards.length)} |\n`,
      );
    expect(outcomeOf(r)).toBe(expected);
    if (expected === 'products' || expected === 'fit') {
      if (expected === 'products') expect(r.reply).toMatch(r.cards.length === 1 ? TEXT.one : TEXT.many);
      expect(r.reply).toMatch(TEXT.help);
      expect(r.reply).toContain(PHONE);
      expect(r.reply).not.toMatch(/we have|हमारे पास|hamare paas/u);
      // The contact button on the website; on WhatsApp no ticket and no pause.
      expect(r.handoff).toBe(channel === 'web');
    } else {
      expect(r.cards).toEqual([]);
      if (expected === 'miss') expect(r.reply).toMatch(TEXT.miss);
      else if (expected !== 'stored') expect(r.reply).toContain(PHONE);
      if (expected === 'roadside') {
        expect(r.faqLink?.href).toBe('/roadside');
        expect(r.reply).toMatch(TEXT.road);
        expect(r.reply).not.toMatch(TEXT.help);
      }
    }
  });
});

describe('"tayar", "tayer" also mean "ready": no tyres in a normal answer about that', () => {
  it.each([
    'gaadi kab tak tayer hogi',
    'mera order tayer hai kya',
    'meri gaadi tayer ho gayi kya',
    'mujhe gaadi kal tak tayar chahiye',
    'gaadi tayar chahiye shaam tak',
    'gaadi ka tayar hone me kitna time',
    'car ka tayar bill bhejo',
    'mera order tayar hai',
    'kitne din mein tayar chahiye',
    'mujhe jaldi tayar chahiye',
    'service wala kaam tayar chahiye',
  ])('"%s"', (text) => {
    expect(normaliseSpoken(text)).toBe(text);
    expect(looksLikeProductQuery(text)).toBe(false);
  });
  it.each([
    ['tayar chahiye', 'tyre chahiye'],
    ['mujhe do tayer lena hai', 'mujhe do tyre lena hai'],
    ['mrf tayar', 'mrf tyre'],
    ['gaadi ka tayer price', 'gaadi ka tyre price'],
    ['tayar ka size', 'tyre ka size'],
    ['tayers dikhao', 'tyres dikhao'],
  ])('"%s" is a tyre', (text, spoken) => {
    expect(normaliseSpoken(text)).toBe(spoken);
  });
});

it('a budget is an amount someone would pay: not a PIN, a phone number or a part number', () => {
  const budget = (text: string) => readShopping(text, VEHICLES).budget;
  for (const t of [
    'battery 492001 tak',
    'battery under 492001',
    'battery 9876543210 tak',
    'battery under 2,50,000',
    'bearing 6203 tak',
    'oil filter 1500 tak',
    'part number 6309 ke andar',
  ])
    expect(budget(t), t).toBeNull();
  expect(budget('battery 1,50,000 tak')).toBe(150_000);
  expect(budget('battery 5000 tak')).toBe(5_000);
  expect(budget('oil filter 500 rs tak')).toBe(500);
  expect(budget('oil filter under 500')).toBe(500);
});

it('a puncture kit is not a puncture; a Tata Punch is not one either', () => {
  for (const t of [
    'puncture kit price',
    'tubeless puncture repair kit',
    'tata punch ke liye tyre',
    'tyre for my punch',
  ])
    expect(isStranded(t), t).toBe(false);
  for (const t of ['punch ki battery', 'punch battery price', 'my punch battery', 'punch ka engine oil'])
    expect(isStranded(t), t).toBe(false);
  for (const t of [
    'tyre punch',
    'tyre puncher ho gaya',
    'पंक्चर बनवाना है',
    'bike punch ho gayi',
    'punch tyre battery',
  ])
    expect(isStranded(t), t).toBe(true);
});

it('the support number is the one in the admin settings', async () => {
  const settings = await runtime.settings();
  const r = await askWith(
    { ...runtime, settings: () => Promise.resolve({ ...settings, supportPhone: '0771 400 1234' }) },
    'web',
    ['exide battery'],
  );
  expect(r.reply).toContain('Call MechDost on 0771 400 1234.');
});

describe('the conversation counts, not only the last message', () => {
  it.each([
    [['my order has not arrived', 'exide battery'], 'contact'],
    [['I need help with my warranty', 'exide battery'], 'contact'],
    [['refund kab milega', 'hello', 'exide battery price'], 'contact'],
    [['not interested', 'exide battery'], 'contact'],
    [['hello', 'exide battery'], 'products'],
    [['meri bike activa hai', 'battery chahiye'], 'products'],
    [['exide battery ka rate', 'aur mrf tyre ka?'], 'products'],
    [['exide battery', 'price under 2000?'], 'products'],
    [['exide battery', 'price under 1000?'], 'miss'],
  ] as const)('%j → %s', async (texts, expected) => {
    expect(outcomeOf(await ask('web', ...texts))).toBe(expected);
  });
});

describe('the reader: one word it cannot explain, or no question, and it is not shopping', () => {
  it.each(
    `thanks for the battery|good battery thanks|battery accha hai|बैटरी अच्छी है|i want to sell battery|tyre wala kaun hai
battery ka kya|meri activa ki battery|my activa battery|give my battery|मुझे मेरी बैटरी चाहिए|show me my tyre|kya battery mil gayi
battery kab milegi|i want battery for free|battery lagwane ka price|oil available nahi hai kya|brake oil leak
exide chahiye thi amaron nahi|do you buy old batteries|exide battery distributor price|battery ka rate kya tha|mrf ka number
new battery same problem|भाई बैटरी का क्या हुआ|i want the battery i paid for|battery jaldi chahiye|engine|hello`
      .split(/[|\n]/u)
      .map((t) => [t]),
  )('"%s"', (text) => {
    expect(readShopping(text, VEHICLES).clear).toBe(false);
  });
  it.each(
    `battery hai kya|battery milegi ya nahi|कौन सी बैटरी अच्छी है|kaun sa oil acha hai bike ke liye|aapke pas exide hai
spark plug price|xuv700 tyre 235/60 R18|pulsar 150 engine oil|battery stock mein hai kya|oil price list bhejo|i want exide battery
battery for my car|meri car ke liye tyre|price please of mrf tyre, thank you|तेल मिलेगा क्या|exide battery hai?|bearing`
      .split(/[|\n]/u)
      .map((t) => [t]),
  )('"%s" is shopping', (text) => {
    expect(readShopping(text, VEHICLES)).toMatchObject({ clear: true, unexplained: [] });
  });
});

describe('only what was asked for is shown', () => {
  const card = (title: string, subtitle: string | null = null) => ({ title, subtitle });
  const shown = (
    text: string,
    titles: readonly { title: string; subtitle: string | null }[],
    exact = false,
  ) => cardsAsked(titles, readShopping(text, VEHICLES), exact).map((c) => c.title);

  it('the size as written, in any spacing, never inside a longer one', () => {
    expect(
      shown('mrf tyre 90/100-10', [
        card('MRF Zapper 90/100-10 53J'),
        card('MRF Zapper 90/100 - 10'),
        card('MRF Zapper 190/100-10'),
        card('MRF Zapper 90/100-17'),
        card('MRF Zapper 90/90-10'),
      ]),
    ).toEqual(['MRF Zapper 90/100-10 53J', 'MRF Zapper 90/100 - 10']);
    expect(
      shown('tyre 185/65r15', [card('CEAT Milaze 185/65 R15 88H'), card('CEAT Milaze 185/65 R14')]),
    ).toEqual(['CEAT Milaze 185/65 R15 88H']);
  });
  it('grade, capacity and pack size', () => {
    expect(shown('engine oil 5w30', [card('A 5W-30'), card('B 15W-30'), card('C 5W-40')])).toEqual([
      'A 5W-30',
    ]);
    expect(shown('battery 5 ah', [card('A', '12V 5Ah'), card('B', '12V 35Ah')])).toEqual(['A']);
    expect(shown('hp engine oil 1 litre', [card('HP A', '1 L'), card('HP B', '900 ml')])).toEqual(['HP A']);
  });
  it('the rim in inches, an air filter, the product line, the price', () => {
    const tyres = [
      card('MRF A 80/100-17'),
      card('MRF B 90/90-12'),
      card('CEAT C 185/65 R17'),
      card('D 17/90-10'),
    ];
    expect(shown('17 inch tyre', tyres)).toEqual(['MRF A 80/100-17', 'CEAT C 185/65 R17']);
    expect(shown('17" tyre price', tyres)).toEqual(['MRF A 80/100-17', 'CEAT C 185/65 R17']);
    expect(shown('air filter', [card('Bosch Oil Filter'), card('Bosch Air Filter')])).toEqual([
      'Bosch Air Filter',
    ]);
    const lines = [card('MRF Zapper 90/90-12'), card('MRF Nylogrip 80/100-17')];
    expect(
      cardsAsked(lines, readShopping('mrf zapper', VEHICLES, { titles: lines.map((c) => c.title) }), false),
    ).toEqual([lines[0]]);
    expect(readShopping('mrf zapper', VEHICLES).clear).toBe(false);
    const priced = [card('A', '₹1,999 · 12V'), card('B', '₹2,000'), card('C', '₹2,001'), card('D', null)];
    expect(shown('battery under 2000', priced)).toEqual(['A', 'B']);
    expect(shown('battery 2k ke andar', priced)).toEqual(['A', 'B']);
  });
  it('the brand; either of two', () => {
    const cards = [card('Exide Mileage'), card('Amaron Flo'), card('SF Sonic')];
    expect(shown('exide battery', cards)).toEqual(['Exide Mileage']);
    expect(shown('exide or amaron battery', cards)).toEqual(['Exide Mileage', 'Amaron Flo']);
    expect(shown('castrol engine oil', [card('HP Racer'), card('Castrol Activ')])).toEqual(['Castrol Activ']);
  });
  it('a number the catalogue matched itself need not be printed on the card', () => {
    expect(shown('bearing 6203', [card('SKF Deep groove ball bearing')], true)).toHaveLength(1);
    expect(shown('bearing 6203', [card('SKF Deep groove ball bearing')])).toHaveLength(0);
  });
});
