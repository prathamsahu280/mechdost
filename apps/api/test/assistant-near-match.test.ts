/**
 * Live 2026-12-17: "brake pads for Swift" showed Apollo tyres, "brake pads for Activa" showed Actisteer tyres, beside "these
 * may fit". Root cause: the catalogue search matches a vehicle name against product names and specs (and by trigram
 * similarity), so a vehicle word alone qualified tyres when the part had no match; nothing checked that a suggestion is the
 * PART asked for. Real catalogue search (PGlite) through the real route `POST /v1/assistant/messages`.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestDb } from '@mechdost/db/testing';
import * as s from '@mechdost/db/schema';
import { createAssistantData } from '../src/assistant/data';
import { guardUnmatchedReply } from '../src/assistant/unmatched';
import { createAssistantRuntime } from '../src/assistant/runtime';
import type { AssistantModel, ModelReply } from '../src/assistant/provider';
import type { AssistantData } from '../src/assistant/tools';
import type { AiMeter } from '../src/ai-usage/meter';
import { buildApp, testDb } from './helpers';

type Step = { text: string } | { tool: string; input: unknown };

class FakeModel implements AssistantModel {
  readonly model = 'claude-haiku-5-5';
  calls = 0;
  constructor(private readonly script: Step[]) {}
  create(): Promise<ModelReply> {
    this.calls += 1;
    const step = this.script[Math.min(this.calls - 1, this.script.length - 1)] ?? { text: 'ok' };
    const usage = {
      input_tokens: 600,
      output_tokens: 100,
      cache_read_input_tokens: 2500,
      cache_creation_input_tokens: 0,
    };
    if ('tool' in step) {
      const block = {
        type: 'tool_use' as const,
        id: `tu_${String(this.calls)}`,
        name: step.tool,
        input: step.input,
      };
      return Promise.resolve({
        model: this.model,
        stopReason: 'tool_use',
        blocks: [block],
        content: [block],
        usage,
      });
    }
    return Promise.resolve({
      model: this.model,
      stopReason: 'end_turn',
      blocks: [{ type: 'text', text: step.text }],
      content: [{ type: 'text', text: step.text }],
      usage,
    });
  }
}

const vehicle = (id: string, make: string, name: string, type: '2W' | '4W') => ({
  id,
  slug: `${make}-${name}`.toLowerCase(),
  makeId: id,
  make,
  makeHi: null,
  makeAliases: [],
  name,
  nameHi: null,
  aliases: [],
  type,
  body: type === '2W' ? 'scooter' : 'hatchback',
  fuels: ['petrol'],
  yearFrom: 2010,
  yearTo: null,
  yearsApprox: false,
  discontinued: false,
  popular: true,
});

let data: AssistantData;
const meter: AiMeter = () => 1_000;

beforeAll(async () => {
  const { db } = await createTestDb();
  const [state] = await db
    .insert(s.states)
    .values({ code: 'CG', name: 'Chhattisgarh', gstStateCode: '22' })
    .returning();
  if (!state) throw new Error('state');
  await db.insert(s.cities).values({
    stateId: state.id,
    code: 'RPR',
    slug: 'raipur',
    name: 'Raipur',
    status: 'live',
    centroid: { lng: 81.64, lat: 21.227 },
  });
  const cats: Record<string, string> = {};
  for (const [slug, name] of [
    ['tyres', 'Tyres'],
    ['lubricants', 'Lubricants'],
    ['batteries', 'Batteries'],
    ['spare-parts', 'Spare parts'],
  ] as const) {
    const [c] = await db.insert(s.categories).values({ slug, name, nameHi: name }).returning();
    cats[slug] = c?.id ?? '';
  }
  const brands: Record<string, string> = {};
  for (const [slug, name] of [
    ['apollo', 'Apollo'],
    ['wurth', 'Wurth'],
    ['exide', 'Exide'],
    ['servo', 'Servo'],
  ] as const) {
    const [b] = await db.insert(s.brands).values({ slug, name }).returning();
    brands[slug] = b?.id ?? '';
  }
  const add = async (
    slug: string,
    name: string,
    cat: string,
    brand: string,
    types: ('2W' | '4W')[],
    spec: string,
    nameHi?: string,
  ) => {
    const [p] = await db
      .insert(s.products)
      .values({
        slug,
        name,
        ...(nameHi ? { nameHi } : {}),
        brandId: brands[brand] ?? '',
        categoryId: cats[cat] ?? '',
        hsn: '4011',
        gstRateBp: 2800,
        status: 'live',
        specSummary: spec,
        vehicleTypes: types,
      })
      .returning();
    if (!p) throw new Error('p');
    await db.insert(s.productVariants).values({ productId: p.id, sku: `SKU-${slug}`, mrpPaise: 100_000 });
  };
  // The tyres name the vehicles they fit in their spec: that is what made a vehicle name match them.
  await add('a1', 'Aspire 4G+ 185/65 R15', 'tyres', 'apollo', ['4W'], 'Tyre for Maruti Swift, Dzire');
  await add('a2', 'Aspire 155/80 R13', 'tyres', 'apollo', ['4W'], 'Tyre for Maruti Swift');
  await add('a3', 'Actisteer F7 90/90-12', 'tyres', 'apollo', ['2W'], 'Tyre for Honda Activa');
  await add('a4', 'ActiZIP F2 90/100-10', 'tyres', 'apollo', ['2W'], 'Tyre for Honda Activa');
  await add('bc', 'Brake Cleaner 500 ml', 'lubricants', 'wurth', [], 'Brake cleaner spray');
  await add(
    'skf-chain',
    'SKF Chain & Sprocket Kit VKWJ 60013 for Hero Splendor',
    'spare-parts',
    'apollo',
    ['2W'],
    'VKWJ 60013 · Chain & Sprocket Kit',
    'SKF चेन और स्प्रोकेट किट VKWJ 60013 हीरो स्प्लेंडर के लिए',
  );
  await add('eb', 'Xplore XLTZ4A 3Ah', 'batteries', 'exide', ['2W'], 'Battery for Honda Activa');
  await add(
    'eo',
    'Servo Pride 10W-30 1 L',
    'lubricants',
    'servo',
    ['4W'],
    'Engine oil for Toyota Fortuner, Maruti Swift',
  );
  data = {
    ...createAssistantData(db, 'RPR'),
    vehicleIndex: () =>
      Promise.resolve([
        vehicle('v1', 'Honda', 'Activa', '2W'),
        vehicle('v2', 'Maruti', 'Swift', '4W'),
        vehicle('v3', 'Toyota', 'Fortuner', '4W'),
      ] as unknown as Awaited<ReturnType<NonNullable<AssistantData['vehicleIndex']>>>),
    deliveryFacts: (pin: string) =>
      Promise.resolve({
        promise: pin === '560001' ? ('unavailable' as const) : ('local' as const),
        reason: pin === '560001' ? ('not_served' as const) : ('served' as const),
        courier: null,
        onOrder: { daysMin: 2, daysMax: 4 },
      } as unknown as Awaited<ReturnType<NonNullable<AssistantData['deliveryFacts']>>>),
  };
}, 240_000);

async function ask(text: string, script: Step[] = [{ text: "I couldn't find that exact one yet." }]) {
  const runtime = createAssistantRuntime(await testDb(), { meter, concurrency: 8 });
  const { app } = await buildApp({
    assistant: new FakeModel(script),
    assistantData: data,
    aiMeter: meter,
    assistantRuntime: runtime,
  });
  const res = await app.request('/v1/assistant/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', text }] }),
  });
  return (await res.json()) as {
    reply: string;
    handoff: boolean;
    cards: { title: string }[];
    links: { href: string }[];
  };
}
const search = (query: string, vehicle: string) => [
  { tool: 'search_products', input: { query, vehicle } },
  { text: "I couldn't find that exact one yet. These may fit, please check them before ordering." },
];
const titles = (b: { cards: { title: string }[] }) => b.cards.map((c) => c.title).join(' | ');

describe('a suggestion is the part asked for, never a vehicle-name match (live 2026-12-17)', () => {
  it.each([
    ['brake pads for Swift', 'brake pads', 'Swift'],
    ['brake pads for Activa', 'brake pads', 'Activa'],
    ['ब्रेक पैड Swift के लिए', 'ब्रेक पैड', 'Swift'],
    ['Swift ke liye brake pad chahiye', 'brake pad', 'Swift'],
  ])('%s: no tyre card, no "these may fit"', async (text, q, v) => {
    for (const script of [undefined, search(q, v)]) {
      const body = await ask(text, script);
      expect(titles(body)).not.toMatch(/Aspire|Acti|Cleaner/u);
      expect(body.cards).toEqual([]);
      expect(body.reply).not.toMatch(/may fit/iu);
    }
  });
  it('the miss answer is the existing one: the site link and the sign-up, no cards', async () => {
    const body = await ask('brake pads for Swift', search('brake pads', 'Swift'));
    expect(body.links.some((l) => l.href.startsWith('/shop'))).toBe(true);
    expect(body.links.some((l) => l.href.startsWith('/login'))).toBe(true);
    expect(body.handoff).toBe(false);
  });
  it('a brake cleaner is not offered as a brake pad', async () => {
    const body = await ask('brake pads for Swift');
    expect(JSON.stringify(body)).not.toMatch(/Brake Cleaner/u);
  });
  it('brake pads for Swift with soft brakes and an unserved PIN: no tyre cards beside the warning', async () => {
    const body = await ask(
      'brake pads for Swift, my brakes feel soft, deliver to 560001',
      search('brake pads', 'Swift'),
    );
    expect(body.cards).toEqual([]);
    expect(body.reply.match(/560001/gu)?.length ?? 0).toBeLessThanOrEqual(1);
  });
});

describe('the part searches that worked keep working', () => {
  const found = (q: string, vt: '2W' | '4W' | null = null) =>
    data.searchProducts({ query: q, vehicle: null, locale: 'en', pincode: null, vehicleType: vt });
  it.each([
    ['Exide battery for Activa', 'Xplore'],
    ['engine oil for Fortuner', 'Servo Pride'],
    ['tyre for Swift', 'Aspire'],
    ['Actisteer', 'Actisteer'],
    ['batery for Activa', 'Xplore'],
    ['enjin oil for Fortuner', 'Servo Pride'],
    ['tyre for Activa', 'Acti'],
  ])('%s finds %s', async (q, name) => {
    const hits = await found(q);
    expect(hits.map((h) => h.name).join(' | ')).toContain(name);
  });
  it('a brake cleaner is not a brake pad in the search either', async () => {
    expect((await found('brake pads')).map((h) => h.name)).toEqual([]);
  });
  it('a part number still finds its product', async () => {
    expect((await found('XLTZ4A')).map((h) => h.name).join()).toContain('XLTZ4A');
  });
});

describe('the unserved PIN is said once', () => {
  it('"Exide battery for Activa, deliver to 560001?" has one delivery sentence', async () => {
    const body = await ask('Exide battery for Activa, deliver to 560001?', search('Exide battery', 'Activa'));
    expect(body.reply.match(/do(?:es)? not deliver/giu)?.length ?? 0).toBe(1);
  });
  it.each([
    ['MechDost does not deliver to that PIN code yet.', 'Exide battery for Activa, deliver to 560001?'],
    ['Abhi us PIN code par delivery nahi hoti.', 'Activa ke liye Exide battery, 560001 mein deliver hoga?'],
    ['उस PIN कोड पर अभी डिलीवरी नहीं होती।', 'Activa के लिए Exide बैटरी, 560001 पर डिलीवर होगी?'],
  ])('the model already said it ("%s"): not said a second time', async (said, ask_) => {
    const body = await ask(ask_, [{ text: `Exide Xplore for Activa is available to order. ${said}` }]);
    expect(body.reply.match(/560001/gu)?.length ?? 0).toBeLessThanOrEqual(1);
    expect(
      body.reply.match(/do(?:es)? not deliver|delivery nahi|डिलीवरी नहीं|deliver nahi|does not deliver/giu)
        ?.length ?? 0,
    ).toBeLessThanOrEqual(1);
  });

  it.each([
    'If your order is not delivered in 7 days, call 7978776551.',
    'Cancelled orders are not delivered.',
    'Agar aapka order 7 din mein deliver nahi hua, 7978776551 par call karein.',
  ])('order sentences stay untouched: %s', async (said) => {
    const body = await ask('Exide battery for Activa, deliver to 560001?', [
      { text: `Exide Xplore is available to order. ${said}` },
    ]);
    expect(body.reply).toContain(said);
  });
  it.each([
    'Exide Xplore is available to order, and MechDost does not deliver to that PIN code yet.',
    'Exide Xplore is available to order. So we do not deliver to your area yet.',
    'Exide Xplore is available to order, so it does not ship to 560001.',
  ])('no leftover So/And starts a sentence: %s', async (said) => {
    const body = await ask('Exide battery for Activa, deliver to 560001?', [{ text: said }]);
    for (const sentence of body.reply.split(/(?<=[.!?।])\s+/u))
      expect(sentence).not.toMatch(/^(?:so|and|but|also)\b/iu);
    expect(body.reply.match(/do(?:es)? not (?:deliver|ship)/giu)?.length ?? 0).toBeLessThanOrEqual(1);
  });
});

describe('the cards sentence goes; a real caveat stays (no close product shown)', () => {
  const input = {
    guess: null,
    nearShown: false,
    savedVehicle: null,
    facts: undefined,
  } as unknown as Parameters<typeof guardUnmatchedReply>[2];
  it('"these may fit, please check them before ordering" goes', () => {
    const out = guardUnmatchedReply(
      "I couldn't find that exact one yet. These may fit, please check them before ordering.",
      'en',
      input,
    );
    expect(out.text).not.toMatch(/may fit|check them/iu);
  });
  it('"please check them with a mechanic" is a caveat and stays', () => {
    const said = "I couldn't find that exact one yet. Please check them with a mechanic before fitting.";
    expect(guardUnmatchedReply(said, 'en', input).text).toContain(
      'Please check them with a mechanic before fitting.',
    );
  });
});

describe('Hindi part words find the SKF parts on the bot too (2026-12-17)', () => {
  it.each(['स्प्लेंडर के लिए चेन सेट चाहिए', 'चेन किट', 'chain sprocket', 'chain set'])('%s', async (q) => {
    for (const locale of ['hi', 'en'] as const) {
      const hits = await data.searchProducts({
        query: q,
        vehicle: null,
        locale,
        pincode: null,
        vehicleType: '2W',
      });
      expect(hits.map((h) => h.slug)).toContain('skf-chain');
    }
  });
});
