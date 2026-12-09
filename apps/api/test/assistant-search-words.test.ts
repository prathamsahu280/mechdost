import { describe, expect, it } from 'vitest';
import {
  categoryOfSearch,
  namedBrands,
  productSearchWords,
  searchSteps,
} from '../src/assistant/search-words';
import { buildSystemPrompt } from '../src/assistant/knowledge';

/**
 * Founder 2026-12-08 (WhatsApp): "just tell me how i can get hp lubricants" found nothing, because the whole sentence
 * went to the catalogue search, which needs every word to match. The assistant now searches with the product words
 * only, retries in at most two bounded steps, and knows which brand the person named.
 */
describe('productSearchWords', () => {
  it.each([
    ['just tell me how i can get hp lubricants', 'hp lubricants'],
    ['Just tell me how I can get HP lubricants?', 'hp lubricants'],
    ['do you have servo oil', 'servo oil'],
    ['I want an Exide battery for my Activa please', 'exide battery activa'],
    ['price of mrf tyre 90/90-12', 'mrf tyre 90/90-12'],
    ['Servo 20W-40 1L chahiye', 'servo 20w-40 1l'],
    // Hinglish
    ['mujhe hp ka engine oil chahiye bhai', 'hp engine oil'],
    ['bhai hp ka oil kaise milega batao', 'hp oil'],
    ['kya aapke paas servo ka tel hai', 'servo tel'],
    // Hindi (Devanagari)
    ['मुझे एचपी का इंजन ऑयल चाहिए', 'एचपी इंजन ऑयल'],
    ['क्या आपके पास सर्वो का तेल है? बताओ', 'सर्वो तेल'],
    ['एचपी लुब्रिकेंट कैसे मिलेगा', 'एचपी लुब्रिकेंट'],
  ])('"%s" → "%s"', (text, words) => {
    expect(productSearchWords(text)).toBe(words);
  });

  it('a sentence with no product words gives an empty string', () => {
    expect(productSearchWords('how are you, can you tell me')).toBe('');
  });
});

describe('namedBrands', () => {
  it.each([
    ['just tell me how i can get hp lubricants', ['hp']],
    ['HPCL engine oil', ['hp']],
    ['bharat petroleum mak oil', ['bpcl-mak']],
    ['BPCL MAK 20W-40', ['bpcl-mak']],
    ['servo or hp, which is better', ['servo', 'hp']],
    ['tata green battery', ['tata-green']],
    ['एचपी का इंजन ऑयल', ['hp']],
    ['सर्वो तेल', ['servo']],
    ['mujhe exide ki battery chahiye', ['exide']],
  ])('"%s" names %j', (text, brands) => {
    expect(namedBrands(text)).toEqual(brands);
  });
  it.each(['150 hp bike', 'engine oil 10W-30', 'castrol oil'])('"%s" names no carried brand', (text) => {
    expect(namedBrands(text)).toEqual([]);
  });
});

describe('categoryOfSearch', () => {
  it.each([
    ['hp lubricants', 'lubricants'],
    ['servo engine oil', 'lubricants'],
    ['इंजन ऑयल', 'lubricants'],
    ['exide battery', 'batteries'],
    ['बैटरी', 'batteries'],
    ['mrf tyres', 'tyres'],
    ['oil filter', 'filters'],
    ['hp', null],
  ])('"%s" → %s', (text, category) => {
    expect(categoryOfSearch(text)).toBe(category);
  });
});

describe('searchSteps', () => {
  it('the founder sentence: as asked, then its product words, then the brand in its category (at most 3)', () => {
    expect(searchSteps('just tell me how i can get hp lubricants', null)).toEqual([
      { q: 'just tell me how i can get hp lubricants', brand: null, category: null },
      { q: 'hp lubricants', brand: null, category: null },
      { q: null, brand: 'hp', category: 'lubricants' },
    ]);
  });
  it('an already clean query skips the duplicate step', () => {
    expect(searchSteps('hp lubricants', null)).toEqual([
      { q: 'hp lubricants', brand: null, category: null },
      { q: null, brand: 'hp', category: 'lubricants' },
    ]);
  });
  it('a one-word query is never broadened', () => {
    expect(searchSteps('hp', null)).toEqual([{ q: 'hp', brand: null, category: null }]);
  });
  it('without a brand the last step is the product-type words', () => {
    expect(searchSteps('do you have 20W-40 engine oil for my splendor', null)).toEqual([
      { q: 'do you have 20W-40 engine oil for my splendor', brand: null, category: null },
      { q: '20w-40 engine oil splendor', brand: null, category: null },
      { q: '20w-40 engine oil', brand: null, category: null },
    ]);
  });
  it('the vehicle is searched with the query', () => {
    expect(searchSteps('exide battery', 'Honda Activa')[0]).toEqual({
      q: 'exide battery Honda Activa',
      brand: null,
      category: null,
    });
  });
});

describe('prompt: never another brand as a "close match"', () => {
  it('the cached prompt says so, and names the shop page by its real name', () => {
    const p = buildSystemPrompt([]);
    expect(p).toMatch(/never offer another brand/iu);
    expect(p).toContain('all_products: All products');
  });
});
