/**
 * Photo reading and matching (founder 2026-12-14; spec 18 "Photo lookup"): the model's JSON is bounded and validated, and
 * CODE builds the three tiers from catalogue rows. Fake catalogue, no model, no database.
 */
import { describe, expect, it } from 'vitest';
import { confirmExact, matchPhoto, verifiedNumbers, brandsAgree } from '../src/assistant/photo-match';
import { RawPhotoRead, cleanPhotoRead, needsStrongerRead, type PhotoRead } from '../src/assistant/photo-read';
import type { PartPhotoReader } from '../src/assistant/photo-read';
import type { AssistantData, ProductHit } from '../src/assistant/tools';

const hit = (slug: string, brand: string, name: string, price: number | null = 4999): ProductHit => ({
  name,
  brand,
  brandSlug: brand.toLowerCase().replace(/\s+/gu, '-'),
  category: 'Batteries',
  priceRupees: price,
  mrpRupees: price,
  orderableNow: price !== null,
  fitsVehicleTypes: ['car'],
  spec: null,
  slug,
});

const read = (over: Partial<PhotoRead> = {}): PhotoRead => ({
  isAutoPart: true,
  quality: 'clear',
  partType: 'battery',
  brand: 'Exide',
  partNumbers: ['MLM42'],
  sizeOrGrade: '12V 35Ah',
  legibleText: ['EXIDE', 'MILEAGE MLM42', '12V 35Ah'],
  confidence: 0.9,
  ...over,
});

function catalogue(over: { byNumber?: ProductHit[]; search?: ProductHit[] } = {}) {
  const calls = { number: [] as string[][], search: [] as string[] };
  const data: Pick<AssistantData, 'searchProducts' | 'matchPartNumbers'> = {
    matchPartNumbers: (q) => {
      calls.number.push(q.numbers);
      return Promise.resolve(over.byNumber ?? []);
    },
    searchProducts: (q) => {
      calls.search.push(q.query);
      return Promise.resolve(over.search ?? []);
    },
  };
  return { data, calls };
}
const ctx = { locale: 'en' as const, pincode: null };

describe('reading: the model output is bounded and validated', () => {
  it('clamps confidence, trims and caps lists', () => {
    const r = cleanPhotoRead({
      is_auto_part: true,
      quality: 'clear',
      part_type: '  battery  ',
      brand: ' '.repeat(3),
      part_numbers: Array.from({ length: 9 }, (_, i) => ` N${String(i)}234 `),
      size_or_grade: null,
      legible_text: Array.from({ length: 30 }, () => 'x'.repeat(500)),
      confidence: 7,
    });
    expect(r.confidence).toBe(1);
    expect(r.partType).toBe('battery');
    expect(r.brand).toBeNull();
    expect(r.partNumbers).toHaveLength(5);
    expect(r.legibleText).toHaveLength(12);
    expect(r.legibleText[0]).toHaveLength(120);
    expect(cleanPhotoRead({ ...RawPhotoRead.parse(base()), confidence: Number.NaN }).confidence).toBe(0);
  });

  it('a reply that is not the schema (wrong type, extra instruction field missing, unknown quality) is rejected', () => {
    expect(RawPhotoRead.safeParse({}).success).toBe(false);
    expect(RawPhotoRead.safeParse({ ...base(), quality: 'excellent' }).success).toBe(false);
    expect(RawPhotoRead.safeParse({ ...base(), part_numbers: 'MLM42' }).success).toBe(false);
    expect(RawPhotoRead.safeParse(base()).success).toBe(true);
  });

  it('asks the stronger model only when the first read is unsure, never for a non-part', () => {
    expect(needsStrongerRead(read())).toBe(false);
    expect(needsStrongerRead(read({ confidence: 0.6 }))).toBe(true);
    expect(needsStrongerRead(read({ quality: 'partial' }))).toBe(true);
    expect(needsStrongerRead(read({ partNumbers: [], legibleText: [] }))).toBe(true);
    expect(needsStrongerRead(read({ isAutoPart: false, quality: 'no_part', confidence: 0.1 }))).toBe(false);
  });
});

function base() {
  return {
    is_auto_part: true,
    quality: 'clear',
    part_type: 'battery',
    brand: 'Exide',
    part_numbers: ['MLM42'],
    size_or_grade: null,
    legible_text: ['MLM42'],
    confidence: 0.9,
  };
}

describe('matching: three tiers from catalogue rows only', () => {
  it('exact: a printed number that is in the legible text matches one product of the same brand', async () => {
    const p = hit('exide-mileage-mlm42', 'Exide', 'Mileage MLM42');
    const { data, calls } = catalogue({ byNumber: [p] });
    const m = await matchPhoto(read(), data, ctx);
    expect(m).toEqual({ tier: 'exact', product: p, number: 'MLM42' });
    expect(calls.number).toEqual([['MLM42']]);
    expect(calls.search).toHaveLength(0);
  });

  it('a number the model did not quote from the photo is discarded (hallucination guard)', async () => {
    const { data, calls } = catalogue({ byNumber: [hit('a', 'Exide', 'A')] });
    const m = await matchPhoto(read({ legibleText: ['EXIDE'] }), data, ctx);
    expect(calls.number).toHaveLength(0);
    expect(m.tier).not.toBe('exact');
    expect(verifiedNumbers(read({ partNumbers: ['MLM-42', 'ZZ99'], legibleText: ['mlm 42'] }))).toEqual([
      'MLM42',
    ]);
    expect(verifiedNumbers(read({ partNumbers: ['MLM 42X'], legibleText: ['mlm-42x'] }))).toEqual(['MLM42X']);
  });

  it('a number matching another brand, an ambiguous number or a low confidence is similar, never exact', async () => {
    const a = hit('amaron-x', 'Amaron', 'X');
    expect((await matchPhoto(read(), catalogue({ byNumber: [a] }).data, ctx)).tier).toBe('similar');
    const two = [hit('e1', 'Exide', 'One'), hit('e2', 'Exide', 'Two')];
    const amb = await matchPhoto(read(), catalogue({ byNumber: two }).data, ctx);
    expect(amb).toEqual({ tier: 'similar', products: two });
    const low = await matchPhoto(read({ confidence: 0.3 }), catalogue({ byNumber: [two[0]!] }).data, ctx);
    expect(low.tier).toBe('similar');
  });

  it('similar by brand + type + size when no number matches: only products of that brand, at most 3', async () => {
    const found = [
      hit('e1', 'Exide', 'One'),
      hit('e2', 'Exide', 'Two'),
      hit('e3', 'Exide', 'Three'),
      hit('e4', 'Exide', 'Four'),
      hit('a1', 'Amaron', 'Other'),
    ];
    const { data, calls } = catalogue({ search: found });
    const m = await matchPhoto(read({ partNumbers: [], legibleText: ['EXIDE'] }), data, ctx);
    expect(m.tier).toBe('similar');
    if (m.tier === 'similar') expect(m.products.map((p) => p.slug)).toEqual(['e1', 'e2', 'e3']);
    expect(calls.search).toEqual(['Exide battery 12V 35Ah']);
  });

  it('none when nothing matches or the brand is unknown; not_part never searches', async () => {
    const empty = catalogue();
    expect((await matchPhoto(read({ partNumbers: [] }), empty.data, ctx)).tier).toBe('none');
    const noBrand = catalogue({ search: [hit('e1', 'Exide', 'One')] });
    expect((await matchPhoto(read({ brand: null, partNumbers: [] }), noBrand.data, ctx)).tier).toBe('none');
    expect(noBrand.calls.search).toHaveLength(0);
    const person = catalogue({ byNumber: [hit('e1', 'Exide', 'One')], search: [hit('e1', 'Exide', 'One')] });
    for (const r of [read({ isAutoPart: false }), read({ quality: 'no_part' })]) {
      expect(await matchPhoto(r, person.data, ctx)).toEqual({ tier: 'not_part' });
    }
    expect(person.calls.number).toHaveLength(0);
    expect(person.calls.search).toHaveLength(0);
  });

  it('brands agree by containment; an unread brand never blocks', () => {
    expect(brandsAgree('Tata Green', { brand: 'Tata', brandSlug: 'tata' })).toBe(true);
    expect(brandsAgree('Exide', { brand: 'Amaron', brandSlug: 'amaron' })).toBe(false);
    expect(brandsAgree(null, { brand: 'Amaron', brandSlug: 'amaron' })).toBe(true);
  });
});

describe('exact needs two agreeing reads', () => {
  const p = hit('exide-mileage-mlm42', 'Exide', 'Mileage MLM42');
  const exact = { tier: 'exact', product: p, number: 'MLM42' } as const;
  const reader =
    (r: PhotoRead | Error): PartPhotoReader =>
    () =>
      r instanceof Error
        ? Promise.reject(r)
        : Promise.resolve({ read: r, model: 'strong', costMicroPaise: 7 });
  const run = (
    m: Parameters<typeof confirmExact>[0],
    rd: PartPhotoReader,
    model: 'fast' | 'strong' = 'fast',
    may = true,
  ) => confirmExact(m, { model, image: Buffer.from('x') }, { read: rd, mayRead: () => Promise.resolve(may) });

  it('keeps exact when the stronger read quotes the same number, and counts its cost', async () => {
    const r = await run(exact, reader(read()));
    expect(r.match).toEqual(exact);
    expect(r.costMicroPaise).toBe(7);
    expect(r.model).toBe('strong');
  });
  it('downgrades to similar when the stronger read differs, fails, or the budget is spent', async () => {
    const other = read({ partNumbers: ['MLM40'], legibleText: ['MLM40'] });
    expect((await run(exact, reader(other))).match).toEqual({ tier: 'similar', products: [p] });
    expect((await run(exact, reader(new Error('down')))).match).toEqual({ tier: 'similar', products: [p] });
    const spent = await run(exact, reader(read()), 'fast', false);
    expect(spent.match).toEqual({ tier: 'similar', products: [p] });
    expect(spent.costMicroPaise).toBe(0);
  });
  it('an exact that already came from the stronger model, and any other tier, are left alone', async () => {
    const calls: string[] = [];
    const rd: PartPhotoReader = (_i, t) => {
      calls.push(t);
      return Promise.resolve({ read: read(), model: t, costMicroPaise: 1 });
    };
    expect((await run(exact, rd, 'strong')).match).toEqual(exact);
    expect((await run({ tier: 'none' }, rd)).match).toEqual({ tier: 'none' });
    expect(calls).toHaveLength(0);
  });
});
