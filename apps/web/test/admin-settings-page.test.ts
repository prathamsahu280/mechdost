import { describe, expect, it } from 'vitest';
import en from '../../../packages/shared/src/i18n/en.json' with { type: 'json' };
import hi from '../../../packages/shared/src/i18n/hi.json' with { type: 'json' };
import { changedFrom, helpParts } from '../src/lib/admin-settings-view';
import { canDifferByCity, categoryFor } from '../src/lib/admin-settings-registry';

/** Founder 2026-12-26: "this page has too much in one". */
describe('one short help sentence per setting', () => {
  it('keeps the first sentence on the row and the rest behind "More"', () => {
    expect(helpParts('Shops get this long. After that the order comes back.')).toEqual([
      'Shops get this long.',
      'After that the order comes back.',
    ]);
    expect(helpParts('One sentence only.')).toEqual(['One sentence only.', '']);
    expect(helpParts('कैश की सीमा। 0 होने पर बंद।')).toEqual(['कैश की सीमा।', '0 होने पर बंद।']);
  });

  it('never cuts after an abbreviation or inside a number', () => {
    expect(helpParts('Short words, e.g. PIN codes. More here.')).toEqual([
      'Short words, e.g. PIN codes.',
      'More here.',
    ]);
    expect(helpParts('86310 means ₹0.8631 before GST.')).toEqual(['86310 means ₹0.8631 before GST.', '']);
  });

  it('loses no word of any help text, in both languages', () => {
    for (const texts of [en.adminSettings, hi.adminSettings])
      for (const [key, value] of Object.entries(texts)) {
        if (!key.startsWith('help_')) continue;
        const [first, rest] = helpParts(value);
        expect(`${first} ${rest}`.trim().replace(/\s+/g, ' ')).toBe(value.replace(/\s+/g, ' '));
      }
  });
});

describe('"Changed, default: …" only when the saved value is not the default', () => {
  it('says nothing at the default, however it got there', () => {
    expect(changedFrom('customers.require_verified_email', false, false)).toBe(false);
    expect(changedFrom('customers.require_verified_email', true, false)).toBe(true);
  });
});

describe('which part of Settings an address opens', () => {
  const visible = ['store', 'orders', 'area'] as const;
  it('no category is the list of categories', () => {
    expect(categoryFor(null, visible)).toBeNull();
    expect(categoryFor('nonsense', visible)).toBeNull();
  });
  it('?cat= opens its category, the address used everywhere', () => {
    expect(categoryFor('orders', visible)).toBe('orders');
  });
  it('"Applies to" only where a setting can differ by city', () => {
    expect(canDifferByCity('store')).toBe(false);
    expect(canDifferByCity('orders')).toBe(true);
  });
});
