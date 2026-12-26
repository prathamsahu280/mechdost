import { describe, expect, it } from 'vitest';
import { brandToShow, productFullName } from '../src/product-name';

describe('productFullName: the brand once (live cart 2026-12-26: "Exide Exide Epiq EPIQ35R")', () => {
  it.each([
    // [brand, name, full name]
    ['Exide', 'Exide Epiq EPIQ35R', 'Exide Epiq EPIQ35R'],
    ['Exide', 'EXIDE EPIQ', 'EXIDE EPIQ'],
    ['Exide', 'Exide', 'Exide'],
    ['Tata Green', 'Tata-Green Premio', 'Tata-Green Premio'],
    ['Mann-Filter', 'MANN FILTER W 67/1', 'MANN FILTER W 67/1'],
    ['Castrol', 'Activ 4T 20W40', 'Castrol Activ 4T 20W40'],
    // A part of a word is not the brand.
    ['MRF', 'MRFX tyre', 'MRF MRFX tyre'],
    ['Gulf', 'Gulfstream', 'Gulf Gulfstream'],
    ['Tata Green', 'Tata TG 35', 'Tata Green Tata TG 35'],
    // Only at the start of the name.
    ['Exide', 'Battery for Exide', 'Exide Battery for Exide'],
    // A Hindi name that keeps the Latin brand, and one that does not.
    ['Exide', 'Exide एपिक', 'Exide एपिक'],
    ['Exide', 'एपिक बैटरी', 'Exide एपिक बैटरी'],
    ['Motul', 'मोटुल RBF 660 फ़ैक्टरी लाइन', 'मोटुल RBF 660 फ़ैक्टरी लाइन'],
    ['Motul', 'मोटुलर ऑयल', 'Motul मोटुलर ऑयल'],
    // Vowel signs are part of a Hindi word: "मक" is not "मैक".
    ['मक', 'मैक ऑयल', 'मक मैक ऑयल'],
    ['', 'Brake pads', 'Brake pads'],
    [' - ', 'Brake pads', 'Brake pads'],
  ])('%s + %s', (brand, name, full) => {
    expect(productFullName(brand, name)).toBe(full);
  });

  it('knows a Hindi name that starts with the Hindi spelling of the brand, or the Latin one', () => {
    expect(productFullName('Exide', 'एक्साइड एपिक', 'एक्साइड')).toBe('एक्साइड एपिक');
    expect(productFullName('Exide', 'Exide एपिक', 'एक्साइड')).toBe('Exide एपिक');
    expect(productFullName('Exide', 'एक्साइडर', 'एक्साइड')).toBe('Exide एक्साइडर');
  });

  it('brandToShow is the brand to print apart from the name, empty when the name already says it', () => {
    expect(brandToShow('Exide', 'Exide Epiq')).toBe('');
    expect(brandToShow('Castrol', 'Activ 4T')).toBe('Castrol');
    expect(brandToShow('', 'Activ 4T')).toBe('');
  });
});
