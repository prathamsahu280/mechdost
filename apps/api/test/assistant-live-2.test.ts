/**
 * Live findings 2026-12-16 (second round), through the real route `POST /v1/assistant/messages` with a catalogue that behaves
 * like production: nothing is listed for "Activa" (no fitment rows), the brand's batteries are found by brand + category, and
 * the model answers the way it did live ("I couldn't find that exact one yet ... contact support"). The first round passed
 * with a data fake that matched every query, so the miss path was never exercised.
 */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { oncePhone } from '../src/assistant/answer';
import { identityOnly } from '../src/assistant/identity';
import { createAssistantRuntime } from '../src/assistant/runtime';
import {
  AssistantUnavailableError,
  createAnthropicAssistant,
  type AssistantModel,
  type ModelReply,
} from '../src/assistant/provider';
import type { AssistantData, ProductHit } from '../src/assistant/tools';
import type { AiMeter } from '../src/ai-usage/meter';
import { buildApp, testDb } from './helpers';

type Step = { text: string } | 'fail';

class FakeModel implements AssistantModel {
  readonly model = 'claude-haiku-5-5';
  readonly calls: Parameters<AssistantModel['create']>[0][] = [];
  constructor(private readonly script: Step[]) {}
  create(p: Parameters<AssistantModel['create']>[0]): Promise<ModelReply> {
    this.calls.push(p);
    const step = this.script[Math.min(this.calls.length - 1, this.script.length - 1)] ?? { text: 'ok' };
    if (step === 'fail') return Promise.reject(new AssistantUnavailableError('provider_error', 500));
    const usage = {
      input_tokens: 600,
      output_tokens: 100,
      cache_read_input_tokens: 2500,
      cache_creation_input_tokens: 0,
    };
    return Promise.resolve({
      model: this.model,
      stopReason: 'end_turn',
      blocks: [{ type: 'text', text: step.text }],
      content: [{ type: 'text', text: step.text }],
      usage,
    });
  }
}

const exide = (slug: string, name: string, types: string[]): ProductHit => ({
  name,
  brand: 'Exide',
  brandSlug: 'exide',
  category: 'Batteries',
  priceRupees: 1900,
  mrpRupees: 2100,
  orderableNow: true,
  fitsVehicleTypes: types,
  spec: '12V',
  slug,
});
const CAR = exide('exide-mileage-car', 'Mileage ML38B20L 35Ah', ['4W']);
const BIKE1 = exide('exide-xplore-2w-a', 'Xplore XLTZ4A 3Ah', ['2W']);
const BIKE2 = exide('exide-xplore-2w-b', 'Bike Rider 5Ah', ['2W']);
// Real catalogue (import plan): tractor, genset and commercial batteries have NO vehicle type recorded; three-wheelers are 3W.
const TRACTOR = exide('exide-jai-kisan-ki88t', 'Jai Kisan KI88T', []);
const GENSET = exide('exide-genplus-gp110d31r', 'Genplus GP110D31R', []);
const THREE = exide('exide-eko-eko50l', 'Eko EKO50L', ['3W']);
const COMMERCIAL = exide('exide-drive-drive88l', 'Drive DRIVE88L', []);
const ALL_EXIDE = [GENSET, BIKE1, TRACTOR, CAR, THREE, BIKE2, COMMERCIAL];

/** Production-like: a vehicle name in the query finds nothing; brand + category finds the brand's batteries. */
class FakeData implements AssistantData {
  /** `finds`: a vehicle name still finds the brand's products (the model's own search succeeds). `sold`: what is orderable. */
  constructor(private readonly opts: { finds?: boolean; sold?: boolean; unserved?: string } = {}) {}
  deliveryFacts(pin: string) {
    return Promise.resolve({
      promise: pin === this.opts.unserved ? ('unavailable' as const) : ('local' as const),
      reason: pin === this.opts.unserved ? ('not_served' as const) : ('served' as const),
      courier: null,
      onOrder: { daysMin: 2, daysMax: 4 },
    } as unknown as Awaited<ReturnType<NonNullable<AssistantData['deliveryFacts']>>>);
  }
  searchProducts(q: { query: string; pincode?: string | null }) {
    const text = q.query.toLowerCase();
    if (text.includes('activa') && !this.opts.finds) return Promise.resolve([]);
    const sold =
      (this.opts.sold ?? true) && !(this.opts.unserved !== undefined && q.pincode === this.opts.unserved);
    const mark = (h: ProductHit): ProductHit => ({ ...h, orderableNow: sold });
    if (text.includes('exide') && text.includes('batter')) return Promise.resolve(ALL_EXIDE.map(mark));
    if (text.includes('mrf') && text.includes('tyre'))
      return Promise.resolve([exide('mrf-2w-tyre', 'ZVTY 80/100-17', ['2W'])].map(mark));
    return Promise.resolve([]);
  }
  vehicleIndex() {
    return Promise.resolve([
      {
        id: 'v1',
        slug: 'honda-activa-2w',
        makeId: 'm1',
        make: 'Honda',
        makeHi: null,
        makeAliases: [],
        name: 'Activa',
        nameHi: null,
        aliases: [],
        type: '2W',
        body: 'scooter',
        fuels: ['petrol'],
        yearFrom: 2010,
        yearTo: null,
        yearsApprox: false,
        discontinued: false,
        popular: true,
      },
    ] as unknown as Awaited<ReturnType<NonNullable<AssistantData['vehicleIndex']>>>);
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
    return Promise.resolve({ title: 'Returns', sections: [] });
  }
}

const meter: AiMeter = () => 1_000;
async function setup(script: Step[], data: { finds?: boolean; sold?: boolean; unserved?: string } = {}) {
  const model = new FakeModel(script);
  const runtime = createAssistantRuntime(await testDb(), { meter, concurrency: 8 });
  const { app } = await buildApp({
    assistant: model,
    assistantData: new FakeData(data),
    aiMeter: meter,
    assistantRuntime: runtime,
  });
  return { app, model };
}
interface Msg {
  role: 'user' | 'assistant';
  text: string;
}
interface Answer {
  reply: string;
  handoff: boolean;
  cards: { href: string }[];
  links: { href: string }[];
}
const ask = async (t: Awaited<ReturnType<typeof setup>>, messages: Msg[]) =>
  (await (
    await t.app.request('/v1/assistant/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages }),
    })
  ).json()) as Answer;

const FIXED_TURN1: Msg[] = [
  { role: 'user', text: 'pin 492001, delivery kab tak?' },
  { role: 'assistant', text: 'Hamari delivery chune hue Raipur PIN code mein 1 din mein hoti hai.' },
];
const LIVE_MODEL =
  "I couldn't find that exact one yet. For confirmed Activa fitment, contact support on WhatsApp 7978776551.";
const count = (text: string, needle: string) => text.split(needle).length - 1;

describe('live 2 (2026-12-16): the delivery answer is in the reply on every path', () => {
  beforeAll(async () => {
    await testDb();
  }, 240_000);

  it('the production case: Exide battery for Activa + deliver to 560001 offers the two-wheeler batteries to check, with the PIN answer', async () => {
    const t = await setup([{ text: LIVE_MODEL }]);
    const body = await ask(t, [
      ...FIXED_TURN1,
      { role: 'user', text: 'Exide battery for Activa, deliver to 560001?' },
    ]);
    expect(body.reply).toContain('560001');
    expect(body.reply).not.toMatch(/couldn't find that exact one/u);
    expect(body.reply).toMatch(/check/iu);
    expect(body.reply).toMatch(/fit/iu);
    expect(body.cards.map((c) => c.href).sort()).toEqual([
      '/shop/exide-xplore-2w-a',
      '/shop/exide-xplore-2w-b',
    ]);
    expect(body.cards.some((c) => c.href.includes('mileage-car'))).toBe(false);
    expect(count(body.reply, '7978776551')).toBeLessThanOrEqual(1);
  });

  it('a miss with a part number still says so honestly, and still carries the PIN answer', async () => {
    const t = await setup([{ text: "I couldn't find that exact one yet. Which vehicle is it for?" }]);
    const body = await ask(t, [{ role: 'user', text: 'bearing 6309 hai? deliver to 560001' }]);
    expect(body.reply).toContain('560001');
    expect(body.reply).toMatch(/couldn't find that exact one|Which vehicle/u);
  });

  it('a second miss on the same part carries the PIN answer too', async () => {
    const t = await setup([{ text: 'ok' }]);
    const body = await ask(t, [
      { role: 'user', text: 'bearing 6309 hai? deliver to 560001' },
      {
        role: 'assistant',
        text: "I couldn't find that exact one yet.\n\nMore options on the website: https://mechdost.com/shop",
      },
      { role: 'user', text: 'bearing 6309 hai? deliver to 560001' },
    ]);
    expect(body.reply).toContain('560001');
    expect(t.model.calls).toHaveLength(0);
  });

  it('the provider being unavailable: the miss words and the PIN answer, never a bare hand-off', async () => {
    const t = await setup(['fail']);
    const body = await ask(t, [{ role: 'user', text: 'bearing 6309 hai? deliver to 560001' }]);
    expect(body.reply).toContain('560001');
  });

  it('the product is found: the PIN answer is there (unchanged)', async () => {
    const t = await setup([{ text: 'Exide Xplore XLTZ4A 3Ah is available to order.' }]);
    const body = await ask(t, [{ role: 'user', text: 'Exide battery, deliver to 560001?' }]);
    expect(body.reply).toContain('560001');
  });
});

describe('review 2 (2026-12-16): the fit check is for what can be bought, and only where the vehicle type decides', () => {
  const FIT = /closest options for your type of vehicle/u;
  it("not when the model's own search found the product", async () => {
    const t = await setup([{ text: LIVE_MODEL }], { finds: true });
    const body = await ask(t, [{ role: 'user', text: 'Exide battery for Activa?' }]);
    expect(body.reply).not.toMatch(FIT);
  });
  it('not when none of the two-wheeler products can be bought now: the normal miss flow', async () => {
    const t = await setup([{ text: LIVE_MODEL }], { sold: false });
    const body = await ask(t, [{ role: 'user', text: 'Exide battery for Activa?' }]);
    expect(body.reply).not.toMatch(FIT);
    expect(body.reply).toMatch(/couldn't find that exact one|exact/iu);
  });
  it('never for tyres by vehicle type alone: size matters, so the reply asks for the size', async () => {
    const t = await setup([
      { text: "I couldn't find that exact one yet. Contact support on WhatsApp 7978776551." },
    ]);
    const body = await ask(t, [{ role: 'user', text: 'MRF tyre for Activa?' }]);
    expect(body.reply).not.toMatch(FIT);
  });
  it('batteries still get it', async () => {
    const t = await setup([{ text: LIVE_MODEL }]);
    const body = await ask(t, [{ role: 'user', text: 'Exide battery for Activa?' }]);
    expect(body.reply).toMatch(FIT);
  });
});

describe('cards only hold products for the vehicle type that is known (founder 2026-12-16)', () => {
  const TWO = ['/shop/exide-xplore-2w-a', '/shop/exide-xplore-2w-b'];
  it('found: "Exide battery for Activa" shows only the two-wheeler batteries, never a tractor, genset, car or three-wheeler one', async () => {
    const t = await setup(
      [{ text: 'The Xplore and Bike Rider batteries are for two-wheelers like the Activa.' }],
      {
        finds: true,
      },
    );
    const body = await ask(t, [{ role: 'user', text: 'Exide battery for Activa, deliver to 492001?' }]);
    expect(body.cards.map((c) => c.href).sort()).toEqual(TWO);
    expect(body.reply).not.toMatch(/tractor|genset|kisan/iu);
  });
  it('the model is given only the matching products too, so its words and the cards agree', async () => {
    const t = await setup([{ text: 'These two fit.' }], { finds: true });
    await ask(t, [{ role: 'user', text: 'Exide battery for Activa' }]);
    const sent = JSON.stringify(t.model.calls[0]?.messages);
    expect(sent).toContain('Xplore');
    expect(sent).not.toMatch(/KI88T|GP110D31R|DRIVE88L|EKO50L|Mileage ML38B20L/u);
  });
  it('a miss shows near matches of the vehicle type only', async () => {
    const t = await setup([{ text: LIVE_MODEL }]);
    const body = await ask(t, [{ role: 'user', text: 'Exide battery for Activa?' }]);
    expect(body.cards.map((c) => c.href).sort()).toEqual(TWO);
  });
  it('no vehicle known: as today, every Exide battery', async () => {
    const t = await setup([{ text: 'Here are Exide batteries.' }]);
    const body = await ask(t, [{ role: 'user', text: 'Exide battery price?' }]);
    expect(body.cards.length).toBeGreaterThan(2);
  });
  it('the vehicle from earlier in the thread counts', async () => {
    const t = await setup([{ text: 'Two-wheeler batteries are shown.' }], { finds: true });
    const body = await ask(t, [
      { role: 'user', text: 'I have an Activa' },
      { role: 'assistant', text: 'Which part do you need?' },
      { role: 'user', text: 'Exide battery' },
    ]);
    expect(body.cards.map((c) => c.href).sort()).toEqual(TWO);
  });
  it('the PIN is not served: say so, never "couldn\'t find that exact one", and show no card for another vehicle', async () => {
    const t = await setup([{ text: LIVE_MODEL }], { unserved: '560001' });
    const body = await ask(t, [{ role: 'user', text: 'Exide battery for Activa, deliver to 560001?' }]);
    expect(body.reply).toContain('560001');
    expect(body.reply).not.toMatch(/couldn't find that exact one/u);
    expect(body.cards).toEqual([]);
  });
});

describe("review 3 (2026-12-16): the unserved PIN and the model's safety words", () => {
  it('a PIN that is not served gets its delivery answer even when no delivery question was asked', async () => {
    const t = await setup([{ text: LIVE_MODEL }], { unserved: '560001' });
    const body = await ask(t, [
      { role: 'user', text: 'my pin is 560001' },
      { role: 'assistant', text: 'Thanks. Which part do you need?' },
      { role: 'user', text: 'Exide battery for Activa' },
    ]);
    expect(body.reply).toContain('560001');
    expect(body.reply).not.toMatch(/closest options|couldn't find that exact one/u);
    expect(body.cards).toEqual([]);
  });
  it('a safety caveat of the model stays when the reply is replaced (unserved PIN)', async () => {
    const t = await setup(
      [
        {
          text: "I couldn't find that exact one yet. If your brakes feel soft, stop driving and see a mechanic.",
        },
      ],
      { unserved: '560001' },
    );
    const body = await ask(t, [{ role: 'user', text: 'Exide battery for Activa, deliver to 560001?' }]);
    expect(body.reply).toMatch(/brakes feel soft, stop driving and see a mechanic/u);
    expect(body.reply).toContain('560001');
  });
  it('a safety caveat of the model stays beside the fit check too', async () => {
    const t = await setup([
      {
        text: "I couldn't find that exact one yet. If the battery smells of sulphur, stop using it and see a mechanic.",
      },
    ]);
    const body = await ask(t, [{ role: 'user', text: 'Exide battery for Activa?' }]);
    expect(body.reply).toMatch(/closest options/u);
    expect(body.reply).toMatch(/stop using it and see a mechanic/u);
  });
});

describe('item 7 (live 2026-12-17): an unserved PIN is never "unavailable", "not found" or a hand-off', () => {
  const LIVE =
    'Exide has several 2-wheeler batteries listed, but none is available to order right now. For Activa fitment, contact support on WhatsApp 7978776551. Sorry, we do not deliver to 560001 yet.';
  const BAD =
    /none is available|not available|out of stock|unavailable|couldn't find|not found|contact support|उपलब्ध नहीं|available nahi|nahi mil/iu;

  it("the model's own sentence from production is replaced: the delivery answer once, no hand-off, no card", async () => {
    const t = await setup([{ text: LIVE }], { finds: true, unserved: '560001' });
    const body = await ask(t, [{ role: 'user', text: 'Exide battery for Activa, deliver to 560001?' }]);
    expect(body.reply).not.toMatch(BAD);
    expect(body.reply.match(/560001/gu)).toHaveLength(1);
    expect(body.handoff).toBe(false);
    expect(body.cards).toEqual([]);
  });
  it.each([
    "Those aren't available to order right now. We do not deliver to 560001 yet.",
    'Those aren’t available right now.',
    'This isn’t available to order.',
    "They can't be ordered right now.",
    'They cannot be ordered at the moment.',
    'Sold out, sorry.',
    "We don't have those right now.",
    'We don’t have those.',
    'Abhi stock nahi hai.',
    'ये अभी उपलब्ध नहीं हैं।',
    'ये अभी ऑर्डर नहीं किए जा सकते।',
    'अभी हमारे पास नहीं हैं।',
    'स्टॉक खत्म हो गया है।',
  ])('other ways of saying "unavailable" are replaced too: %s', async (said) => {
    const t = await setup([{ text: said }], { finds: true, unserved: '560001' });
    const body = await ask(t, [{ role: 'user', text: 'Exide battery for Activa, deliver to 560001?' }]);
    expect(body.reply).toContain('560001');
    expect(body.reply).not.toBe(said);
    expect(body.handoff).toBe(false);
  });
  it('Hinglish and Hindi say the same', async () => {
    const hg = await setup(
      [
        {
          text: 'Exide ki kai 2-wheeler batteries listed hain, lekin abhi order ke liye available nahi hain. Activa fitment ke liye WhatsApp support 7978776551 par contact karein.',
        },
      ],
      { finds: true, unserved: '560001' },
    );
    const a = await ask(hg, [
      { role: 'user', text: 'Activa ke liye Exide battery chahiye, 560001 mein delivery hogi?' },
    ]);
    expect(a.reply).not.toMatch(BAD);
    expect(a.reply).toContain('560001');
    expect(a.handoff).toBe(false);
    const hi = await setup(
      [
        {
          text: 'एक्साइड की कई 2-व्हीलर बैटरी हैं, लेकिन अभी ऑर्डर के लिए उपलब्ध नहीं हैं। फिटमेंट के लिए WhatsApp सपोर्ट 7978776551 से संपर्क करें।',
        },
      ],
      { finds: true, unserved: '560001' },
    );
    const b = await ask(hi, [
      { role: 'user', text: 'Activa के लिए Exide बैटरी चाहिए, 560001 पर डिलीवरी होगी?' },
    ]);
    expect(b.reply).not.toMatch(BAD);
    expect(b.reply).toContain('560001');
    expect(b.handoff).toBe(false);
  });
  it('the search result the model gets says the reason is the PIN, not stock', async () => {
    const t = await setup([{ text: 'ok' }], { finds: true, unserved: '560001' });
    await ask(t, [{ role: 'user', text: 'Exide battery for Activa, deliver to 560001?' }]);
    const sent = JSON.stringify(t.model.calls[0]?.messages);
    expect(sent).toContain('pin_not_served');
    expect(sent).not.toContain('availableToOrder\\":false');
  });
  it("products truly unavailable in a SERVED PIN keep today's answer", async () => {
    const t = await setup([{ text: 'None of those is available to order right now.' }], {
      finds: true,
      sold: false,
    });
    const body = await ask(t, [{ role: 'user', text: 'Exide battery for Activa, deliver to 492001?' }]);
    expect(body.reply).toMatch(/available to order right now/u);
  });
});

describe('live 2 (2026-12-16): the same thing is not said twice', () => {
  it.each([
    'क्या मैं किसी इंसान से बात कर रहा हूँ?',
    'क्या मैं किसी इंसान से बात कर रहा हूं',
    'am I talking to a human?',
    'kya main kisi insaan se baat kar raha hoon?',
  ])('"%s" is only the identity question: only the fixed answer', async (q) => {
    expect(identityOnly(q)).toBe(true);
    const t = await setup([{ text: 'Contact support on WhatsApp 7978776551.' }]);
    const body = await ask(t, [{ role: 'user', text: q }]);
    expect(t.model.calls).toHaveLength(0);
    expect(body.reply.split('\n\n')).toHaveLength(1);
    expect(count(body.reply, '7978776551')).toBe(1);
  });

  it('the support number appears at most once in any reply', async () => {
    const t = await setup([
      { text: 'Sorry about that. Contact support on WhatsApp 7978776551 or call 7978776551.' },
    ]);
    const body = await ask(t, [{ role: 'user', text: "are you a bot? my order hasn't arrived" }]);
    expect(count(body.reply, '7978776551')).toBe(1);
    expect(body.reply).toMatch(/^I'm the MechDost virtual assistant/u);
  });

  it('oncePhone drops a later sentence only when it is nothing but contact advice', () => {
    expect(oncePhone('Call 7978776551 now. Or WhatsApp 7978776551 anytime. Thanks.', '7978776551')).toBe(
      'Call 7978776551 now. Thanks.',
    );
    expect(oncePhone('No number here.', '7978776551')).toBe('No number here.');
    expect(oncePhone('Call 79787 76551. Again 7978776551.', '7978776551')).toBe(
      'Call 79787 76551. Again 7978776551.',
    );
  });
  it.each([
    'To reach a person, call 7978776551. If your brake feels soft, stop driving and call 7978776551 immediately.',
    'Call 7978776551 for help. To cancel your order, call 7978776551 before it ships.',
    'Call 7978776551 for help. Exide Mileage 35Ah costs ₹4,321; call 7978776551 to order.',
    'Call 7978776551 for help. Do not drive; call 7978776551.',
    'Call 7978776551 for help. Yes, the fit is not confirmed, so ask a mechanic or call 7978776551.',
    'Call 7978776551 for help. For a refund, call 7978776551 within 7 days.',
    'किसी व्यक्ति से बात करने के लिए 7978776551 पर कॉल करें। ब्रेक कमजोर लगे तो गाड़ी रोकें और 7978776551 पर कॉल करें।',
    'किसी व्यक्ति से बात करने के लिए 7978776551 पर कॉल करें। ऑर्डर कैंसल करने के लिए 7978776551 पर कॉल करें।',
    'Insaan se baat ke liye 7978776551 par call karein. Safety ke liye gaadi roko aur 7978776551 par call karo.',
    'Insaan se baat ke liye 7978776551 par call karein. Order cancel karne ke liye 7978776551 par call karein.',
  ])('information is never lost, the number may repeat: %s', (text) => {
    expect(oncePhone(text, '7978776551')).toBe(text);
  });
  it.each([
    [
      'To reach a person, call 7978776551. Or contact support on WhatsApp 7978776551.',
      'To reach a person, call 7978776551.',
    ],
    [
      'किसी व्यक्ति से बात करने के लिए 7978776551 पर कॉल करें। या 7978776551 पर WhatsApp करें।',
      'किसी व्यक्ति से बात करने के लिए 7978776551 पर कॉल करें।',
    ],
    [
      'Insaan se baat ke liye 7978776551 par call karein. Ya 7978776551 par WhatsApp karein.',
      'Insaan se baat ke liye 7978776551 par call karein.',
    ],
  ])('a pure repeat of the contact advice goes: %s', (text, expected) => {
    expect(oncePhone(text, '7978776551')).toBe(expected);
  });
});

describe('the model provider fails on the website (lead 2026-12-22): the products found, else the words as before', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    [
      'Exide battery',
      'Here is what I found. Open a product below to see its price and order.\n\nNeed anything else? Call MechDost on 7978776551.',
    ],
    [
      'Exide battery ka rate batao bhai',
      'Mujhe ye products mile. Daam dekhne aur order karne ke liye neeche koi product kholein.\n\nKoi aur madad chahiye to MechDost ko 7978776551 par call karein.',
    ],
    [
      'मुझे Exide battery चाहिए',
      'मुझे ये प्रोडक्ट मिले। कीमत देखने और ऑर्डर करने के लिए नीचे कोई प्रोडक्ट खोलें।\n\nकोई और मदद चाहिए तो MechDost को 7978776551 पर कॉल करें।',
    ],
  ])('"%s": the product cards, the support number and the contact button', async (text, reply) => {
    const t = await setup(['fail']);
    const body = await ask(t, [{ role: 'user', text }]);
    expect(body.reply).toBe(reply);
    expect(body.cards.map((c) => c.href)).toContain('/shop/exide-mileage-car');
    expect(body.handoff).toBe(true);
    expect(t.model.calls).toHaveLength(1);
  });

  it('with a delivery question: the PIN answer is added', async () => {
    const t = await setup(['fail']);
    const body = await ask(t, [{ role: 'user', text: 'Exide battery, deliver to 560001?' }]);
    expect(body.reply).toContain('Here is what I found.');
    expect(body.reply).toContain('560001');
    expect(body.cards.length).toBeGreaterThan(0);
  });

  it('products found but the PIN is not served: that PIN is answered, no product is offered', async () => {
    const t = await setup(['fail'], { unserved: '560001' });
    const body = await ask(t, [{ role: 'user', text: 'Exide battery, deliver to 560001?' }]);
    expect(body.reply).toBe('Sorry, we do not deliver to 560001 yet.');
    expect(body.cards).toEqual([]);
    expect(body.handoff).toBe(false);
  });

  it('the same PIN answer is said once when the model answered too', async () => {
    const t = await setup([{ text: 'These batteries are not available at your PIN.' }], {
      unserved: '560001',
    });
    const body = await ask(t, [{ role: 'user', text: 'Exide battery, deliver to 560001?' }]);
    expect(body.reply).toBe('Sorry, we do not deliver to 560001 yet.');
  });

  it('nothing found: the hand-off words and the contact button, as before', async () => {
    const t = await setup(['fail']);
    const body = await ask(t, [{ role: 'user', text: 'something odd about my bike' }]);
    expect(body.reply).toMatch(/^I can't sort this out here\. Contact support on WhatsApp: /u);
    expect(body.handoff).toBe(true);
    expect(body.cards).toEqual([]);
  });

  it('a reply lost half-way (the real client, a real connection): the products, and one paid request only', async () => {
    let requests = 0;
    const server = createServer((_req, res) => {
      requests += 1;
      res.writeHead(200, { 'content-type': 'application/json', 'content-length': '900' });
      res.write('{"id":"msg_1","type":"message"', () => setTimeout(() => res.destroy(), 20));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      vi.stubEnv('ANTHROPIC_BASE_URL', `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`);
      const model = createAnthropicAssistant({ apiKey: 'sk-test-key-0000000000', model: 'claude-haiku-5-5' });
      const runtime = createAssistantRuntime(await testDb(), { meter, concurrency: 8 });
      const { app } = await buildApp({
        assistant: model,
        assistantData: new FakeData(),
        aiMeter: meter,
        assistantRuntime: runtime,
      });
      const res = await app.request('/v1/assistant/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', text: 'Exide battery' }] }),
      });
      const body = (await res.json()) as Answer;
      expect(body.cards.length).toBeGreaterThan(0);
      expect(requests).toBe(1);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
});
