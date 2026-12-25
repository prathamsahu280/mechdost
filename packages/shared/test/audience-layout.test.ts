import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOME_LAYOUT,
  HOME_SECTIONS,
  cleanHomeLayout,
  completeOrder,
  readHomeLayout,
  visibleSections,
} from '../src/site-layout';

describe('home audience band section (design 2026-11-22)', () => {
  it('follows the running offer and the roadside band by default (specs 03 and 22)', () => {
    expect(HOME_SECTIONS[2]).toBe('audiences');
    expect(DEFAULT_HOME_LAYOUT.order[2]).toBe('audiences');
    expect(visibleSections(DEFAULT_HOME_LAYOUT)[2]).toBe('audiences');
  });

  it('can be hidden and reordered like the other sections', () => {
    const order = [...HOME_SECTIONS].filter((s) => s !== 'audiences');
    const r = cleanHomeLayout({
      ...DEFAULT_HOME_LAYOUT,
      order: [...order, 'audiences'],
      hidden: ['audiences'],
    });
    expect(r.ok && r.layout.order.at(-1)).toBe('audiences');
    expect(r.ok && visibleSections(r.layout)).not.toContain('audiences');
  });

  it('a layout saved before the band existed still reads, with the band at its default place', () => {
    const old = { ...DEFAULT_HOME_LAYOUT, order: HOME_SECTIONS.filter((s) => s !== 'audiences') };
    const layout = readHomeLayout(old);
    expect(layout.order).toContain('audiences');
    expect(new Set(layout.order).size).toBe(HOME_SECTIONS.length);
  });
});

describe('home offer section (spec 03, founder 2026-12-25)', () => {
  it('is right below the hero by default, also in a layout saved before it existed, and can be hidden or moved', () => {
    const saved = HOME_SECTIONS.filter((s) => s !== 'offer');
    expect(readHomeLayout({ ...DEFAULT_HOME_LAYOUT, order: saved }).order).toEqual([...HOME_SECTIONS]);
    expect(completeOrder(['faq', 'trust'])[0]).toBe('offer');
    const last = cleanHomeLayout({ ...DEFAULT_HOME_LAYOUT, order: [...saved, 'offer'] });
    expect(last.ok && visibleSections(last.layout).at(-1)).toBe('offer');
    const hidden = cleanHomeLayout({ ...DEFAULT_HOME_LAYOUT, hidden: ['offer'] });
    expect(hidden.ok && visibleSections(hidden.layout)).not.toContain('offer');
  });
});

describe('home roadside section (spec 22, user 2026-11-24)', () => {
  it('is the first section after the running offer by default and can be hidden or moved', () => {
    expect(HOME_SECTIONS[1]).toBe('roadside');
    const moved = cleanHomeLayout({
      ...DEFAULT_HOME_LAYOUT,
      order: [...HOME_SECTIONS.filter((s) => s !== 'roadside'), 'roadside'],
      hidden: ['roadside'],
    });
    expect(moved.ok && moved.layout.order.at(-1)).toBe('roadside');
    expect(moved.ok && visibleSections(moved.layout)).not.toContain('roadside');
  });

  it('a layout saved before roadside existed gets it at its place near the top, not at the end', () => {
    const old = HOME_SECTIONS.filter((s) => s !== 'roadside');
    expect(readHomeLayout({ ...DEFAULT_HOME_LAYOUT, order: old }).order.slice(0, 2)).toEqual([
      'offer',
      'roadside',
    ]);
    expect(completeOrder(['faq', 'trust', 'audiences']).slice(0, 2)).toEqual(['offer', 'roadside']);
  });

  it('a missing section goes after the one that precedes it by default', () => {
    // A custom order without "products": it returns right after "categories" (its default predecessor).
    const out = completeOrder([
      'roadside',
      'trust',
      'categories',
      'route',
      'service',
      'workshops',
      'faq',
      'partners',
      'audiences',
    ]);
    // "Shop by vehicle" (2026-11-25) sits right after the categories, "Recently viewed" (2026-11-26) after it and
    // "products" right after that.
    expect(out.indexOf('vehicles')).toBe(out.indexOf('categories') + 1);
    expect(out.indexOf('recent')).toBe(out.indexOf('vehicles') + 1);
    expect(out.indexOf('products')).toBe(out.indexOf('recent') + 1);
    expect(new Set(out).size).toBe(HOME_SECTIONS.length);
  });
});
