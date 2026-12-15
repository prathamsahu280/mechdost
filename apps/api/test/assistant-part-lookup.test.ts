import { describe, expect, it } from 'vitest';
import {
  ASSISTANT_TOOL_DEFS,
  deliveryText,
  runTool,
  type AssistantData,
  type ProductHit,
  type ToolContext,
} from '../src/assistant/tools';

const hit = (over: Partial<ProductHit> = {}): ProductHit => ({
  name: 'Deep groove bearing 6203',
  brand: 'SKF',
  category: 'Bearings',
  priceRupees: 180,
  mrpRupees: 220,
  orderableNow: true,
  fitsVehicleTypes: ['2W'],
  spec: null,
  slug: 'skf-6203',
  deliveryKind: 'shop',
  leadDays: 1,
  ...over,
});

function store(exact: ProductHit[], words: ProductHit[] = []) {
  const calls = { exact: [] as unknown[], words: 0 };
  const data = {
    searchProducts: () => {
      calls.words += 1;
      return Promise.resolve(words);
    },
    matchPartNumbers: (q: unknown) => {
      calls.exact.push(q);
      return Promise.resolve(exact);
    },
  } as unknown as AssistantData;
  return { data, calls };
}

const ctx: ToolContext = { userId: null, locale: 'en', pincode: null, path: (h) => h };
const run = (data: AssistantData, query: string) => runTool(data, 'search_products', { query }, ctx);

describe('search_products part numbers (founder 2026-12-15, Phase 1 A1)', () => {
  it('a bare all-digit number is looked up exactly first', async () => {
    const { data, calls } = store([hit()]);
    const r = await run(data, '6203');
    expect(calls.exact).toEqual([{ numbers: ['6203'], skus: ['6203'], locale: 'en', pincode: null }]);
    expect(calls.words).toBe(0);
    expect(r.cards).toHaveLength(1);
  });

  it('a part number inside a sentence is found', async () => {
    const { data, calls } = store([hit({ name: 'Exide EXD-123' })]);
    await run(data, 'bhai EXD-123 ka rate?');
    expect(calls.exact).toEqual([{ numbers: ['EXD123'], skus: ['EXD-123'], locale: 'en', pincode: null }]);
  });

  it('no exact match goes on to the word search', async () => {
    const { data, calls } = store([], [hit()]);
    const r = await run(data, 'bearing 6203');
    expect(calls.words).toBe(1);
    expect(r.cards).toHaveLength(1);
  });

  it('a number nowhere in the catalogue says so plainly and invents no product', async () => {
    const { data } = store([], []);
    const r = await run(data, '6999');
    expect(r.cards).toEqual([]);
    expect(r.content).toContain('part_number_not_in_catalogue');
  });

  it('a PIN code, a price or an order code is not looked up as a part number', async () => {
    for (const q of ['492001', 'under 2000', 'MD-RPR-2026-ABC123']) {
      const { data, calls } = store([hit()], []);
      await run(data, q);
      expect(calls.exact).toEqual([]);
    }
  });
});

describe('availability wording (stock tracking is off, decision 2026-12-10)', () => {
  it('the model sees availableToOrder, never orderableNow or a stock count', async () => {
    const { data } = store([hit()]);
    const r = await run(data, '6203');
    expect(r.content).toContain('"availableToOrder":true');
    expect(r.content).not.toContain('orderableNow');
    expect(r.content.toLowerCase()).not.toMatch(/in stock|quantity/u);
  });

  it('the tool and the rules tell the model never to say "in stock"', () => {
    const search = ASSISTANT_TOOL_DEFS.find((t) => t.name === 'search_products');
    expect(search?.description).toMatch(/never say "in stock"/u);
  });
});

describe('delivery of one product (spec 18 "Delivery answers")', () => {
  it('a shop offer says its real days; sell on order says its range', () => {
    expect(deliveryText({ deliveryKind: 'shop', leadDays: 1 })).toBe('1 day');
    expect(deliveryText({ deliveryKind: 'shop', leadDays: 2 })).toBe('2 days');
    expect(deliveryText({ deliveryKind: 'on_order', leadDays: null, leadDaysMin: 2, leadDaysMax: 4 })).toBe(
      '2-4 days',
    );
    expect(deliveryText({ deliveryKind: 'shop', leadDays: null })).toBeNull();
  });

  it('the model gets both kinds with their own days', async () => {
    const { data } = store([
      hit(),
      hit({ slug: 'b', deliveryKind: 'on_order', leadDays: null, leadDaysMin: 2, leadDaysMax: 4 }),
    ]);
    const r = await run(data, '6203');
    expect(r.content).toContain('"delivery":"1 day"');
    expect(r.content).toContain('"delivery":"2-4 days"');
  });
});

describe('exact or only close (review 2026-12-15: a different model must not be shown as the answer)', () => {
  it('the tool says whether the products came from the exact number lookup', async () => {
    const exact = await run(store([hit()]).data, '6203');
    expect(exact.exact).toBe(true);
    const words = await run(store([], [hit()]).data, 'bearing 6203');
    expect(words.exact).toBe(false);
  });
});
