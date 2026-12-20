import { describe, expect, it } from 'vitest';
import {
  ASSISTANT_TOOL_DEFS,
  confirmedCodes,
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
    expect(deliveryText({ deliveryKind: 'shop', leadDays: 1 })).toBe('within 24 hours');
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
    expect(r.content).toContain('"delivery":"within 24 hours"');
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

describe('personal-id shapes are checked against the catalogue before they are stripped (review 2026-12-15)', () => {
  const only = (codes: string[], product = hit()) => {
    const calls: { numbers: string[]; skus: string[] }[] = [];
    const data = {
      searchProducts: () => Promise.resolve([]),
      matchPartNumbers: (q: { numbers: string[]; skus: string[] }) => {
        calls.push({ numbers: q.numbers, skus: q.skus });
        return Promise.resolve(q.numbers.some((n) => codes.includes(n)) ? [product] : []);
      },
    } as unknown as AssistantData;
    return { data, calls };
  };
  it.each([
    ['EXIDE1234A price', 'EXIDE1234A'],
    ['TATA0GREEN1', 'TATA0GREEN1'],
    ['EXD1234567890', 'EXD1234567890'],
    ['tyre 928-405-70-20', '9284057020'],
  ])('"%s" is a part when the catalogue has the code', async (text, code) => {
    const { data } = only([code]);
    const r = await run(data, text);
    expect(r.cards).toHaveLength(1);
    expect(r.exact).toBe(true);
    expect((await confirmedCodes(data, text, ctx)).length).toBe(1);
  });
  it('and is still nothing when it does not', async () => {
    const { data } = only([]);
    expect((await confirmedCodes(data, 'EXIDE1234A', ctx)).length).toBe(0);
    expect((await run(data, 'EXIDE1234A')).cards).toEqual([]);
  });
  it('a phone number on its own is never looked up', async () => {
    const { data, calls } = only(['9876543210']);
    expect((await confirmedCodes(data, '9876543210', ctx)).length).toBe(0);
    expect((await run(data, 'call me 9876543210')).cards).toEqual([]);
    expect(calls).toEqual([]);
  });
});

describe('live catalogue SKUs with ten digits in a row once separators are removed still resolve (lead 2026-12-16)', () => {
  const skus = [
    'APOLLO-AMP-928-405-70-20-TL',
    'MRF-ZVTV-185-65-15-TL',
    'CEAT-SECURADRIVE-175-65-14-TL',
    'APOLLO-ALNAC-215-60-16-TL',
  ];
  const bySku = (known: string) => {
    const calls: { skus: string[] }[] = [];
    const data = {
      searchProducts: () => Promise.resolve([]),
      matchPartNumbers: (q: { skus: string[] }) => {
        calls.push({ skus: q.skus });
        return Promise.resolve(q.skus.includes(known) ? [hit({ slug: 'tyre-1', name: known })] : []);
      },
    } as unknown as AssistantData;
    return { data, calls };
  };
  it.each(skus)('%s is looked up as written and found', async (sku) => {
    const { data, calls } = bySku(sku);
    // Ten digits in a row (once separators go) look like a phone number: those go through `confirmedCodes`; the others
    // resolve through the normal part-number path. Both end in the same exact lookup.
    if (/(?:\d-?){10}/u.test(sku)) expect((await confirmedCodes(data, sku, ctx)).length).toBe(1);
    const r = await run(data, `tyre ${sku} rate?`);
    expect(r.cards).toHaveLength(1);
    expect(r.exact).toBe(true);
    expect(calls.every((c) => c.skus.length <= 3)).toBe(true);
  });
  it('lower case and a trailing full stop still resolve', async () => {
    const { data } = bySku('APOLLO-AMP-928-405-70-20-TL');
    expect((await confirmedCodes(data, 'apollo-amp-928-405-70-20-tl.', ctx)).length).toBe(1);
  });
});
